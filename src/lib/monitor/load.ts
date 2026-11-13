import "server-only";
import { prisma } from "@/lib/prisma";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  MONITOR_STALE_MIN, dayStrip, certIsAutoRenew, expiryItems, inMonitorWindow, isInternalHost, isPaused, sslErrorLabel,
  targetHost, uptimeOf, type ExpiryItem, type MonitorResult, type StripCell,
} from "./monitor.pure";
import { daysUntil } from "@/lib/utils";
import { getPolicy } from "@/lib/policy/policy-server";

/**
 * ข้อมูลของหน้า /network/monitor — หน้าจอ components/network/nx-monitor.tsx · action lib/actions/monitor.ts
 * ทุกค่าเป็น string/number/boolean (ไม่มี Date) — ส่งข้ามไป client component ตรง ๆ
 */
export type MonitorIncidentRow = { id: number; kind: "down" | "slow"; startedAt: string; endedAt: string | null; detail: string | null };
export type MonitorServiceRow = {
  id: number; name: string; checkType: string; target: string; internal: boolean; slowMs: number; note: string | null;
  sortOrder: number;
  /** สถานะที่แสดง — paused = หยุดตรวจชั่วคราวอยู่ */
  status: "up" | "slow" | "down" | "unknown" | "paused";
  statusSince: string | null; lastCheckedAt: string | null; lastMs: number | null; lastHttpStatus: number | null; lastError: string | null;
  pausedUntil: string | null; pauseReason: string | null;
  strip: StripCell[]; uptime7: number | null; avgMs7: number | null; checks7: number;
  ssl: { notAfter: string; days: number; issuer: string | null; subject: string | null; error: string | null; auto: boolean } | null;
  contract: { id: number; contractNo: string; title: string; endDate: string } | null;
  domain: { id: number; name: string } | null;
  contractId: number | null; domainId: number | null;
  incidents: MonitorIncidentRow[];
};
export type MonitorDomainRow = {
  id: number; name: string; vendorName: string | null; registeredAt: string | null; expiresAt: string; days: number;
  price: number | null; billingCycle: string | null; autoRenew: boolean; nameservers: string | null; note: string | null; services: number;
  /** ผูกสัญญาค่าจดโดเมนแล้ว — expiresAt/price/billingCycle ข้างบนเป็นของสัญญา */
  contractId: number | null; contract: { contractNo: string; title: string } | null;
};
export type MonitorOption = { id: number; label: string };
export type MonitorPageData = {
  nowMs: number; todayLabel: string; inWindow: boolean;
  /** outdated = Agent รุ่นเก่ากว่าที่ตรวจบริการได้ (ต้อง 1.10.0+) — อัปเดตเองตามรอบ heartbeat */
  probe: { hostname: string; lastHeartbeatAt: string | null; lastReportAt: string | null; stale: boolean; agentVersion: string | null; outdated: boolean } | null;
  services: MonitorServiceRow[]; domains: MonitorDomainRow[]; expiry: ExpiryItem[];
  contracts: MonitorOption[]; vendors: string[];
  /** ค่าใช้จ่ายต่อปีที่รู้ (โดเมนรายปี + สัญญาที่ผูกกับบริการ) */
  yearlyCost: number;
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const num = (v: unknown) => (v == null ? null : Number(v));
/** a.b.c ≥ min — รุ่นที่ไม่รู้ถือว่าเก่า (รุ่นแรกที่ตรวจบริการได้ — ไม่ใช่ AGENT_CURRENT_VERSION ที่ขยับทุกครั้งที่แก้สคริปต์) */
function versionAtLeast(v: string | null, min: string): boolean {
  if (!v) return false;
  const a = v.split(".").map(Number), b = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}

export async function getMonitorPageData(): Promise<MonitorPageData> {
  const now = new Date();
  const policy = await getPolicy();
  const nowMs = now.getTime();
  const weekAgo = new Date(nowMs - 7 * 86400_000);
  const [services, checks, incidents, domains, contracts, vendors, probe] = await Promise.all([
    prisma.monitorService.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: {
        contract: { select: { id: true, contractNo: true, title: true, endDate: true, value: true, billingCycle: true, vendorName: true, vendor: { select: { name: true } } } },
        domain: { select: { id: true, name: true } },
      },
    }),
    prisma.monitorCheck.findMany({ where: { at: { gte: weekAgo } }, select: { serviceId: true, at: true, result: true, ms: true } }),
    prisma.monitorIncident.findMany({
      where: { OR: [{ startedAt: { gte: weekAgo } }, { endedAt: null }] },
      orderBy: { startedAt: "desc" },
      select: { id: true, serviceId: true, kind: true, startedAt: true, endedAt: true, detail: true },
    }),
    prisma.monitorDomain.findMany({
      orderBy: { expiresAt: "asc" },
      include: {
        vendor: { select: { name: true } }, _count: { select: { services: true } },
        contract: { select: { id: true, contractNo: true, title: true, endDate: true, value: true, billingCycle: true, deletedAt: true, vendorName: true, vendor: { select: { name: true } } } },
      },
    }),
    prisma.contract.findMany({ where: { deletedAt: null }, select: { id: true, contractNo: true, title: true }, orderBy: { contractNo: "desc" } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.agentDevice.findFirst({ where: { isNetworkScanner: true, scanPrefix: null }, select: { hostname: true, lastHeartbeatAt: true, agentVersion: true } }),
  ]);

  const checksBy = new Map<number, { atMs: number; result: MonitorResult; ms: number | null }[]>();
  for (const c of checks) {
    const list = checksBy.get(c.serviceId) ?? [];
    list.push({ atMs: c.at.getTime(), result: c.result as MonitorResult, ms: c.ms });
    checksBy.set(c.serviceId, list);
  }
  const incBy = new Map<number, MonitorIncidentRow[]>();
  for (const i of incidents) {
    const list = incBy.get(i.serviceId) ?? [];
    if (list.length < 8) list.push({ id: i.id, kind: i.kind === "slow" ? "slow" : "down", startedAt: i.startedAt.toISOString(), endedAt: iso(i.endedAt), detail: i.detail });
    incBy.set(i.serviceId, list);
  }

  const rows: MonitorServiceRow[] = services.map((s) => {
    const cs = checksBy.get(s.id) ?? [];
    const up = uptimeOf(cs);
    const paused = isPaused(s.pausedUntil, nowMs);
    const status = paused ? "paused" : (["up", "slow", "down"].includes(s.status) ? s.status : "unknown") as MonitorServiceRow["status"];
    return {
      id: s.id, name: s.name, checkType: s.checkType, target: s.target, internal: isInternalHost(targetHost(s.checkType, s.target)),
      slowMs: s.slowMs, note: s.note, sortOrder: s.sortOrder, status,
      statusSince: iso(s.statusSince), lastCheckedAt: iso(s.lastCheckedAt), lastMs: s.lastMs, lastHttpStatus: s.lastHttpStatus, lastError: s.lastError,
      pausedUntil: paused ? iso(s.pausedUntil) : null, pauseReason: paused ? s.pauseReason : null,
      strip: dayStrip(cs, nowMs, s.createdAt.getTime()), uptime7: up.pct, avgMs7: up.avgMs, checks7: up.n,
      ssl: s.sslNotAfter ? {
        notAfter: s.sslNotAfter.toISOString(), days: daysUntil(s.sslNotAfter, now) ?? 0, issuer: s.sslIssuer, subject: s.sslSubject,
        error: sslErrorLabel(s.sslErrors), auto: certIsAutoRenew(s.sslNotBefore, s.sslNotAfter),
      } : null,
      contract: s.contract ? { id: s.contract.id, contractNo: s.contract.contractNo, title: s.contract.title, endDate: ymd(s.contract.endDate) } : null,
      domain: s.domain, contractId: s.contractId, domainId: s.domainId,
      incidents: incBy.get(s.id) ?? [],
    };
  });

  // โดเมนที่ผูกสัญญา (ไม่ถูกลบ) — วันหมด/ราคา/รอบชำระใช้ของสัญญา เพราะต่ออายุกันที่ทะเบียนสัญญา
  const doms = domains.map((d) => {
    const c = d.contract && !d.contract.deletedAt ? d.contract : null;
    return {
      d, c,
      expiresAt: c ? c.endDate : d.expiresAt,
      price: c ? num(c.value) : num(d.price),
      billingCycle: c ? c.billingCycle : d.billingCycle,
      vendorName: d.vendor?.name ?? (c ? c.vendor?.name ?? c.vendorName : null),
    };
  });
  const domainContractIds = new Set(doms.flatMap((x) => (x.c ? [x.c.id] : [])));
  const linkedContracts = new Map<number, (typeof services)[number]["contract"] & object>();
  for (const s of services) if (s.contract && !domainContractIds.has(s.contract.id)) linkedContracts.set(s.contract.id, s.contract);
  const expiry = expiryItems({
    domains: doms.map(({ d, c, expiresAt, price, billingCycle, vendorName }) => ({ id: d.id, name: d.name, expiresAt, vendorName, price, billingCycle, registeredAt: d.registeredAt, autoRenew: d.autoRenew, contractNo: c?.contractNo ?? null })),
    services: services.map((s) => ({ id: s.id, name: s.name, checkType: s.checkType, target: s.target, sslNotBefore: s.sslNotBefore, sslNotAfter: s.sslNotAfter, sslIssuer: s.sslIssuer, sslErrors: s.sslErrors })),
    contracts: [...linkedContracts.values()].map((c) => ({ id: c.id, contractNo: c.contractNo, title: c.title, endDate: c.endDate, vendorName: c.vendor?.name ?? c.vendorName, value: num(c.value), billingCycle: c.billingCycle })),
  }, now, { domainDays: policy.alertWindows.domain, certDays: policy.alertWindows.cert });

  const yearly = (v: number | null, cycle: string | null) => (v == null ? 0 : cycle === "monthly" ? v * 12 : cycle === "quarterly" ? v * 4 : cycle === "biennial" ? v / 2 : v);
  const yearlyCost = Math.round(
    doms.reduce((a, x) => a + yearly(x.price, x.billingCycle ?? "yearly"), 0) +
    [...linkedContracts.values()].reduce((a, c) => a + yearly(num(c.value), c.billingCycle), 0),
  );

  const lastReport = services.reduce<number>((m, s) => Math.max(m, s.lastCheckedAt?.getTime() ?? 0), 0);
  const inWindow = inMonitorWindow(nowMs);
  return {
    nowMs,
    todayLabel: now.toLocaleDateString("th-TH", { timeZone: TH_TIME_ZONE, weekday: "long", day: "numeric", month: "short", year: "numeric" }),
    inWindow,
    probe: probe ? {
      hostname: probe.hostname, lastHeartbeatAt: iso(probe.lastHeartbeatAt), lastReportAt: lastReport ? new Date(lastReport).toISOString() : null,
      stale: inWindow && services.length > 0 && (!lastReport || nowMs - lastReport > MONITOR_STALE_MIN * 60_000),
      agentVersion: probe.agentVersion,
      outdated: !versionAtLeast(probe.agentVersion, "1.10.0"),
    } : null,
    services: rows,
    domains: doms.map(({ d, c, expiresAt, price, billingCycle, vendorName }) => ({
      id: d.id, name: d.name, vendorName, registeredAt: d.registeredAt ? ymd(d.registeredAt) : null, expiresAt: ymd(expiresAt),
      days: daysUntil(expiresAt, now) ?? 0, price, billingCycle, autoRenew: d.autoRenew, nameservers: d.nameservers, note: d.note,
      services: d._count.services, contractId: c?.id ?? null, contract: c ? { contractNo: c.contractNo, title: c.title } : null,
    })),
    expiry,
    contracts: contracts.map((c) => ({ id: c.id, label: `${c.contractNo} · ${c.title}` })),
    vendors: vendors.map((v) => v.name),
    yearlyCost,
  };
}
