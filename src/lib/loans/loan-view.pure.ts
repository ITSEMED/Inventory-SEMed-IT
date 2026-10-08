/**
 * ตรรกะของหน้า /loans (ธีม nx) — ฟังก์ชันล้วน ไม่แตะ DB/เวลาเครื่อง
 * วันที่ทุกตัวเป็นข้อความ yyyy-mm-dd (คอลัมน์ `@db.Date` ตัดด้วย toISOString().slice(0, 10) ได้ตรง ๆ)
 * และ "วันนี้" ต้องส่งเข้ามาจาก server (`todayISOInThailand()`) — ห้ามหาวันนี้เองในไฟล์นี้
 */

export type OpenLoanStatus = "requested" | "approved" | "picked_up";
/** กลุ่มของคิว = สิ่งที่ต้องทำกับใบนั้น เรียงตามความเร่ง */
export type LoanGroup = "overdue" | "requested" | "approved" | "out";
/** ตัวกรองจากแถบขั้นของงาน — "picked" รวมทั้งที่เกินกำหนดและยังไม่เกิน */
export type LoanFilter = "all" | "requested" | "approved" | "picked" | "overdue";

export type LoanSpan = { status: OpenLoanStatus; start: string; end: string };

export const LOAN_GROUPS: readonly { key: LoanGroup; label: string; tone: "crit" | "info" | "warn" | "ok" }[] = [
  { key: "overdue", label: "เกินกำหนดคืน", tone: "crit" },
  { key: "requested", label: "รออนุมัติ", tone: "info" },
  { key: "approved", label: "รอมารับเครื่อง", tone: "warn" },
  { key: "out", label: "กำลังยืม", tone: "ok" },
];

const DAY_MS = 86400000;
const toUtc = (iso: string) => Date.parse(`${iso}T00:00:00.000Z`);

/** จำนวนวันจาก `from` ถึง `to` (to − from) */
export function dayDiff(to: string, from: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function addDays(iso: string, n: number): string {
  return new Date(toUtc(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

/** "9 ต.ค." — ไม่มีปี ใช้ในแถวที่วันอยู่ใกล้วันนี้ */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${TH_MONTHS[m - 1]}`;
}

export function shortRange(start: string, end: string): string {
  return start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`;
}

/** จำนวนวันที่ยืม นับทั้งวันแรกและวันสุดท้าย */
export function loanDays(l: { start: string; end: string }): number {
  return dayDiff(l.end, l.start) + 1;
}

export function loanGroup(l: { status: OpenLoanStatus; end: string }, today: string): LoanGroup {
  if (l.status !== "picked_up") return l.status;
  return l.end < today ? "overdue" : "out";
}

export function matchesLoanFilter(l: { status: OpenLoanStatus; end: string }, filter: LoanFilter, today: string): boolean {
  if (filter === "all") return true;
  if (filter === "picked") return l.status === "picked_up";
  return loanGroup(l, today) === filter;
}

export type LoanCounts = Record<LoanGroup, number> & { dueToday: number; pickupDue: number };

export function countLoans(loans: readonly LoanSpan[], today: string): LoanCounts {
  const c: LoanCounts = { overdue: 0, requested: 0, approved: 0, out: 0, dueToday: 0, pickupDue: 0 };
  for (const l of loans) {
    const g = loanGroup(l, today);
    c[g] += 1;
    if (g === "out" && l.end === today) c.dueToday += 1;
    if (g === "approved" && l.start <= today) c.pickupDue += 1;
  }
  return c;
}

/** เรียงในกลุ่ม: ใบที่รอ (ขอ/อนุมัติ) เรียงตามวันเริ่ม · ใบที่เครื่องออกไปแล้วเรียงตามกำหนดคืน */
export function compareInGroup<T extends LoanSpan & { id: number }>(a: T, b: T): number {
  const key = (l: T) => (l.status === "picked_up" ? l.end : l.start);
  return key(a).localeCompare(key(b)) || a.id - b.id;
}

/** เรียงทั้งคิว: ตามลำดับกลุ่มใน LOAN_GROUPS แล้วตาม compareInGroup */
export function sortQueue<T extends LoanSpan & { id: number }>(loans: readonly T[], today: string): T[] {
  const rank = (l: T) => LOAN_GROUPS.findIndex((g) => g.key === loanGroup(l, today));
  return [...loans].sort((a, b) => rank(a) - rank(b) || compareInGroup(a, b));
}

/**
 * สถานะของเครื่องหนึ่งเครื่อง ณ วันนี้ จากใบยืมที่ยังเปิดของเครื่องนั้น
 * - out/late: มีคนถือเครื่องอยู่ (late = เลยกำหนดคืน)
 * - waiting: เครื่องอยู่ที่ IT แต่มีใบอนุมัติแล้วที่ถึงวันนัดรับ — ไม่ควรปล่อยให้คนอื่น
 * - free: ให้ยืมได้ (`until` = วันสุดท้ายที่ว่างก่อนถึงการจองถัดไป ถ้ามี)
 */
export type DeviceState<T extends LoanSpan> =
  | { kind: "late" | "out"; holder: T }
  | { kind: "waiting"; next: T }
  | { kind: "free"; next: T | null; until: string | null };

export function deviceState<T extends LoanSpan>(loans: readonly T[], today: string): DeviceState<T> {
  const holder = loans.find((l) => l.status === "picked_up");
  if (holder) return { kind: holder.end < today ? "late" : "out", holder };
  const upcoming = loans.filter((l) => l.status !== "picked_up").sort((a, b) => a.start.localeCompare(b.start));
  const due = upcoming.find((l) => l.status === "approved" && l.start <= today);
  if (due) return { kind: "waiting", next: due };
  const next = upcoming[0] ?? null;
  return { kind: "free", next, until: next && next.start > today ? addDays(next.start, -1) : null };
}

/** ตารางจอง: ช่วงที่แสดง เริ่มก่อนวันนี้ 2 วัน รวม 14 วัน */
export const BOARD_LEAD_DAYS = 2;
export const BOARD_DAYS = 14;

export type BoardDay = { iso: string; dow: string; day: number; isToday: boolean; isSunday: boolean };

export function boardDays(today: string): BoardDay[] {
  return Array.from({ length: BOARD_DAYS }, (_, k) => {
    const iso = addDays(today, k - BOARD_LEAD_DAYS);
    const dow = new Date(toUtc(iso)).getUTCDay();
    return { iso, dow: TH_DOW[dow], day: Number(iso.slice(8)), isToday: iso === today, isSunday: dow === 0 };
  });
}

export type BoardBarKind = "late" | "out" | "ok" | "req" | "done";
export type BoardBar = { kind: BoardBarKind; leftPct: number; widthPct: number };

export type AnyLoanStatus = OpenLoanStatus | "returned" | "cancelled";
/** ใบยืมสำหรับวาดแท่ง — returnedAt มีเมื่อรับคืนแล้ว (ใบเก่าบางใบคืนแล้วแต่ไม่ได้บันทึกวันรับคืน) */
export type BarLoan = { status: AnyLoanStatus; start: string; end: string; returnedAt?: string | null };

/**
 * วันสุดท้ายที่เครื่องถูกใช้/ถูกกันไว้ของใบนั้น
 * คืนแล้ว = วันรับคืนจริง (ไม่มีก็ใช้กำหนดคืน) · ยังถืออยู่และเลยกำหนด = วันนี้ (เครื่องยังไม่กลับ) · นอกนั้น = กำหนดคืน
 */
export function occupiedEnd(l: BarLoan, today: string): string {
  if (l.status === "returned") return l.returnedAt ?? l.end;
  if (l.status === "picked_up" && l.end < today) return today;
  return l.end;
}

export function barKind(l: BarLoan, today: string): BoardBarKind {
  if (l.status === "returned") return "done";
  if (l.status === "picked_up") return l.end < today ? "late" : "out";
  return l.status === "approved" ? "ok" : "req";
}

/** แท่งของใบยืมในช่วงวันที่กำหนดเอง (first นับเป็นวันแรก รวม days วัน) — คืน null ถ้าอยู่นอกช่วงหรือเป็นใบที่ยกเลิก */
export function spanBar(l: BarLoan, today: string, first: string, days: number): BoardBar | null {
  if (l.status === "cancelled") return null;
  const last = addDays(first, days - 1);
  const rawEnd = occupiedEnd(l, today);
  const start = l.start < first ? first : l.start;
  const end = rawEnd > last ? last : rawEnd;
  if (end < first || start > last || end < start) return null;
  return { kind: barKind(l, today), leftPct: (dayDiff(start, first) / days) * 100, widthPct: ((dayDiff(end, start) + 1) / days) * 100 };
}

/** แท่งของใบยืมหนึ่งใบในตารางจอง 14 วันของหน้า /loans */
export function boardBar(l: BarLoan, today: string): BoardBar | null {
  return spanBar(l, today, addDays(today, -BOARD_LEAD_DAYS), BOARD_DAYS);
}

/** วันของเดือน (month0 = 0–11) สำหรับหัวตารางปฏิทิน */
export function monthDays(year: number, month0: number, today: string): BoardDay[] {
  const n = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  return Array.from({ length: n }, (_, k) => {
    const iso = `${year}-${String(month0 + 1).padStart(2, "0")}-${String(k + 1).padStart(2, "0")}`;
    const dow = new Date(toUtc(iso)).getUTCDay();
    return { iso, dow: TH_DOW[dow], day: k + 1, isToday: iso === today, isSunday: dow === 0 };
  });
}

/** วันต่อเนื่อง n วันเริ่มที่ first — หัวตารางของมุมมองรายสัปดาห์ */
export function rangeDays(first: string, n: number, today: string): BoardDay[] {
  return Array.from({ length: n }, (_, k) => {
    const iso = addDays(first, k);
    const dow = new Date(toUtc(iso)).getUTCDay();
    return { iso, dow: TH_DOW[dow], day: Number(iso.slice(8)), isToday: iso === today, isSunday: dow === 0 };
  });
}

/** วันจันทร์ของสัปดาห์ที่มีวันนั้น (สัปดาห์เริ่มวันจันทร์ เหมือนช่วง "สัปดาห์นี้" ของรายงาน) */
export function mondayOf(iso: string): string {
  const dow = new Date(toUtc(iso)).getUTCDay();
  return addDays(iso, -((dow + 6) % 7));
}

/** ใบนั้นกินวันนี้ไหม (ใช้กับช่องวันของตารางเดือน) */
export function coversDay(l: BarLoan, iso: string, today: string): boolean {
  return l.status !== "cancelled" && l.start <= iso && occupiedEnd(l, today) >= iso;
}

/** จำนวนวันที่เครื่องถูกจอง/ถูกใช้ในช่วง (นับวันซ้ำครั้งเดียว) */
export function busyDays(loans: readonly BarLoan[], first: string, days: number, today: string): number {
  let n = 0;
  for (let k = 0; k < days; k++) { const iso = addDays(first, k); if (loans.some((l) => coversDay(l, iso, today))) n += 1; }
  return n;
}

/** คืนช้ากว่ากำหนดกี่วัน — 0 = ตรงเวลา · null = ไม่รู้ (ยังไม่คืน หรือไม่ได้บันทึกวันรับคืน) */
export function lateDays(l: { status: AnyLoanStatus; end: string; returnedAt?: string | null }): number | null {
  if (l.status !== "returned" || !l.returnedAt) return null;
  return Math.max(0, dayDiff(l.returnedAt, l.end));
}

/** เหตุการณ์รายวันของใบที่ยังเปิด: วันนัดรับ (ใบที่ยังไม่รับเครื่อง) และวันครบกำหนดคืน */
export type AgendaEvent<T> = { date: string; type: "pickup" | "due"; loan: T };
export function agendaEvents<T extends LoanSpan>(loans: readonly T[]): AgendaEvent<T>[] {
  const out: AgendaEvent<T>[] = [];
  for (const l of loans) {
    if (l.status !== "picked_up") out.push({ date: l.start, type: "pickup", loan: l });
    out.push({ date: l.end, type: "due", loan: l });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.type === y.type ? 0 : x.type === "pickup" ? -1 : 1));
}

export const TH_MONTHS_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

/** ร้อยละของช่วงยืมที่ผ่านไปแล้ว (นับวันนี้ด้วย) — ใช้กับแถบช่วงยืมในแถว */
export function elapsedPct(l: { start: string; end: string }, today: string): number {
  const total = loanDays(l);
  const done = dayDiff(today, l.start) + 1;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/* ── หน้าใบยืม: ของที่ไปกับเครื่อง เทียบส่งมอบกับรับคืน ── */

/** รายการของที่บันทึกตอนส่งมอบ/รับคืน (คอลัมน์ Json ของ AssetLoan) — included ไม่มี = นับว่ามี */
export type AccessoryEntry = { name: string; included?: boolean; reason?: string };
/**
 * ผลฝั่งรับคืนของของหนึ่งชิ้น
 * - back: อยู่ในรายการรับคืนและติ๊กว่าได้คืน
 * - missing: อยู่ในรายการรับคืนแต่ติ๊กว่าไม่ได้คืน (มีเหตุผลกำกับ)
 * - unlisted: ส่งไปด้วยแต่ไม่อยู่ในรายการรับคืนเลย (ไม่มีบันทึกว่าได้คืนหรือไม่)
 * - extra: ไม่ได้ส่งไปด้วย แต่โผล่ในรายการรับคืน
 * - pending: ยังไม่ได้รับคืน
 */
export type AccessoryReturn = "back" | "missing" | "unlisted" | "extra" | "pending";
export type AccessoryRow = { name: string; sent: boolean; returned: AccessoryReturn; reason: string | null };

export function parseAccessories(json: unknown): AccessoryEntry[] {
  if (!Array.isArray(json)) return [];
  return json.filter((a): a is AccessoryEntry => !!a && typeof a === "object" && typeof (a as { name?: unknown }).name === "string");
}

/** แถวของตารางเทียบ — returned เป็น null เมื่อยังไม่ถึงขั้นรับคืน */
export function accessoryRows(handover: readonly AccessoryEntry[], returned: readonly AccessoryEntry[] | null): AccessoryRow[] {
  const sent = handover.filter((a) => a.included !== false);
  const rows: AccessoryRow[] = sent.map((a) => {
    if (!returned) return { name: a.name, sent: true, returned: "pending", reason: null };
    const hit = returned.find((r) => r.name === a.name);
    if (!hit) return { name: a.name, sent: true, returned: "unlisted", reason: null };
    return hit.included === false
      ? { name: a.name, sent: true, returned: "missing", reason: hit.reason?.trim() || null }
      : { name: a.name, sent: true, returned: "back", reason: null };
  });
  for (const r of returned ?? []) {
    if (sent.some((a) => a.name === r.name) || r.included === false) continue;
    rows.push({ name: r.name, sent: false, returned: "extra", reason: null });
  }
  return rows;
}

/** จำนวนของที่ส่งไปด้วย / ได้คืน / กลับมาไม่ครบ (missing + unlisted) */
export function accessorySummary(rows: readonly AccessoryRow[]): { sent: number; back: number; notBack: string[] } {
  const sentRows = rows.filter((r) => r.sent);
  return {
    sent: sentRows.length,
    back: sentRows.filter((r) => r.returned === "back").length,
    notBack: sentRows.filter((r) => r.returned === "missing" || r.returned === "unlisted").map((r) => r.name),
  };
}
