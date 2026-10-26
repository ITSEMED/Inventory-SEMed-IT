import { isLocallyAdministered, macKey, vendorOf } from "./mac";
import { SCAN_SCHEDULE, ipToInt, vlanOfIp } from "./vlans";

/**
 * เทียบผลสแกนกับสิ่งที่ระบบรู้อยู่แล้ว — คิดตอนเปิดหน้าทุกครั้ง ไม่เก็บสถานะลงตาราง
 * (แก้ทะเบียนที่หน้าอื่นแล้วหน้าสแกนเห็นผลทันที ไม่ต้องรอสแกนรอบใหม่)
 *
 * ลำดับการตัดสิน (ข้อแรกที่เข้าเงื่อนไขชนะ):
 *   conflict → ok → agent → known → random → unknown
 * และแถวเทียม "off" = อุปกรณ์ในทะเบียนที่ไม่เห็นในวงติดกัน 3 รอบ (แสดงเฉพาะเมื่อข้อมูลวงนั้นยังสด)
 */

export type HostStatus = "ok" | "agent" | "unknown" | "random" | "known" | "conflict" | "off";

/** อุปกรณ์ในทะเบียนที่มี IP หรือ MAC (AssetNetworkDetail) */
export type AssetRef = {
  pk: number;
  code: string;
  name: string;
  categoryCode: string;
  /** เบอร์ภายในของโทรศัพท์ตั้งโต๊ะ (หมวด 06 — AssetPhoneDetail.phoneNumber) */
  phoneExt: string | null;
  ip: string | null;
  macKey: string | null;
  /** active/spare/repair — retired/lost/transferred ใช้แค่เป็นคำใบ้ */
  active: boolean;
};

export type AgentRef = { deviceId: number; hostname: string; ip: string | null; assetPk: number | null; assetCode: string | null; lastSeenMs: number };

export type MatchContext = {
  byIp: Map<string, AssetRef[]>;
  byMac: Map<string, AssetRef[]>;
  agentsByMac: Map<string, AgentRef[]>;
  retiredByMac: Map<string, AssetRef>;
  retiredByIp: Map<string, AssetRef>;
};

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };

export function buildMatchContext(assets: AssetRef[], agents: (AgentRef & { macs: (string | null)[] })[]): MatchContext {
  const ctx: MatchContext = { byIp: new Map(), byMac: new Map(), agentsByMac: new Map(), retiredByMac: new Map(), retiredByIp: new Map() };
  for (const a of assets) {
    if (a.active) {
      if (a.ip) push(ctx.byIp, a.ip, a);
      if (a.macKey) push(ctx.byMac, a.macKey, a);
    } else {
      if (a.ip) ctx.retiredByIp.set(a.ip, a);
      if (a.macKey) ctx.retiredByMac.set(a.macKey, a);
    }
  }
  for (const { macs, ...g } of agents) {
    for (const k of new Set(macs.map(macKey).filter((x): x is string => !!x))) push(ctx.agentsByMac, k, g);
  }
  return ctx;
}

/** แถวของตาราง ip_scan_hosts ในรูปที่ส่งข้ามไป client ได้ (วันที่เป็น ISO string) */
export type ScanHostInput = {
  id: number;
  vlanId: number;
  mac: string;
  ip: string | null;
  prevIp: string | null;
  ipChangedAt: string | null;
  hostname: string | null;
  openPorts: number[];
  firstSeenAt: string;
  lastSeenAt: string;
  missedScans: number;
  label: string | null;
};

export type Classified = { status: Exclude<HostStatus, "off">; asset: AssetRef | null; agent: AgentRef | null; note: string | null; canSaveMac: boolean };

const assetLabel = (a: AssetRef) => `${a.code}${a.name ? ` (${a.name})` : ""}`;

export function classifyHost(h: ScanHostInput, ctx: MatchContext, opts: { guest: boolean; ipShared: boolean }): Classified {
  const key = macKey(h.mac);
  const A = !opts.guest && h.ip ? ctx.byIp.get(h.ip) ?? [] : [];
  const B = key ? ctx.byMac.get(key) ?? [] : [];
  const G = key ? ctx.agentsByMac.get(key) ?? [] : [];
  const agent = G.find((g) => g.ip === h.ip) ?? [...G].sort((x, y) => y.lastSeenMs - x.lastSeenMs)[0] ?? null;
  const agentNote = G.length > 1 ? `MAC นี้อยู่ใน Agent ${G.length} เครื่อง` : null;

  if (opts.guest) {
    // วงแขกไม่มีทรัพย์สินประจำ — สนใจแค่ "เครื่องขององค์กรหลุดมาต่อวงแขก"
    if (B.length) return { status: "ok", asset: B[0], agent, note: "เครื่ององค์กรต่อ Wi-Fi แขกอยู่", canSaveMac: false };
    if (agent) return { status: "agent", asset: null, agent, note: "เครื่ององค์กรต่อ Wi-Fi แขกอยู่", canSaveMac: false };
  } else {
    if (opts.ipShared) {
      return { status: "conflict", asset: A[0] ?? B[0] ?? null, agent, note: `IP ${h.ip} มีมากกว่า 1 เครื่องตอบในรอบเดียวกัน (IP ชนกัน)`, canSaveMac: false };
    }
    const ipOwner = A[0] ?? null;
    if (ipOwner && B.length && !B.some((b) => b.pk === ipOwner.pk)) {
      return { status: "conflict", asset: ipOwner, agent, note: `IP นี้ในทะเบียนเป็นของ ${assetLabel(ipOwner)} แต่ MAC ตรงกับ ${assetLabel(B[0])}`, canSaveMac: false };
    }
    // เครื่องที่ผูก Agent กับทรัพย์สินนั้นแล้วถือว่า MAC ตรง (คอมมีหลายการ์ดแลน ทะเบียนเก็บได้ตัวเดียว)
    const agentOwnsIt = !!ipOwner && G.some((g) => g.assetPk === ipOwner.pk);
    if (ipOwner && ipOwner.macKey && ipOwner.macKey !== key && !agentOwnsIt) {
      return { status: "conflict", asset: ipOwner, agent, note: `IP นี้ในทะเบียนเป็นของ ${assetLabel(ipOwner)} แต่ MAC ที่ตอบไม่ตรงกับทะเบียน`, canSaveMac: false };
    }
    if (!ipOwner && B.length > 1) {
      return { status: "conflict", asset: B[0], agent, note: `MAC นี้ซ้ำในทะเบียน ${B.length} รายการ: ${B.map((b) => b.code).join(", ")}`, canSaveMac: false };
    }
    if (ipOwner) return { status: "ok", asset: ipOwner, agent, note: ipOwner.macKey ? agentNote : "ยังไม่มี MAC ในทะเบียน", canSaveMac: !ipOwner.macKey && !!key };
    if (B.length === 1) {
      const drift = B[0].ip && B[0].ip !== h.ip ? `ทะเบียนบอก IP ${B[0].ip} แต่ตอนนี้อยู่ ${h.ip}` : null;
      return { status: "ok", asset: B[0], agent, note: drift ?? agentNote, canSaveMac: false };
    }
  }
  if (agent) return { status: "agent", asset: null, agent, note: agentNote, canSaveMac: false };
  if (h.label) return { status: "known", asset: null, agent: null, note: null, canSaveMac: false };
  if (isLocallyAdministered(h.mac)) return { status: "random", asset: null, agent: null, note: null, canSaveMac: false };
  const retired = (key && ctx.retiredByMac.get(key)) || (!opts.guest && h.ip ? ctx.retiredByIp.get(h.ip) : undefined);
  return { status: "unknown", asset: null, agent: null, note: retired ? `ตรงกับ ${assetLabel(retired)} ซึ่งเลิกใช้งานแล้ว` : null, canSaveMac: false };
}

// ── ความสดของข้อมูลแต่ละวง ──
// เครื่องสแกนตั้งเวลาตาม SCAN_SCHEDULE (จ.–ส. 08:00–18:00 ทุก 1 ชม.) — ในช่วงนั้นเกิน 90 นาทีแปลว่า
// รอบหายไปแล้ว นอกช่วง (กลางคืน/อาทิตย์) ผลสุดท้ายเก่าได้ถึง ~38 ชม. (เสาร์ 18:00 → จันทร์ 08:00) จึงให้ 40 ชม.
export const FRESH_IN_WINDOW_MS = 90 * 60_000;
export const FRESH_OFF_WINDOW_MS = 40 * 3_600_000;
export type Freshness = "never" | "fresh" | "stale";

export function inScanWindow(nowMs: number): boolean {
  const th = new Date(nowMs + 7 * 3_600_000); // เวลาไทยคงที่ ไม่มี DST — อ่านค่าด้วย getUTC*
  const day = th.getUTCDay();
  const minute = th.getUTCHours() * 60 + th.getUTCMinutes();
  return (SCAN_SCHEDULE.days as readonly number[]).includes(day) && minute >= SCAN_SCHEDULE.startHour * 60 && minute <= SCAN_SCHEDULE.endHour * 60 + 30;
}

export function vlanFreshness(lastSuccessMs: number | null, nowMs: number): Freshness {
  if (lastSuccessMs == null) return "never";
  const limit = inScanWindow(nowMs) ? FRESH_IN_WINDOW_MS : FRESH_OFF_WINDOW_MS;
  return nowMs - lastSuccessMs <= limit ? "fresh" : "stale";
}

// ── ประกอบรายการของ 1 วง ──
export const OFF_AFTER_MISSES = 3;

export type ViewRow = {
  key: string;
  hostId: number | null;
  ip: string;
  mac: string | null;
  vendor: string | null;
  hostname: string | null;
  ports: number[];
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  prevIp: string | null;
  status: HostStatus;
  asset: { pk: number; code: string; name: string; phoneExt: string | null } | null;
  agent: { deviceId: number; hostname: string } | null;
  note: string | null;
  canSaveMac: boolean;
  label: string | null;
};

export type StatusCounts = Record<HostStatus, number> & { online: number };

export function buildVlanRows(
  vlan: { id: number; guest: boolean; prefix: string },
  hosts: ScanHostInput[],
  ctx: MatchContext,
  state: { freshness: Freshness; successCount: number },
): { rows: ViewRow[]; counts: StatusCounts } {
  const online = hosts.filter((h) => h.missedScans === 0 && h.ip);
  const ipCount = new Map<string, number>();
  for (const h of online) ipCount.set(h.ip!, (ipCount.get(h.ip!) ?? 0) + 1);

  const rows: ViewRow[] = online.map((h) => {
    const c = classifyHost(h, ctx, { guest: vlan.guest, ipShared: (ipCount.get(h.ip!) ?? 0) > 1 });
    return {
      key: `h${h.id}`, hostId: h.id, ip: h.ip!, mac: h.mac, vendor: vendorOf(h.mac), hostname: h.hostname, ports: h.openPorts,
      firstSeenAt: h.firstSeenAt, lastSeenAt: h.lastSeenAt, prevIp: h.prevIp, status: c.status,
      asset: c.asset ? { pk: c.asset.pk, code: c.asset.code, name: c.asset.name, phoneExt: c.asset.phoneExt } : null,
      agent: c.agent ? { deviceId: c.agent.deviceId, hostname: c.agent.hostname } : null,
      note: c.note, canSaveMac: c.canSaveMac, label: h.label,
    };
  });

  // "อยู่ในทะเบียนแต่ไม่ตอบ" — ไม่เคลมเรื่องที่ไม่รู้: วงที่ข้อมูลเก่า/ยังไม่เคยสแกนไม่ออกแถวนี้เลย
  if (!vlan.guest && state.freshness === "fresh") {
    const seenAssets = new Set(rows.map((r) => r.asset?.pk).filter((x) => x != null));
    const holderByIp = new Map<string, ScanHostInput>();
    for (const h of hosts) {
      if (!h.ip) continue;
      const cur = holderByIp.get(h.ip);
      if (!cur || h.lastSeenAt > cur.lastSeenAt) holderByIp.set(h.ip, h);
    }
    for (const [ip, assets] of ctx.byIp) {
      // เทียบกับวงของแถวนี้ตรง ๆ (วงของสาขามาจากเครื่องสแกน ไม่ได้อยู่ในรายการวงของโรงพยาบาล)
      if (vlanOfIp(ip, [{ id: vlan.id, prefix: vlan.prefix, label: "", source: "local", guest: vlan.guest }]) !== vlan.id) continue;
      for (const a of assets) {
        if (seenAssets.has(a.pk)) continue;
        const holder = holderByIp.get(ip);
        const off = holder ? holder.missedScans >= OFF_AFTER_MISSES : state.successCount >= OFF_AFTER_MISSES;
        if (!off) continue;
        rows.push({
          key: `off${a.pk}`, hostId: null, ip, mac: holder?.mac ?? null, vendor: holder ? vendorOf(holder.mac) : null, hostname: holder?.hostname ?? null,
          ports: [], firstSeenAt: holder?.firstSeenAt ?? null, lastSeenAt: holder?.lastSeenAt ?? null, prevIp: null, status: "off",
          asset: { pk: a.pk, code: a.code, name: a.name, phoneExt: a.phoneExt }, agent: null,
          note: holder ? `ไม่ตอบ ${holder.missedScans} รอบติดกัน` : "ยังไม่เคยเห็นในการสแกน", canSaveMac: false, label: null,
        });
      }
    }
  }

  rows.sort((x, y) => ipToInt(x.ip) - ipToInt(y.ip));
  const counts: StatusCounts = { ok: 0, agent: 0, unknown: 0, random: 0, known: 0, conflict: 0, off: 0, online: online.length };
  for (const r of rows) counts[r.status]++;
  return { rows, counts };
}

// ── หมวดแจ้งเตือน "เครื่องไม่รู้จักตัวใหม่" (lib/alerts.ts → ipScanNewUnknown) ──
/** เครื่องที่เห็นครั้งแรกภายในกี่วันถึงนับว่า "ใหม่" */
export const NEW_UNKNOWN_DAYS = 7;
/** ชั่วโมงแรกนับจากเริ่มสแกนวงนั้น = ข้อมูลตั้งต้น (เครื่องที่มีอยู่เดิมทั้งหมด) ไม่นับเป็นเครื่องใหม่ */
export const NEW_UNKNOWN_BASELINE_HOURS = 24;

/**
 * เครื่องไม่รู้จักที่เพิ่งโผล่ในวง — ไม่นับสุ่ม MAC (มือถือส่วนตัว) และที่ตั้งชื่อว่ารู้จักแล้ว
 * วงที่ข้อมูลไม่สดคืนว่าง (ไม่เตือนจากข้อมูลเก่า) · baselineStartMs = เวลาที่เห็นเครื่องแรกสุดของวงนั้น
 */
export function newUnknownHosts(
  vlan: { id: number; guest: boolean; prefix: string },
  hosts: ScanHostInput[],
  ctx: MatchContext,
  opts: { freshness: Freshness; baselineStartMs: number | null; nowMs: number },
): ViewRow[] {
  if (opts.freshness !== "fresh" || opts.baselineStartMs == null) return [];
  const since = Math.max(opts.nowMs - NEW_UNKNOWN_DAYS * 86_400_000, opts.baselineStartMs + NEW_UNKNOWN_BASELINE_HOURS * 3_600_000);
  const { rows } = buildVlanRows(vlan, hosts, ctx, { freshness: opts.freshness, successCount: 0 });
  return rows.filter((r) => r.status === "unknown" && r.firstSeenAt != null && Date.parse(r.firstSeenAt) >= since);
}
