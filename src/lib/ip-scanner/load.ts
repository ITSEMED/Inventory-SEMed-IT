import "server-only";
import { prisma } from "@/lib/prisma";
import { APPROVED_AGENT } from "@/lib/agent-computers/enrollment";
import { macKey } from "./mac";
import { buildMatchContext, buildVlanRows, vlanFreshness, type AssetRef, type Freshness, type MatchContext, type ScanHostInput, type StatusCounts, type ViewRow } from "./match";
import { SCAN_DISPATCH_TIMEOUT_MS, SCAN_VLANS } from "./vlans";
import { isGoneAssetStatus } from "@/lib/assets/status-guards";

export type ScannerState = "idle" | "pending" | "running" | "timeout";

export type IpScannerVlanView = {
  id: number;
  label: string;
  prefix: string;
  source: "local" | "fortigate";
  guest: boolean;
  freshness: Freshness;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  suspectLow: boolean;
  counts: StatusCounts;
  rows: ViewRow[];
};

/** ข้อมูลทั้งหน้า — ค่าทุกตัวส่งข้าม server→client ได้ (วันที่เป็น ISO string ไม่มี Date/Map) */
export type IpScannerPageData = {
  nowMs: number;
  scanner: { deviceId: number; hostname: string; ipAddress: string | null; lastHeartbeatAt: string | null; state: ScannerState } | null;
  vlans: IpScannerVlanView[];
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * ไม่ห่อ unstable_cache — สถานะของแต่ละเครื่องคิดจากทะเบียนอุปกรณ์ที่แก้ได้จากหลายหน้า ถ้าแคชไว้หน้าสแกนจะโชว์
 * สถานะเก่าจนกว่าแคชหมดอายุ · ข้อมูลเล็ก (ทะเบียนที่มี IP/MAC ไม่กี่ร้อยแถว + เครื่องที่เห็นไม่กี่ร้อยแถว)
 */
export async function getIpScannerPageData(nowMs: number): Promise<IpScannerPageData> {
  const [hosts, states, scanner, ctx] = await Promise.all([
    prisma.ipScanHost.findMany(),
    prisma.ipScanVlanState.findMany(),
    prisma.agentDevice.findFirst({
      where: { isNetworkScanner: true },
      select: { id: true, hostname: true, ipAddress: true, lastHeartbeatAt: true, scanRequestedAt: true, scanDispatchedAt: true },
    }),
    loadMatchContext(),
  ]);

  const vlans = SCAN_VLANS.map((v): IpScannerVlanView => {
    const st = states.find((s) => s.vlanId === v.id);
    const freshness = vlanFreshness(st?.lastSuccessAt?.getTime() ?? null, nowMs);
    const { rows, counts } = buildVlanRows(
      v,
      hosts.filter((h) => h.vlanId === v.id).map(toScanHostInput),
      ctx,
      { freshness, successCount: st?.successCount ?? 0 },
    );
    return {
      id: v.id, label: v.label, prefix: v.prefix, source: v.source, guest: v.guest, freshness,
      lastSuccessAt: iso(st?.lastSuccessAt), lastAttemptAt: iso(st?.lastAttemptAt), lastError: st?.lastError ?? null,
      lastDurationMs: st?.lastDurationMs ?? null, suspectLow: st?.suspectLow ?? false, counts, rows,
    };
  });

  let state: ScannerState = "idle";
  const expired = (d: Date) => nowMs - d.getTime() > SCAN_DISPATCH_TIMEOUT_MS;
  if (scanner?.scanRequestedAt) state = expired(scanner.scanRequestedAt) ? "timeout" : "pending";
  else if (scanner?.scanDispatchedAt) state = expired(scanner.scanDispatchedAt) ? "timeout" : "running";

  return {
    nowMs,
    scanner: scanner ? { deviceId: scanner.id, hostname: scanner.hostname, ipAddress: scanner.ipAddress, lastHeartbeatAt: iso(scanner.lastHeartbeatAt), state } : null,
    vlans,
  };
}

type HostRow = Awaited<ReturnType<typeof prisma.ipScanHost.findMany>>[number];
export function toScanHostInput(h: HostRow): ScanHostInput {
  return {
    id: h.id, vlanId: h.vlanId, mac: h.mac, ip: h.ip, prevIp: h.prevIp, ipChangedAt: iso(h.ipChangedAt), hostname: h.hostname,
    openPorts: h.openPorts, firstSeenAt: h.firstSeenAt.toISOString(), lastSeenAt: h.lastSeenAt.toISOString(), missedScans: h.missedScans, label: h.label,
  };
}

/** ทุกอย่างที่ใช้เทียบผลสแกนกับทะเบียน (ทะเบียนที่มี IP/MAC + MAC ของเครื่อง Agent) — ใช้ร่วมกับหมวดแจ้งเตือน (alert.ts) */
export async function loadMatchContext(): Promise<MatchContext> {
  const [networkRows, agents] = await Promise.all([
    prisma.assetNetworkDetail.findMany({
      where: { OR: [{ ipAddress: { not: null } }, { macAddress: { not: null } }] },
      select: {
        ipAddress: true, macAddress: true,
        asset: { select: { id: true, assetId: true, deviceName: true, brand: true, series: true, status: true, category: { select: { code: true } }, phoneDetails: { select: { phoneNumber: true } } } },
      },
    }),
    prisma.agentDevice.findMany({
      where: APPROVED_AGENT,
      select: { id: true, hostname: true, ipAddress: true, macAddress: true, lastHeartbeatAt: true, assetId: true, asset: { select: { assetId: true } }, networkAdapters: { select: { macAddress: true } } },
    }),
  ]);

  const assets: AssetRef[] = networkRows.map((n) => ({
    pk: n.asset.id,
    code: n.asset.assetId,
    name: n.asset.deviceName?.trim() || [n.asset.brand, n.asset.series].filter(Boolean).join(" "),
    categoryCode: n.asset.category.code,
    phoneExt: n.asset.phoneDetails?.phoneNumber ?? null,
    ip: n.ipAddress?.trim() || null,
    macKey: macKey(n.macAddress),
    active: !isGoneAssetStatus(n.asset.status),
  }));
  const ctx = buildMatchContext(assets, agents.map((a) => ({
    deviceId: a.id, hostname: a.hostname, ip: a.ipAddress, assetPk: a.assetId, assetCode: a.asset?.assetId ?? null,
    lastSeenMs: a.lastHeartbeatAt?.getTime() ?? 0, macs: [a.macAddress, ...a.networkAdapters.map((n) => n.macAddress)],
  })));

  return ctx;
}
