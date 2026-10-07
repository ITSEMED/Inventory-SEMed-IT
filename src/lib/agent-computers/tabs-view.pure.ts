/**
 * ตรรกะของแท็บ "รายการเครื่อง" · "ความคืบหน้าติดตั้ง" · "การเปลี่ยนแปลงล่าสุด" ในหมวด Agent
 * client-safe (ห้าม import prisma / server-only) · กฎของโดเมนตัดสินฝั่ง server แล้ว ไฟล์นี้แค่กรอง เรียง จัดกลุ่ม
 */
import { byReachable, bySilentLongest, type OverviewDevice } from "@/lib/agent-computers/overview-view.pure";

// ───────────────────────────── รายการเครื่อง ─────────────────────────────

export type DeviceFilterKey = "all" | "online" | "silent" | "edr" | "license" | "patch" | "eos" | "blacklist" | "agent";

/** ตัวกรองของแท็บรายการเครื่อง — คีย์ของข้อที่ต้องจัดการตรงกับ CheckKey ของหน้าภาพรวม (ลิงก์ ?f=<key> ข้ามหน้ากันได้) */
export const DEVICE_FILTERS: { key: DeviceFilterKey; label: string; issue?: boolean; match: (d: OverviewDevice) => boolean }[] = [
  { key: "all", label: "ทั้งหมด", match: () => true },
  { key: "online", label: "ออนไลน์", match: (d) => d.tier === "online" },
  { key: "silent", label: "เงียบ", match: (d) => d.tier !== "online" },
  { key: "edr", label: "ไม่มี EDR", issue: true, match: (d) => !d.edrInstalled },
  { key: "license", label: "ไม่แท้", issue: true, match: (d) => d.osGenuine === false || d.officeGenuine === false },
  { key: "patch", label: "ค้างแพตช์", issue: true, match: (d) => d.stalePatch },
  { key: "eos", label: "Windows หมดการสนับสนุน", issue: true, match: (d) => d.eos },
  { key: "blacklist", label: "ซอฟต์แวร์ต้องสงสัย", issue: true, match: (d) => d.blacklistedCount > 0 },
  { key: "agent", label: "Agent เก่า", issue: true, match: (d) => d.agentOutdated },
];

export type DeviceIssue = { key: string; tone: "crit" | "warn"; label: string };

/** ข้อที่เครื่องนี้ติด เรียงตามความร้ายแรง — ใช้เป็นป้ายในแถวและในไฟล์ส่งออก (Windows หมดการสนับสนุนแสดงในคอลัมน์ Windows ไม่นับที่นี่) */
export function deviceIssues(d: OverviewDevice, currentAgentVersion: string): DeviceIssue[] {
  const out: DeviceIssue[] = [];
  if (!d.edrInstalled) out.push({ key: "edr", tone: "crit", label: "ไม่มี EDR" });
  if (d.osGenuine === false || d.officeGenuine === false) {
    out.push({ key: "license", tone: "crit", label: `${[d.osGenuine === false && "Windows", d.officeGenuine === false && "Office"].filter(Boolean).join(" และ ")} ไม่แท้` });
  }
  if (d.blacklistedCount > 0) out.push({ key: "blacklist", tone: "crit", label: `ซอฟต์แวร์ต้องสงสัย ${d.blacklistedCount}` });
  if (d.stalePatch) out.push({ key: "patch", tone: "warn", label: d.patchDays != null ? `ค้างแพตช์ ${d.patchDays.toLocaleString("en-US")} วัน` : "ค้างแพตช์" });
  if (d.agentOutdated) out.push({ key: "agent", tone: "warn", label: `Agent รุ่น ${d.agentVersion ?? "?"} (ล่าสุด ${currentAgentVersion})` });
  return out;
}

export type DeviceSortKey = "issue" | "silent" | "name";

export function sortDevices(list: OverviewDevice[], sort: DeviceSortKey, currentAgentVersion: string): OverviewDevice[] {
  const out = list.slice();
  if (sort === "name") return out.sort((a, b) => a.hostname.localeCompare(b.hostname));
  if (sort === "silent") return out.sort(bySilentLongest);
  // ข้อที่ติดมากสุดขึ้นก่อน เท่ากันให้เครื่องที่ติดต่อได้ตอนนี้ขึ้นก่อน
  const n = new Map(out.map((d) => [d.id, deviceIssues(d, currentAgentVersion).length]));
  return out.sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0) || byReachable(a, b));
}

// ───────────────────────────── ความคืบหน้าติดตั้ง ─────────────────────────────

export type CoverageGroup = { name: string; installed: number; total: number };

/** นับติดตั้งแล้ว/ทั้งหมด รายกลุ่ม (แผนกหรือสาขา) — กลุ่มที่ยังขาดมากสุดขึ้นก่อน กลุ่มที่ไม่ระบุชื่อรวมเป็น "ไม่ระบุ" */
export function coverageGroups<T extends { installed: boolean }>(rows: T[], nameOf: (r: T) => string | null): CoverageGroup[] {
  const map = new Map<string, CoverageGroup>();
  for (const r of rows) {
    const name = nameOf(r)?.trim() || "ไม่ระบุ";
    const g = map.get(name) ?? { name, installed: 0, total: 0 };
    g.total++;
    if (r.installed) g.installed++;
    map.set(name, g);
  }
  return Array.from(map.values()).sort((a, b) => (b.total - b.installed) - (a.total - a.installed) || b.total - a.total || a.name.localeCompare(b.name));
}

// ───────────────────────────── การเปลี่ยนแปลงล่าสุด ─────────────────────────────

export type ChangeLike = { id: number; deviceId: number; kind: string; detail: string | null; createdAt: Date | string };

export type MergedChange<T extends ChangeLike> = {
  /** รายการล่าสุดของกลุ่ม */
  latest: T;
  count: number;
  /** ครั้งแรกที่พบในช่วงที่โหลดมา (มิลลิวินาที) */
  firstMs: number;
};

const ms = (d: Date | string) => new Date(d).getTime();

/**
 * รวมรายการที่ซ้ำกัน (เครื่อง + ประเภท + รายละเอียดเดียวกัน) เป็นแถวเดียว — Agent รายงานเรื่องเดิมซ้ำทุกรอบสแกน
 * จนกว่าจะแก้ที่ต้นเหตุ จึงดันเหตุการณ์จริงจมหาย · คงลำดับของรายการล่าสุด (ต้องส่งเข้ามาเรียงใหม่สุดก่อน)
 */
export function mergeRepeatedChanges<T extends ChangeLike>(rows: T[]): MergedChange<T>[] {
  const map = new Map<string, MergedChange<T>>();
  for (const r of rows) {
    const key = `${r.deviceId}|${r.kind}|${r.detail ?? ""}`;
    const g = map.get(key);
    if (g) {
      g.count++;
      g.firstMs = Math.min(g.firstMs, ms(r.createdAt));
      if (ms(r.createdAt) > ms(g.latest.createdAt)) g.latest = r;
    } else {
      map.set(key, { latest: r, count: 1, firstMs: ms(r.createdAt) });
    }
  }
  return Array.from(map.values()).sort((a, b) => ms(b.latest.createdAt) - ms(a.latest.createdAt));
}

/** จำนวนรายการรายวัน ย้อนหลัง `days` วันจนถึงวันนี้ตามเวลาไทย (ตัวสุดท้าย = วันนี้) */
export function changesPerDay(rows: { createdAt: Date | string }[], nowMs: number, days: number): number[] {
  const TH = 7 * 60 * 60 * 1000, DAY = 24 * 60 * 60 * 1000;
  const today = Math.floor((nowMs + TH) / DAY);
  const out = Array.from({ length: days }, () => 0);
  for (const r of rows) {
    const i = days - 1 - (today - Math.floor((ms(r.createdAt) + TH) / DAY));
    if (i >= 0 && i < days) out[i]++;
  }
  return out;
}
