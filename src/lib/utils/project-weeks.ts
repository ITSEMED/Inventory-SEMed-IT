/**
 * ปฏิทินสัปดาห์ของโมดูลโครงการ — 48 ช่อง (W1–W4 × 12 เดือน) ต่อหนึ่ง "ปีปฏิทิน"
 *
 * ── ทำไม 4 สัปดาห์ต่อเดือนตายตัว (ไม่ใช่ ISO week) ──
 * ปีจริงมี 52–53 สัปดาห์ ISO ซึ่งหารลงเดือนไม่ลงตัวและขอบสัปดาห์คร่อมเดือน — ตารางที่ได้จะมี
 * คอลัมน์ไม่เท่ากันในแต่ละเดือนและอ่านยากมาก แบบฟอร์มติดตามงานที่คนใช้จริง (รวมถึงต้นแบบที่ยกมา)
 * จึงตรึงไว้ที่ 4 ช่องต่อเดือนเสมอ โดยแบ่งตาม "วันที่ในเดือน" ไม่ใช่ตามวันจันทร์:
 *   W1 = วันที่ 1–7 · W2 = 8–14 · W3 = 15–21 · W4 = 22–สิ้นเดือน
 * ผลคือ W4 ยาวกว่าเพื่อนได้ถึง 10 วัน (ก.พ. สั้นสุด 7 วัน, เดือน 31 วันได้ 10 วัน) — ยอมรับได้
 * เพราะหน่วยนี้ใช้ "ชี้ช่วงเวลาคร่าว ๆ" ไม่ได้ใช้คำนวณค่าแรงรายวัน
 *
 * ── ทำไมรับ ISO string ไม่ใช่ Date ──
 * วันที่ของแผนมาจากคอลัมน์ `@db.Date` ซึ่ง Prisma คืนเป็น Date ที่เที่ยงคืน **UTC** ถ้าเผลอเรียก
 * `.getMonth()` บนเบราว์เซอร์โซนอื่น เดือนจะเพี้ยนได้ — ฟังก์ชันกลุ่ม "วันที่ของแผน" จึงรับสตริง
 * `YYYY-MM-DD` แล้วแยกตัวเลขตรง ๆ ไม่สร้าง Date เลย (ไม่มีทางเพี้ยนตามโซนเวลา)
 * ส่วน `currentSlot()` ที่ถามว่า "ตอนนี้สัปดาห์ไหน" รับ Date และอ่านแบบเวลาท้องถิ่น เพราะ "วันนี้"
 * ต้องเป็นวันนี้ของคนที่กำลังดูจอ
 */

import { todayISOInThailand } from "@/lib/utils";

export const MONTHS_TH = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;

export const WEEKS_PER_MONTH = 4;
export const SLOTS_PER_YEAR = 12 * WEEKS_PER_MONTH; // 48

/** พ.ศ. → ค.ศ. — ตารางนี้ยึดปีปฏิทิน ม.ค.–ธ.ค. ตามที่ตกลงไว้ (ไม่ใช่ปีงบที่ขึ้น 1 ต.ค.) */
export function beToCe(yearBE: number): number {
  return yearBE - 543;
}

/**
 * ปีปัจจุบัน (พ.ศ.) ตามปีปฏิทิน — สำหรับโมดูลงบประมาณ IT เท่านั้น (wayfinder ticket #15)
 *
 * ⚠️ ห้ามสับสนกับ `currentFiscalYearBE()` ใน `src/lib/utils.ts` — ตัวนั้นคือปีงบราชการไทยจริง
 * (ขึ้นปีใหม่ 1 ต.ค.) ซึ่งถูกใช้จริงตามเจตนาในโมดูลอื่น (lifecycle/PM/employee-turnover/alerts)
 * แต่โมดูลงบประมาณ (BudgetLine.m01-m12, BudgetProjectWeek.slot) ยึดปีปฏิทิน ม.ค.–ธ.ค. มาตลอด
 * (ยืนยันแล้วว่าไม่ใช่ข้อบังคับกฎหมาย — ปีงบ ต.ค.–ก.ย. บังคับเฉพาะหน่วยงานรัฐเท่านั้น ตาม
 * พ.ร.บ.วิธีการงบประมาณ 2561 มาตรา 4 — ดู docs/research/budget-accounting-principles.md)
 *
 * ก่อนหน้านี้หน้า /budget/** เผลอใช้ `currentFiscalYearBE()` เป็นค่าเริ่มต้นเมื่อไม่ใส่ ?y= ทำให้
 * ตั้งแต่ 1 ต.ค. ถึง 31 ธ.ค. ทุกปี เปิดหน้าเจอปีที่ตารางสัปดาห์ยังไม่เริ่มเลยสักช่อง (บั๊กพลิกล่วงหน้า
 * 3 เดือน) — ฟังก์ชันนี้แก้บั๊กนั้นโดยคืนปีปฏิทินตรง ๆ ไม่มีจุดพลิกกลางปี
 */
export function currentBudgetYearBE(now: Date = new Date()): number {
  // ปีตามเวลาไทย ไม่ใช่ของเครื่อง (Vercel เป็น UTC — 1 ม.ค. 00:00–06:59 น. เคยได้ปีที่แล้ว)
  return Number(todayISOInThailand(now).slice(0, 4)) + 543;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

type Ymd = { year: number; month: number; day: number };

/** แยก `YYYY-MM-DD` เป็นตัวเลขโดยไม่สร้าง Date — คืน null ถ้ารูปแบบใช้ไม่ได้ */
function parseYmd(iso: string | null | undefined): Ymd | null {
  if (!iso) return null;
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month: month - 1, day };
}

/** สัปดาห์ที่เท่าไหร่ของเดือน (0–3) — วันที่ 29–31 ตกอยู่ W4 เสมอ */
export function weekOfMonth(day: number): number {
  return Math.min(WEEKS_PER_MONTH - 1, Math.floor((day - 1) / 7));
}

export function slotOf(monthIndex: number, week: number): number {
  return monthIndex * WEEKS_PER_MONTH + week;
}

export function monthOfSlot(slot: number): number {
  return Math.floor(slot / WEEKS_PER_MONTH);
}

export function weekOfSlot(slot: number): number {
  return slot % WEEKS_PER_MONTH;
}

/** "ส.ค. W3" — ใช้ใน tooltip/aria-label ของช่องตาราง */
export function slotLabel(slot: number): string {
  return `${MONTHS_TH[monthOfSlot(slot)]} W${weekOfSlot(slot) + 1}`;
}

/**
 * ช่องสัปดาห์ของวันที่หนึ่ง ๆ ภายในปีที่กำหนด — null ถ้าวันนั้นไม่ได้อยู่ในปีนี้
 * (ปีเป็น ค.ศ. — ถ้ามีแต่ พ.ศ. ให้ผ่าน `beToCe()` ก่อน)
 */
export function slotOfIsoDate(iso: string | null | undefined, yearCe: number): number | null {
  const d = parseYmd(iso);
  if (!d || d.year !== yearCe) return null;
  return slotOf(d.month, weekOfMonth(d.day));
}

export type PlanRange = {
  /** ช่องที่แผนกินพื้นที่ เรียงจากน้อยไปมาก — ว่างได้ถ้ากิจกรรมไม่คาบเกี่ยวปีนี้เลย */
  slots: number[];
  startSlot: number | null;
  endSlot: number | null;
  /** แผนเริ่มก่อนปีนี้ — ใช้วาดลูกศร ← ที่ขอบซ้ายของแถบ */
  overflowBefore: boolean;
  /** แผนจบหลังปีนี้ — ใช้วาดลูกศร → ที่ขอบขวา */
  overflowAfter: boolean;
};

const EMPTY_RANGE: PlanRange = { slots: [], startSlot: null, endSlot: null, overflowBefore: false, overflowAfter: false };

function compareYmd(a: Ymd, b: Ymd): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

/**
 * ช่องสัปดาห์ทั้งหมดที่ "แผน" ของกิจกรรมกินพื้นที่ในปีที่แสดง
 *
 * แถบ Plan ไม่เคยถูกเก็บลงฐานข้อมูล — คำนวณสดจาก startDate/targetDate ทุกครั้ง เพื่อไม่ให้แผน
 * ที่เก็บไว้กับวันที่จริงหลุดจากกันเงียบ ๆ (แก้วันที่แล้วแถบต้องขยับตามเสมอ)
 *
 * กิจกรรมที่คาบเกี่ยวข้ามปีจะถูกตัดให้เหลือเฉพาะส่วนในปีนี้ พร้อมตั้งธง overflow เพื่อให้ UI
 * บอกผู้ใช้ได้ว่ามีส่วนที่มองไม่เห็นอยู่นอกจอ — ไม่ใช่หายไปเฉย ๆ
 */
export function planSlots(startIso: string | null | undefined, targetIso: string | null | undefined, yearCe: number): PlanRange {
  let a = parseYmd(startIso);
  let b = parseYmd(targetIso);
  if (!a || !b) return EMPTY_RANGE;
  // กรอกวันสลับช่องกันมาเกิดขึ้นจริง — สลับให้แทนที่จะคืนช่วงว่างแบบเงียบ ๆ (ของเดิมที่หน้า Gantt
  // ก็ทน reversed date ด้วย Math.min/Math.abs เหมือนกัน)
  if (compareYmd(a, b) > 0) [a, b] = [b, a];

  const yearStart: Ymd = { year: yearCe, month: 0, day: 1 };
  const yearEnd: Ymd = { year: yearCe, month: 11, day: 31 };

  const overflowBefore = compareYmd(a, yearStart) < 0;
  const overflowAfter = compareYmd(b, yearEnd) > 0;

  const effStart = overflowBefore ? yearStart : a;
  const effEnd = overflowAfter ? yearEnd : b;
  // ไม่คาบเกี่ยวปีนี้เลย (ทั้งช่วงอยู่ก่อนหรือหลังปี) — คืนว่าง ไม่ตั้งธงให้เข้าใจผิดว่ามีของอยู่นอกจอ
  if (effStart.year !== yearCe || effEnd.year !== yearCe || compareYmd(effStart, effEnd) > 0) return EMPTY_RANGE;

  const startSlot = slotOf(effStart.month, weekOfMonth(effStart.day));
  const endSlot = slotOf(effEnd.month, weekOfMonth(effEnd.day));
  const slots: number[] = [];
  for (let s = startSlot; s <= endSlot; s++) slots.push(s);

  return { slots, startSlot, endSlot, overflowBefore, overflowAfter };
}

/**
 * ช่องของ "สัปดาห์ปัจจุบัน" — null ถ้าตอนนี้ไม่ได้อยู่ในปีที่กำลังดู (เช่นเปิดดูแผนปีหน้า)
 * อ่านเวลาแบบท้องถิ่นโดยตั้งใจ: "วันนี้" ต้องเป็นวันนี้ของคนที่ดูจอ ไม่ใช่ของเซิร์ฟเวอร์ UTC
 */
export function currentSlot(now: Date, yearCe: number): number | null {
  if (now.getFullYear() !== yearCe) return null;
  return slotOf(now.getMonth(), weekOfMonth(now.getDate()));
}

/** ช่วงต่อเนื่อง [start,end] (รวมปลายทั้งสองข้าง) ของช่องที่ติดกัน — ใช้วาดเป็นแท่งเดียวแทนช่องย่อยทีละอัน */
export type WeekRun = { start: number; end: number };

/**
 * รวมช่องสัปดาห์ที่ไม่เรียงติดกัน (เช่นติ๊กผลจริงไว้ไม่ต่อเนื่อง) ให้เป็นช่วงต่อเนื่องน้อยที่สุดเท่าที่จะทำได้
 * รับ array ที่เรียงจากน้อยไปมากอยู่แล้ว — ใช้ร่วมกันทั้งฝั่งจอ (ProjectsGanttClient) และฝั่ง PDF
 * (budget-project-report-specs.ts) เพื่อให้แท่งไทม์ไลน์ทั้งสองที่วาดจากข้อมูลชุดเดียวกันเป๊ะ
 */
export function groupRuns(slots: number[]): WeekRun[] {
  const runs: WeekRun[] = [];
  for (const s of slots) {
    const last = runs[runs.length - 1];
    if (last && s === last.end + 1) last.end = s;
    else runs.push({ start: s, end: s });
  }
  return runs;
}

/**
 * ช่องสุดท้ายที่ถือว่า "ผ่านมาแล้ว" ของปีที่กำลังดู — ใช้คำนวณ %Plan ณ วันนี้
 *
 * แยกจาก `currentSlot()` เพราะปีที่ไม่ใช่ปีปัจจุบันต้องตอบคนละแบบ ไม่ใช่ null เหมือนกันหมด:
 *   ปีที่ผ่านไปแล้ว → ทั้งปีผ่านมาแล้ว (47) · ปีอนาคต → ยังไม่ผ่านเลย (-1)
 * ถ้าใช้ null ปนกัน แผนปีเก่าจะแสดง %Plan = 0 ทั้งที่หมดปีไปแล้ว ทำให้ทุกโครงการเก่าดู "ตามแผน"
 */
export function elapsedThroughSlot(now: Date, yearCe: number): number {
  const nowYear = now.getFullYear();
  if (yearCe < nowYear) return SLOTS_PER_YEAR - 1;
  if (yearCe > nowYear) return -1;
  return slotOf(now.getMonth(), weekOfMonth(now.getDate()));
}
