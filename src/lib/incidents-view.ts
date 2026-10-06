/**
 * ตรรกะของหน้า /incidents และ /incidents/[id] (ธีม nx) — สถานะ ต้นเหตุ กรอง ค้นหา เรียง จัดกลุ่ม แบ่งหน้า
 * ปฏิทินรายวัน และสัดส่วนของแถบเวลา · หน้าจอ: components/incidents/incidents-nx-view.tsx
 *
 * ช่วงเวลา (ผู้ใช้เดือดร้อน / รอผู้ให้บริการ) ใช้นิยามเดียวกับ lib/incident-report.ts และ docs/adr/0019 —
 * ที่เพิ่มในไฟล์นี้มีแค่ "เหตุที่ยังไม่จบ" ซึ่งนับถึงเวลาปัจจุบัน (nowMs ที่ server ส่งมา) เพื่อบอกว่าค้างมานานเท่าไร
 * ตัวเลขรวมของทะเบียนยังมาจาก summarizeIncidents()/byVendor() ที่นับเฉพาะช่วงที่ปิดแล้วเหมือนเดิม
 *
 * ไฟล์นี้ไม่จัดรูปวันที่และไม่อ่านเขตเวลา — วันที่ทุกค่า server จัดรูปตามเวลาไทยมาแล้ว (Vercel เป็น UTC)
 */

import { CATEGORY_TH, RESPONSIBILITY_TH, type IncidentCategoryKey, type IncidentResponsibilityKey } from "@/lib/incident-report";

export type IncidentViewRow = {
  id: number;
  category: IncidentCategoryKey;
  title: string;
  responsibility: IncidentResponsibilityKey;
  vendorId: number | null;
  vendorName: string | null;
  requestId: number | null;
  requestNo: string | null;
  cause: string | null;
  note: string | null;
  /** เวลาทั้ง 4 จุดเป็น ms (null = ยังไม่บันทึก) */
  detMs: number;
  actMs: number | null;
  mitMs: number | null;
  resMs: number | null;
  /** yyyy-mm-dd ของวันที่รู้เหตุ ตามเวลาไทย */
  dayKey: string;
  /** ปี ค.ศ. × 12 + เดือน (0–11) ของวันที่รู้เหตุ ตามเวลาไทย */
  monthIndex: number;
  /** "23 ก.ย. 69" / "08:50 น." */
  detDate: string;
  detTime: string;
  /** "23 ก.ย. 69 08:50 น." ของแต่ละจุด (null = ยังไม่บันทึก) */
  detLabel: string;
  actLabel: string | null;
  mitLabel: string | null;
  resLabel: string | null;
  /** "23 ก.ย. 69" ของวันที่ระบบกลับมาปกติ */
  resDate: string | null;
  /** ISO ของแต่ละจุด — ค่าเริ่มต้นของฟอร์มแก้ไข */
  detIso: string;
  actIso: string | null;
  mitIso: string | null;
  resIso: string | null;
};

const MIN = 60000;
const span = (from: number | null, to: number | null) => (from == null || to == null ? null : Math.max(0, (to - from) / MIN));

export type IncidentState = "restored" | "mitigated" | "down";
export const INCIDENT_STATE_LABEL: Record<IncidentState, string> = {
  restored: "กลับมาปกติแล้ว",
  mitigated: "ใช้ทางเลี่ยงอยู่",
  down: "กำลังขัดข้อง",
};

export function incidentState(r: Pick<IncidentViewRow, "mitMs" | "resMs">): IncidentState {
  return r.resMs != null ? "restored" : r.mitMs != null ? "mitigated" : "down";
}

/** นาทีจากรู้เหตุถึงเริ่มลงมือ — null = ยังไม่บันทึกเวลาเริ่มลงมือ */
export const responseMinutes = (r: IncidentViewRow) => span(r.detMs, r.actMs);
/** นาทีที่ผู้ใช้เดือดร้อน — เหตุที่ผู้ใช้ยังทำงานไม่ได้นับถึงตอนนี้ */
export const impactMinutesNow = (r: IncidentViewRow, nowMs: number) => span(r.detMs, r.mitMs ?? r.resMs ?? nowMs) ?? 0;
/** นาทีที่รอผู้ให้บริการ — null = ไม่มีทางเลี่ยง จึงไม่มีช่วงรอ · ระบบจริงยังไม่กลับมานับถึงตอนนี้ */
export const waitMinutesNow = (r: IncidentViewRow, nowMs: number) => (r.mitMs == null ? null : span(r.mitMs, r.resMs ?? nowMs));
/** นาทีทั้งหมดของเหตุ (รู้เหตุ → ปกติจริง หรือถึงตอนนี้) */
export const totalMinutesNow = (r: IncidentViewRow, nowMs: number) => span(r.detMs, r.resMs ?? nowMs) ?? 0;

/** ต้นเหตุเป็นค่าเดียว: ชื่อผู้ให้บริการเมื่อสาเหตุอยู่ภายนอก ไม่งั้นเป็น "ภายในองค์กร" / "ยังสรุปไม่ได้" */
export const EXTERNAL_UNNAMED = "ผู้ให้บริการภายนอก (ไม่ระบุชื่อ)";
export function incidentOrigin(r: Pick<IncidentViewRow, "responsibility" | "vendorName">): string {
  return r.responsibility === "external" ? (r.vendorName?.trim() || EXTERNAL_UNNAMED) : RESPONSIBILITY_TH[r.responsibility];
}

export type IncidentFocus =
  | { by: "category"; key: IncidentCategoryKey }
  | { by: "origin"; name: string }
  | { by: "month"; index: number }
  | { by: "wait" }
  | { by: "noAction" };

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const incidentMonthShort = (index: number) => TH_MONTHS[index % 12];
export const incidentMonthLabel = (index: number) => `${TH_MONTHS[index % 12]} ${Math.floor(index / 12) + 543}`;

export function matchesIncidentFocus(r: IncidentViewRow, f: IncidentFocus | null): boolean {
  if (!f) return true;
  if (f.by === "category") return r.category === f.key;
  if (f.by === "origin") return incidentOrigin(r) === f.name;
  if (f.by === "month") return r.monthIndex === f.index;
  if (f.by === "wait") return r.mitMs != null && r.resMs != null && r.resMs > r.mitMs;
  return r.actMs == null;
}

export function incidentFocusLabel(f: IncidentFocus): string {
  if (f.by === "category") return CATEGORY_TH[f.key];
  if (f.by === "origin") return f.name;
  if (f.by === "month") return incidentMonthLabel(f.index);
  if (f.by === "wait") return "มีเวลารอผู้ให้บริการ";
  return "ยังไม่บันทึกเวลาเริ่มลงมือ";
}

export const sameIncidentFocus = (a: IncidentFocus | null, b: IncidentFocus | null) => JSON.stringify(a) === JSON.stringify(b);

/** ค้นหาแบบไม่สนตัวพิมพ์: เรื่อง สาเหตุ การแก้ไข ผู้ให้บริการ เลขคำร้อง ประเภทระบบ */
export function matchesIncidentQuery(r: IncidentViewRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [r.title, r.cause, r.note, r.vendorName, r.requestNo, CATEGORY_TH[r.category]].some((v) => v?.toLowerCase().includes(q));
}

export type IncidentSortKey = "detected" | "response" | "impact" | "wait";
export const INCIDENT_SORT_LABEL: Record<IncidentSortKey, string> = {
  detected: "เริ่มเกิดเหตุ",
  response: "เริ่มลงมือใน",
  impact: "ผู้ใช้เดือดร้อน",
  wait: "รอผู้ให้บริการ",
};
export type IncidentSort = { key: IncidentSortKey; dir: 1 | -1 };
export const DEFAULT_INCIDENT_SORT: IncidentSort = { key: "detected", dir: -1 };

export type IncidentGroupBy = "none" | "category" | "origin";
const groupKey = (r: IncidentViewRow, by: IncidentGroupBy) => (by === "category" ? CATEGORY_TH[r.category] : incidentOrigin(r));

/**
 * เรียงรายการ — ค่าที่ยังไม่มี (เช่น ยังไม่บันทึกเวลาเริ่มลงมือ) อยู่ท้ายเสมอไม่ว่าเรียงทางไหน
 * จัดกลุ่ม: กลุ่มที่มีมากขึ้นก่อน ในกลุ่มเรียงตามคอลัมน์ที่เลือก · ต้องเรียงทั้งชุดก่อนแบ่งหน้า
 */
export function orderIncidents(rows: IncidentViewRow[], sort: IncidentSort, by: IncidentGroupBy, nowMs: number): IncidentViewRow[] {
  const value = (r: IncidentViewRow): number | null =>
    sort.key === "detected" ? r.detMs : sort.key === "response" ? responseMinutes(r) : sort.key === "impact" ? impactMinutesNow(r, nowMs) : waitMinutesNow(r, nowMs);
  const cmp = (a: IncidentViewRow, b: IncidentViewRow) => {
    const x = value(a), y = value(b);
    if (x == null && y == null) return b.detMs - a.detMs;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x - y) * sort.dir || b.detMs - a.detMs;
  };
  if (by === "none") return [...rows].sort(cmp);
  const size = new Map<string, number>();
  for (const r of rows) size.set(groupKey(r, by), (size.get(groupKey(r, by)) ?? 0) + 1);
  return [...rows].sort((a, b) => {
    const ka = groupKey(a, by), kb = groupKey(b, by);
    if (ka !== kb) return (size.get(kb) ?? 0) - (size.get(ka) ?? 0) || ka.localeCompare(kb, "th");
    return cmp(a, b);
  });
}

export type IncidentGroup = { key: string; total: number; rows: IncidentViewRow[] };

/** จัดแถวของหน้าปัจจุบันเป็นกลุ่ม — `total` คือจำนวนของกลุ่มในรายการที่กรองแล้วทั้งหมด ไม่ใช่เฉพาะหน้านี้ */
export function groupIncidents(pageRows: IncidentViewRow[], allRows: IncidentViewRow[], by: IncidentGroupBy): IncidentGroup[] {
  if (by === "none") return pageRows.length ? [{ key: "", total: allRows.length, rows: pageRows }] : [];
  const totals = new Map<string, number>();
  for (const r of allRows) totals.set(groupKey(r, by), (totals.get(groupKey(r, by)) ?? 0) + 1);
  const groups: IncidentGroup[] = [];
  for (const r of pageRows) {
    const key = groupKey(r, by);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.rows.push(r);
    else groups.push({ key, total: totals.get(key) ?? 0, rows: [r] });
  }
  return groups;
}

export const INCIDENT_PAGE_SIZES = [25, 50, 100] as const;
export type IncidentPage = { page: number; pages: number; from: number; to: number; rows: IncidentViewRow[] };

export function paginateIncidents(rows: IncidentViewRow[], page: number, size: number): IncidentPage {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  const slice = rows.slice(start, start + size);
  return { page: current, pages, from: slice.length ? start + 1 : 0, to: start + slice.length, rows: slice };
}

// ── แถบเวลา ──────────────────────────────────────────────────────────────────

export type IncidentBar = {
  /** ความยาวแถบเทียบกับช่องเต็ม (0–1) */
  width: number;
  /** สัดส่วนช่วงผู้ใช้เดือดร้อน และช่วงรอผู้ให้บริการ ภายในแถบ (รวมกัน = 1) */
  impact: number;
  wait: number;
  /** ตำแหน่งขีด "เริ่มลงมือ" ภายในช่วงผู้ใช้เดือดร้อน (0–100) — null = ยังไม่บันทึก */
  actionAt: number | null;
  state: IncidentState;
};

/**
 * สัดส่วนของแถบเวลาหนึ่งเหตุ — `scaleMinutes` คือความยาวที่เท่ากับช่องเต็ม (ดู barScaleMinutes)
 * เหตุที่ยังไม่จบยาวเต็มช่องเสมอ: ยังไม่รู้ว่าจะจบเมื่อไร และถ้าเอาไปเทียบสเกล เหตุค้างเหตุเดียวจะกดแถบอื่นจนมองไม่เห็น
 */
export function incidentBar(r: IncidentViewRow, nowMs: number, scaleMinutes: number): IncidentBar {
  const total = Math.max(1, totalMinutesNow(r, nowMs));
  const impact = impactMinutesNow(r, nowMs);
  const wait = waitMinutesNow(r, nowMs) ?? 0;
  const response = responseMinutes(r);
  const state = incidentState(r);
  return {
    width: state === "restored" ? Math.min(1, total / Math.max(1, scaleMinutes)) : 1,
    impact: impact / total,
    wait: wait / total,
    actionAt: response == null ? null : Math.min(100, (response / Math.max(1, impact)) * 100),
    state,
  };
}

/** สเกลของแถบในหน้าที่แสดงอยู่ = เหตุที่จบแล้วที่นานที่สุดในหน้านั้น */
export function barScaleMinutes(pageRows: IncidentViewRow[], nowMs: number): number {
  return Math.max(1, ...pageRows.filter((r) => r.resMs != null).map((r) => totalMinutesNow(r, nowMs)));
}

// ── ปฏิทินรายวัน ─────────────────────────────────────────────────────────────

export type IncidentDayLevel = 0 | 1 | 2 | 3 | "open" | "future";
export type IncidentDay = { key: string; monthIndex: number; level: IncidentDayLevel; count: number; worstMinutes: number };

const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86400000;

/**
 * 53 สัปดาห์ (จันทร์–อาทิตย์) ที่จบในสัปดาห์ของ `todayKey` เรียงเก่า→ใหม่ ทีละวัน
 * ระดับสีของวัน = เวลาที่ผู้ใช้เดือดร้อนนานที่สุดของวันนั้น: ไม่ถึง 30 นาที · 30 นาทีถึง 2 ชม. · นานกว่า 2 ชม. · มีเหตุที่ยังไม่จบ
 * คำนวณบนวันที่ปฏิทินล้วน ๆ (Date.UTC ของ yyyy-mm-dd) จึงไม่ขึ้นกับเขตเวลาของเครื่อง
 */
export function incidentCalendar(rows: IncidentViewRow[], todayKey: string, nowMs: number): IncidentDay[] {
  const byDay = new Map<string, { count: number; worst: number; open: boolean }>();
  for (const r of rows) {
    const d = byDay.get(r.dayKey) ?? { count: 0, worst: 0, open: false };
    d.count++;
    d.worst = Math.max(d.worst, impactMinutesNow(r, nowMs));
    d.open = d.open || r.resMs == null;
    byDay.set(r.dayKey, d);
  }
  const today = Date.UTC(Number(todayKey.slice(0, 4)), Number(todayKey.slice(5, 7)) - 1, Number(todayKey.slice(8, 10)));
  const mondayOffset = (new Date(today).getUTCDay() + 6) % 7;
  const start = today - mondayOffset * DAY - 52 * 7 * DAY;
  const out: IncidentDay[] = [];
  for (let i = 0; i < 53 * 7; i++) {
    const ms = start + i * DAY;
    const key = ymd(ms);
    const monthIndex = Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;
    if (ms > today) { out.push({ key, monthIndex, level: "future", count: 0, worstMinutes: 0 }); continue; }
    const d = byDay.get(key);
    const level: IncidentDayLevel = !d ? 0 : d.open ? "open" : d.worst >= 120 ? 3 : d.worst >= 30 ? 2 : 1;
    out.push({ key, monthIndex, level, count: d?.count ?? 0, worstMinutes: d?.worst ?? 0 });
  }
  return out;
}

/** 12 เดือนล่าสุด (จบที่เดือนของ todayKey) พร้อมจำนวนเหตุ — ปุ่มกรองใต้ปฏิทิน */
export function incidentMonths(rows: IncidentViewRow[], todayKey: string): { index: number; count: number }[] {
  const last = Number(todayKey.slice(0, 4)) * 12 + Number(todayKey.slice(5, 7)) - 1;
  const counts = new Map<number, number>();
  for (const r of rows) counts.set(r.monthIndex, (counts.get(r.monthIndex) ?? 0) + 1);
  const out: { index: number; count: number }[] = [];
  for (let i = last - 11; i <= last; i++) out.push({ index: i, count: counts.get(i) ?? 0 });
  return out;
}

// ── ต้นเหตุ ──────────────────────────────────────────────────────────────────

export type IncidentOriginRow = { name: string; count: number; waitMinutes: number; impactMinutes: number; undetermined: boolean };

/**
 * สรุปรายต้นเหตุ — กี่ครั้ง รอผู้ให้บริการรวม ผู้ใช้เดือดร้อนรวม (นับเฉพาะช่วงที่ปิดแล้ว เหมือน byVendor() ของรายงาน)
 * เรียงจำนวนครั้งมาก→น้อย เท่ากันเรียงเวลารอมาก→น้อย
 */
export function incidentOrigins(rows: IncidentViewRow[]): IncidentOriginRow[] {
  const map = new Map<string, IncidentOriginRow>();
  for (const r of rows) {
    const name = incidentOrigin(r);
    const cur = map.get(name) ?? { name, count: 0, waitMinutes: 0, impactMinutes: 0, undetermined: r.responsibility === "undetermined" };
    cur.count++;
    cur.waitMinutes += span(r.mitMs, r.resMs) ?? 0;
    cur.impactMinutes += span(r.detMs, r.mitMs ?? r.resMs) ?? 0;
    map.set(name, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.waitMinutes - a.waitMinutes || a.name.localeCompare(b.name, "th"));
}

/** จุดเวลาถัดไปที่ลงเวลาได้ของเหตุที่ยังไม่จบ — ต้องเริ่มลงมือก่อน แล้วจึงเป็นผู้ใช้ทำงานได้ / ระบบปกติ */
export type IncidentStampField = "actionStartedAt" | "mitigatedAt" | "restoredAt";
export function nextStamps(r: Pick<IncidentViewRow, "actMs" | "mitMs" | "resMs">): IncidentStampField[] {
  if (r.resMs != null) return [];
  if (r.actMs == null) return ["actionStartedAt"];
  return r.mitMs == null ? ["mitigatedAt", "restoredAt"] : ["restoredAt"];
}
export const STAMP_BUTTON_LABEL: Record<IncidentStampField, string> = {
  actionStartedAt: "เริ่มลงมือแล้ว",
  mitigatedAt: "ผู้ใช้กลับมาทำงานได้แล้ว",
  restoredAt: "ระบบกลับมาปกติแล้ว",
};
