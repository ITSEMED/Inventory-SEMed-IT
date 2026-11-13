import { TH_TIME_ZONE, formatDate } from "@/lib/utils";
import { AGENT_STALE_DAYS } from "./asset-row-config";

/**
 * ตรรกะของส่วนบนหน้ารายละเอียดอุปกรณ์ในธีม nx (asset-item-nx.tsx) — แบบที่อนุมัติ: docs/mockups/asset-item-nx-minimal-d.html
 * ทุกฟังก์ชันรับ `nowMs` เข้ามา ไม่อ่านนาฬิกาเอง (เทสต์ได้ และไม่ต่างกันระหว่างรอบเรนเดอร์)
 */

const DAY = 86_400_000;
export type Tone = "ok" | "warn" | "crit" | "info" | "";
type D = Date | string | null | undefined;
const ms = (d: D): number | null => { if (!d) return null; const t = new Date(d).getTime(); return Number.isFinite(t) ? t : null; };

export function fmtShort(d: Date | string | number): string {
  return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE });
}

/** ระยะเวลาเป็นคำ: "12 วัน" · "5 เดือน" · "1 ปี 11 เดือน" */
export function spanLabel(fromMs: number, toMs: number): string {
  const days = Math.max(0, Math.round((toMs - fromMs) / DAY));
  if (days < 31) return `${days} วัน`;
  const months = Math.floor(days / 30.44);
  const y = Math.floor(months / 12), m = months % 12;
  return y === 0 ? `${m} เดือน` : m === 0 ? `${y} ปี` : `${y} ปี ${m} เดือน`;
}

/** ช่อง "ประกัน" ของแถบตอนนี้ */
/** `soonDays` = policy.alertWindows.warranty */
export function warrantyNow(warrantyEnd: D, nowMs: number, soonDays: number): { head: string; tone: Tone; lines: string[] } {
  const t = ms(warrantyEnd);
  if (t == null) return { head: "ไม่ระบุ", tone: "", lines: ["ยังไม่ได้บันทึกวันหมดประกัน"] };
  if (t < nowMs) return { head: "หมดแล้ว", tone: "crit", lines: [`หมด ${formatDate(new Date(t))}`, `เกินมา ${spanLabel(t, nowMs)}`] };
  const days = Math.ceil((t - nowMs) / DAY);
  if (days <= soonDays) return { head: `เหลือ ${days} วัน`, tone: "warn", lines: [`หมด ${formatDate(new Date(t))}`] };
  return { head: "ยังอยู่ในประกัน", tone: "ok", lines: [`หมด ${formatDate(new Date(t))}`, `เหลืออีก ${spanLabel(nowMs, t)}`] };
}

/** ข้อมูลจาก Agent เท่าที่ส่วนบนของหน้าใช้ — ทุกช่องอาจไม่มี (เครื่องที่ไม่ได้ผูก Agent หรือผู้ใช้ไม่มีสิทธิ์ดู) */
export type AgentLite = {
  lastHeartbeatAt?: D; lastBootAt?: D; agentVersion?: string | null;
  osName?: string | null; osRelease?: string | null; osInstalledAt?: D; lastPatchAt?: D;
  ramTotalMb?: number | null; ramSlotsUsed?: number | null; ramSlotsTotal?: number | null; ramUsedPercent?: number | null;
  pendingReboot?: boolean | null; edrInstalled?: boolean | null;
  cpuModel?: string | null; cpuCores?: number | null; cpuSocket?: string | null;
  gpuName?: string | null; gpuBrand?: string | null;
  baseboard?: string | null; biosVersion?: string | null;
  ipAddress?: string | null; macAddress?: string | null; netSpeedMbps?: number | null; dhcpEnabled?: boolean | null;
};

export type TodoItem = { key: string; tone: Tone; title: string; note: string };
/** เรื่องที่ต้องดูของเครื่องนี้ — รวมสัญญาณที่ระบบมีอยู่แล้วมาไว้ที่เดียว เรียงจากหนักไปเบา */
export function todoItems(i: {
  nowMs: number; warrantyEnd: D;
  /** หน้าต่างเตือนจาก policy (/settings/policies) — ประกันตัวเครื่อง / ประกันชิ้นส่วน */
  warrantyWindowDays: number; componentWindowDays: number;
  openRepair: { ticketNo: string; overdueDays: number } | null;
  agent: AgentLite | null; isComputer: boolean; edrManual: boolean | null;
  labelAttached: boolean;
  componentWarranties: { label: string; daysLeft: number }[];
  /** ชื่อช่องทะเบียนที่ยังว่าง */
  missing: string[];
}): TodoItem[] {
  const out: TodoItem[] = [];
  if (i.openRepair) {
    out.push(i.openRepair.overdueDays > 0
      ? { key: "repair", tone: "crit", title: `ส่งซ่อมเกินกำหนด ${i.openRepair.overdueDays} วัน`, note: `ใบซ่อม ${i.openRepair.ticketNo} ยังไม่ได้รับคืน` }
      : { key: "repair", tone: "warn", title: "กำลังส่งซ่อม", note: `ใบซ่อม ${i.openRepair.ticketNo}` });
  }
  const w = ms(i.warrantyEnd);
  if (w != null) {
    const days = Math.ceil((w - i.nowMs) / DAY);
    if (w < i.nowMs) out.push({ key: "warranty", tone: "crit", title: "ประกันหมดอายุ", note: `หมดตั้งแต่ ${formatDate(new Date(w))} ซ่อมครั้งถัดไปมีค่าใช้จ่าย` });
    else if (days <= i.warrantyWindowDays) out.push({ key: "warranty", tone: "warn", title: `ประกันเหลือ ${days} วัน`, note: `หมด ${formatDate(new Date(w))}` });
  }
  for (const c of i.componentWarranties) {
    if (c.daysLeft >= 0 && c.daysLeft <= i.componentWindowDays) out.push({ key: `cw-${c.label}`, tone: "warn", title: `ประกัน${c.label}เหลือ ${c.daysLeft} วัน`, note: "ประกันรายชิ้นส่วน แยกจากประกันตัวเครื่อง" });
  }
  const a = i.agent;
  if (a) {
    const hb = ms(a.lastHeartbeatAt);
    if (hb != null && i.nowMs - hb > AGENT_STALE_DAYS * DAY) out.push({ key: "agent", tone: "warn", title: "Agent ไม่รายงานตัว", note: `รายงานล่าสุด ${formatDate(new Date(hb))}` });
    if (a.ramUsedPercent != null && a.ramUsedPercent >= 85) {
      const free = (a.ramSlotsTotal ?? 0) - (a.ramSlotsUsed ?? 0);
      out.push({ key: "ram", tone: "warn", title: `RAM ใช้ ${Math.round(a.ramUsedPercent)}%`,
        note: a.ramSlotsTotal ? (free > 0 ? `มีช่องว่างอีก ${free} ช่อง เพิ่มได้โดยไม่ต้องเปลี่ยนของเดิม` : "ช่อง RAM เต็มแล้ว ต้องเปลี่ยนแผงเดิม") : "ค่าตอนที่ Agent รายงานล่าสุด" });
    }
    if (a.pendingReboot) {
      const boot = ms(a.lastBootAt);
      out.push({ key: "reboot", tone: "warn", title: "รอรีสตาร์ตหลังอัปเดต", note: boot != null ? `เปิดเครื่องต่อเนื่องมาตั้งแต่ ${fmtShort(boot)}` : "Windows แจ้งว่ารอรีสตาร์ต" });
    }
  }
  if (i.isComputer) {
    const edr = a?.edrInstalled ?? i.edrManual;
    if (edr === false) out.push({ key: "edr", tone: "warn", title: "ยังไม่มี EDR", note: a?.edrInstalled === false ? "Agent ตรวจไม่พบโปรแกรมป้องกัน" : "ตามที่บันทึกไว้ในทะเบียน" });
  }
  if (!i.labelAttached) out.push({ key: "label", tone: "", title: "ยังไม่ติด Label", note: "พิมพ์ป้ายแล้วติดที่ตัวเครื่อง" });
  if (i.missing.length > 0) out.push({ key: "missing", tone: "", title: `ข้อมูลทะเบียนยังไม่ครบ ${i.missing.length} ช่อง`, note: i.missing.join(" · ") });
  return out;
}

const MOVE_LABEL: Record<string, (who: string | null) => string> = {
  receive: () => "รับเข้า", assign: (w) => (w ? `เบิกให้ ${w}` : "เบิก"), transfer: (w) => (w ? `โอนให้ ${w}` : "โอน"),
  return: () => "คืนเข้าคลัง", repair_out: () => "ส่งซ่อม", repair_in: () => "รับกลับจากซ่อม", retire: () => "ปลดระวาง", lost: () => "สูญหาย", relocate: () => "ย้ายที่ตั้ง", recode: () => "เปลี่ยนรหัส",
};

export type LifeEvent = { key: string; label: string; at: number; tone: Tone; pos: number; showLabel: boolean; /** 0 = ป้ายใต้เส้น · 1 = เหนือเส้น */ lane: 0 | 1; edge: "first" | "last" | "" };
/**
 * เส้นเวลาของเครื่อง — วาดตามสัดส่วนเวลาจริง
 *
 * จุดบนเส้น: วันที่รับเข้า · วันติดตั้ง Windows (จาก Agent) · รายการเคลื่อนย้าย 4 รายการล่าสุด · วันหมดประกัน · วันนี้
 * จุดที่ชิดกันย้ายป้ายขึ้นไปเหนือเส้น ชิดจนลงไม่ได้ทั้งสองแถวจึงไม่ขึ้นป้าย — รายการเต็มอยู่ในแท็บประวัติ
 * คืน null เมื่อมีจุดไม่ถึง 2 จุด (ไม่มีอะไรให้วาด)
 */
export function lifeline(i: {
  nowMs: number; dateAdded: D; osInstalledAt: D; warrantyEnd: D;
  movements: { type: string; date: D; who: string | null }[];
}): { events: LifeEvent[]; okTo: number | null; outFrom: number | null } | null {
  const raw: { key: string; label: string; at: number; tone: Tone; force: boolean }[] = [];
  const added = ms(i.dateAdded), os = ms(i.osInstalledAt), war = ms(i.warrantyEnd);
  if (added != null) raw.push({ key: "added", label: "รับเข้า", at: added, tone: "", force: false });
  if (os != null && (added == null || Math.abs(os - added) > 30 * DAY)) raw.push({ key: "os", label: "ติดตั้ง Windows", at: os, tone: "", force: false });
  i.movements.map((m, n) => ({ m, n, at: ms(m.date) })).filter((x) => x.at != null).sort((a, b) => a.at! - b.at!).slice(-4)
    .forEach(({ m, n, at }) => raw.push({ key: `mv-${n}`, label: (MOVE_LABEL[m.type] ?? (() => m.type))(m.who), at: at!, tone: "", force: false }));
  if (war != null) raw.push({ key: "warranty", label: war < i.nowMs ? "ประกันหมด" : "ประกันจะหมด", at: war, tone: war < i.nowMs ? "crit" : "ok", force: true });
  raw.push({ key: "now", label: "วันนี้", at: i.nowMs, tone: "", force: true });
  raw.sort((a, b) => a.at - b.at);
  // เหตุการณ์วันเดียวกัน (เวลาไทย) รวมเป็นจุดเดียว ป้ายต่อกันด้วย " · " — เช่น เบิกเครื่องวันนี้ จุด "เบิก" ทับจุด "วันนี้"
  // พอดีจนป้ายหนึ่งถูกซ่อน (เจอจริง 17001020, 2569-10-20) · จุดที่รวมแล้วใช้คีย์/สี/การบังคับขึ้นป้ายของตัวที่สำคัญกว่า
  const thDay = (t: number) => Math.floor((t + 7 * 3_600_000) / DAY);
  for (let n = raw.length - 1; n > 0; n--) {
    const a = raw[n - 1], b = raw[n];
    if (thDay(a.at) !== thDay(b.at)) continue;
    const main = b.force || b.tone ? b : a;
    raw.splice(n - 1, 2, { ...main, label: `${a.label} · ${b.label}`, force: a.force || b.force });
  }
  const start = raw[0].at, end = raw[raw.length - 1].at;
  if (raw.length < 2 || end - start < DAY) return null;
  const pos = (t: number) => ((t - start) / (end - start)) * 100;
  // ป้ายวางได้ 2 แถว: ใต้เส้น (lane 0) และเหนือเส้น (lane 1) — จุดที่ชิดกันย้ายป้ายขึ้นไปเหนือเส้น
  // (ผู้ใช้แจ้ง 2569-10-20: จุดที่ไม่มีป้ายต้องชี้เมาส์ถึงจะรู้ว่าคืออะไร · เลือกแบบ A "ป้ายสลับบน-ล่าง")
  // ปลายเส้น/วันนี้/ประกัน วางก่อน แล้วจึงเป็นจุดอื่นตามลำดับเวลา · ชิดจนลงไม่ได้ทั้งสองแถวจึงซ่อนป้าย (อยู่ในแท็บประวัติ)
  const GAP = 13;
  const lanes: number[][] = [[], []];
  const fits = (lane: number, p: number) => lanes[lane].every((f) => Math.abs(f - p) >= GAP);
  const isEdge = (n: number) => n === 0 || n === raw.length - 1;
  const order = raw.map((_, n) => n).sort((a, b) => Number(raw[b].force || isEdge(b)) - Number(raw[a].force || isEdge(a)) || a - b);
  const placed = new Map<number, 0 | 1 | null>();
  for (const n of order) {
    const p = pos(raw[n].at);
    const lane: 0 | 1 | null = fits(0, p) ? 0 : fits(1, p) ? 1 : (raw[n].force || isEdge(n)) ? 1 : null;
    if (lane != null) lanes[lane].push(p);
    placed.set(n, lane);
  }
  const events = raw.map((e, n): LifeEvent => {
    const lane = placed.get(n) ?? null;
    return {
      key: e.key, label: e.label, at: e.at, tone: e.key === "now" ? "info" : e.tone, pos: pos(e.at),
      showLabel: lane != null, lane: lane ?? 0, edge: n === 0 ? "first" : n === raw.length - 1 ? "last" : "",
    };
  });
  return { events, okTo: war != null ? pos(Math.min(war, end)) : null, outFrom: war != null && war < i.nowMs ? pos(war) : null };
}

export type MapNode = { assetId: string; kind: string; title: string; sub: string };
export type DeviceMap = {
  board: string | null;
  parts: { key: string; label: string; main: string; sub: string }[];
  ram: { total: string; slots: (string | null)[]; usedPercent: number | null; note: string } | null;
  disks: { label: string; size: number | null }[]; diskTotal: string | null; diskNote: string;
  left: MapNode[]; right: MapNode[];
  net: { ip: string; note: string } | null;
};
const gb = (text: string | null | undefined): number | null => {
  const m = text?.match(/(\d+(?:\.\d+)?)\s*(TB|GB)/i);
  return m ? Number(m[1]) * (m[2].toUpperCase() === "TB" ? 1000 : 1) : null;
};
const clean = (s: string | null | undefined) => (s ?? "").replace(/\((R|TM)\)/gi, "").replace(/\s+CPU\s+/i, " ").replace(/\s+/g, " ").trim();

/**
 * ผังของเครื่อง — ตัวเครื่องอยู่กลาง (CPU · ช่อง RAM · ดิสก์ · การ์ดจอ) อุปกรณ์ที่ผูกอยู่รอบข้าง
 * ใช้ค่าที่ Agent อ่านจากเครื่องก่อน ไม่มีจึงใช้ชิ้นส่วนในเครื่อง (BOM) แล้วจึงเป็นสเปคที่กรอกไว้
 * คืน null เมื่อไม่มีทั้งชิ้นส่วนและอุปกรณ์ที่ผูก (ไม่มีอะไรให้วาด)
 */
export function deviceMap(i: {
  agent: AgentLite | null;
  spec: { cpu?: string | null; ram?: string | null; vga?: string | null; storage?: string | null; motherboard?: string | null } | null;
  components: { type: string; brand: string | null; model: string | null; spec: string | null; active: boolean }[];
  children: { assetId: string; categoryCode: string; categoryName: string; model: string; detail: string }[];
  network: { ip: string | null; mac?: string | null; speedMbps?: number | null; dhcp?: boolean | null } | null;
}): DeviceMap | null {
  const a = i.agent, active = i.components.filter((c) => c.active);
  const of = (t: string) => active.filter((c) => c.type === t);
  const parts: DeviceMap["parts"] = [];
  const cpu = clean(a?.cpuModel) || clean(of("cpu")[0]?.model ?? of("cpu")[0]?.spec) || clean(i.spec?.cpu);
  if (cpu) parts.push({ key: "cpu", label: "CPU", main: cpu, sub: [a?.cpuCores ? `${a.cpuCores} คอร์` : null, a?.cpuSocket].filter(Boolean).join(" · ") });

  let ram: DeviceMap["ram"] = null;
  const sticks = of("ram").map((c) => c.spec?.split(/\s+/)[0] ?? "ใช้อยู่");
  if (a?.ramSlotsTotal && a.ramSlotsTotal > 0) {
    const total = Math.min(a.ramSlotsTotal, 8), used = Math.min(a.ramSlotsUsed ?? sticks.length, total);
    ram = {
      total: a.ramTotalMb ? `${Math.round(a.ramTotalMb / 1024)} GB` : "",
      slots: Array.from({ length: total }, (_, n) => (n < used ? sticks[n] ?? "ใช้อยู่" : null)),
      usedPercent: a.ramUsedPercent ?? null,
      note: [of("ram")[0]?.spec?.split(/\s+/).slice(1).join(" "), a.ramUsedPercent != null ? `ใช้อยู่ ${Math.round(a.ramUsedPercent)}%` : null].filter(Boolean).join(" · "),
    };
  } else if (sticks.length > 0) {
    ram = { total: "", slots: sticks, usedPercent: null, note: "" };
  } else if (i.spec?.ram) {
    parts.push({ key: "ram", label: "RAM", main: i.spec.ram, sub: "" });
  }

  const drives = of("storage");
  const disks = drives.map((c) => ({ label: c.spec?.split(/\s+/)[0] ?? c.model ?? "ดิสก์", size: gb(c.spec) }));
  const sum = disks.reduce((s, d) => s + (d.size ?? 0), 0);
  if (disks.length === 0 && i.spec?.storage) parts.push({ key: "storage", label: "ที่เก็บข้อมูล", main: i.spec.storage, sub: "" });

  const gpu = clean(a?.gpuName) || clean(of("gpu")[0]?.model) || clean(i.spec?.vga);
  if (gpu) parts.push({ key: "gpu", label: "การ์ดจอ", main: gpu, sub: a?.gpuBrand ?? of("gpu")[0]?.brand ?? "" });

  const board = [a?.baseboard ?? i.spec?.motherboard ?? of("motherboard")[0]?.model, a?.biosVersion ? `BIOS ${a.biosVersion}` : null].filter(Boolean).join(" · ") || null;
  const node = (c: (typeof i.children)[number]): MapNode => ({ assetId: c.assetId, kind: c.categoryName, title: c.model || c.assetId, sub: c.detail });
  const left = i.children.filter((c) => c.categoryCode === "02").map(node);
  const right = i.children.filter((c) => c.categoryCode !== "02").map(node);
  const n = i.network;
  const ip = n?.ip ?? a?.ipAddress ?? null;
  const net = ip ? { ip, note: [n?.dhcp === false || a?.dhcpEnabled === false ? "IP คงที่" : null, (n?.speedMbps ?? a?.netSpeedMbps) ? `${n?.speedMbps ?? a?.netSpeedMbps} Mbps` : null, n?.mac ?? a?.macAddress].filter(Boolean).join(" · ") } : null;

  const hasChassis = parts.length > 0 || ram != null || disks.length > 0;
  if (!hasChassis && left.length + right.length === 0) return null;
  return {
    board, parts, ram, disks, diskTotal: sum > 0 ? `${Math.round(sum)} GB` : null,
    diskNote: drives.map((c) => c.model).filter(Boolean).join(" · "), left, right, net,
  };
}
