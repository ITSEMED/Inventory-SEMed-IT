import "server-only";
import { prisma } from "@/lib/prisma";
import { APPROVED_AGENT } from "@/lib/agent-computers/enrollment";
import { macKey } from "./mac";
import { buildMatchContext, buildVlanRows, vlanFreshness, type AssetRef, type Freshness, type MatchContext, type ScanHostInput, type StatusCounts, type ViewRow } from "./match";
import { HOSPITAL_SITE_CODE, SCAN_DISPATCH_TIMEOUT_MS, SCAN_VLANS, netsForScanner, type ScanVlan } from "./vlans";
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

export type IpScannerScannerView = { deviceId: number; hostname: string; ipAddress: string | null; lastHeartbeatAt: string | null; state: ScannerState };

/** หนึ่งสาขา — โรงพยาบาล 3 วง (VLAN 1/20/100) · สาขาอื่นวงเดียว (มาจากเครื่องสแกนของสาขา) · ยังไม่มีเครื่องสแกน = vlans ว่าง */
export type IpScannerSiteView = {
  siteId: number;
  code: string;
  name: string;
  isHospital: boolean;
  scanner: IpScannerScannerView | null;
  vlans: IpScannerVlanView[];
  /** เครื่องที่ติด Agent (อนุมัติแล้ว) ในสาขานี้ — ใช้บอกว่าตั้งเครื่องสแกนได้หรือยัง */
  agents: number;
  /** คอมในทะเบียนที่ยังใช้งาน */
  pcs: number;
};

/** ข้อมูลทั้งหน้า — ค่าทุกตัวส่งข้าม server→client ได้ (วันที่เป็น ISO string ไม่มี Date/Map) */
export type IpScannerPageData = {
  nowMs: number;
  sites: IpScannerSiteView[];
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * ไม่ห่อ unstable_cache — สถานะของแต่ละเครื่องคิดจากทะเบียนอุปกรณ์ที่แก้ได้จากหลายหน้า ถ้าแคชไว้หน้าสแกนจะโชว์
 * สถานะเก่าจนกว่าแคชหมดอายุ · ข้อมูลเล็ก (ทะเบียนที่มี IP/MAC ไม่กี่ร้อยแถว + เครื่องที่เห็นไม่กี่ร้อยแถว)
 */
export async function getIpScannerPageData(nowMs: number): Promise<IpScannerPageData> {
  const [hosts, states, scanners, ctx, sites, agentSites, pcSites] = await Promise.all([
    prisma.ipScanHost.findMany(),
    prisma.ipScanVlanState.findMany(),
    prisma.agentDevice.findMany({
      where: { isNetworkScanner: true },
      select: { id: true, hostname: true, ipAddress: true, lastHeartbeatAt: true, scanRequestedAt: true, scanDispatchedAt: true, scanSiteId: true, scanPrefix: true },
    }),
    loadMatchContext(),
    prisma.site.findMany({ where: { kind: "branch" }, select: { id: true, code: true, name: true } }),
    prisma.agentDevice.findMany({ where: { ...APPROVED_AGENT, asset: { isNot: null } }, select: { asset: { select: { siteId: true } } } }),
    prisma.asset.groupBy({ by: ["siteId"], where: { category: { code: "01" }, status: { in: ["active", "spare", "repair"] } }, _count: { _all: true } }),
  ]);

  const vlanView = (v: ScanVlan): IpScannerVlanView => {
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
  };

  const expired = (d: Date) => nowMs - d.getTime() > SCAN_DISPATCH_TIMEOUT_MS;
  const scannerView = (s: (typeof scanners)[number]): IpScannerScannerView => {
    let state: ScannerState = "idle";
    if (s.scanRequestedAt) state = expired(s.scanRequestedAt) ? "timeout" : "pending";
    else if (s.scanDispatchedAt) state = expired(s.scanDispatchedAt) ? "timeout" : "running";
    return { deviceId: s.id, hostname: s.hostname, ipAddress: s.ipAddress, lastHeartbeatAt: iso(s.lastHeartbeatAt), state };
  };

  const views = sites.map((site): IpScannerSiteView => {
    const isHospital = site.code === HOSPITAL_SITE_CODE;
    const scanner = scanners.find((s) => s.scanSiteId === site.id) ?? null;
    // โรงพยาบาลแสดง 3 วงเสมอ (แม้ยังไม่มีเครื่องสแกน — เหมือนหน้าเดิม) · สาขาแสดงวงเมื่อมีเครื่องสแกนแล้วเท่านั้น
    const nets = isHospital ? [...SCAN_VLANS] : scanner ? netsForScanner(scanner.scanPrefix, site.id) : [];
    return {
      siteId: site.id, code: site.code, name: site.name, isHospital,
      scanner: scanner ? scannerView(scanner) : null,
      vlans: nets.map(vlanView),
      agents: agentSites.filter((a) => a.asset?.siteId === site.id).length,
      pcs: pcSites.find((p) => p.siteId === site.id)?._count._all ?? 0,
    };
  });
  // โรงพยาบาลก่อน → สาขาที่มีเครื่องสแกน → ที่เหลือ เรียงตามชื่อ
  const rank = (v: IpScannerSiteView) => (v.isHospital ? 0 : v.scanner ? 1 : 2);
  views.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "th"));
  return { nowMs, sites: views };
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
