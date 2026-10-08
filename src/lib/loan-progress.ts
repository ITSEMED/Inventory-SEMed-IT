import type { LoanStatus } from "@prisma/client";

/**
 * ความคืบหน้าของช่วงเวลายืม — pure ไม่มี React/Prisma เพื่อเขียนเทสได้
 *
 * ⚠️ `startDate` / `endDate` เป็น `@db.Date` (ไม่มีเวลา) ทุกอย่างจึงนับเป็น **วันเต็มจากเที่ยงคืน**
 * ห้ามเทียบด้วย `Date.now()` ตรง ๆ ไม่งั้นใบที่ครบกำหนด "วันนี้" จะกลายเป็นเกินกำหนดทันที
 * (บั๊กแบบเดียวกับ overdueRepair ใน src/lib/alerts.ts ที่ต้องเทียบกับ todayStart)
 */

export type LoanTone =
  | "pending"        // ยังไม่ส่งมอบ — ยังไม่เริ่มจับเวลา
  | "ok"             // อยู่ในกำหนด
  | "due-soon"       // เหลือ ≤1 วัน
  | "overdue"        // เลยกำหนดแล้ว
  | "returned"       // คืนแล้วตรงเวลา
  | "returned-late"  // คืนแล้วแต่ช้ากว่ากำหนด
  | "cancelled";

export type LoanProgress = {
  tone: LoanTone;
  /** จำนวนวันของช่วงที่ขอยืม (ครบกำหนด − วันเริ่ม) */
  totalDays: number;
  /** ใช้ไปแล้วกี่วัน (ไม่ติดลบ) */
  elapsedDays: number;
  /** เหลืออีกกี่วันก่อนครบกำหนด — 0 = ครบวันนี้ · ติดลบไม่ได้ (ดู daysOverdue แทน) */
  daysLeft: number;
  daysOverdue: number;
  /** คืนช้ากว่ากำหนดกี่วัน (เฉพาะใบที่คืนแล้ว) */
  lateDays: number;
  /** ความยาวแถบส่วน "ในกำหนด" เป็น % */
  pct: number;
  /** ความยาวแถบส่วน "เกินกำหนด" เป็น % (0 ถ้ายังไม่เกิน) */
  overflowPct: number;
  /** ใบที่ยังไม่เริ่ม/ยกเลิก ไม่ควรโชว์แถบเวลา — ไม่มีอะไรให้วัด */
  showBar: boolean;
};

/** จำนวนวันเต็มระหว่างเที่ยงคืนของสองวัน (a − b) */
function dayDiff(a: Date, b: Date): number {
  const m = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((m(a) - m(b)) / 86400000);
}

export function loanProgress(input: {
  startDate: Date;
  endDate: Date;
  status: LoanStatus;
  returnedAt: Date | null;
  now: Date;
  /**
   * นับจำนวนวันแบบรวมทั้งวันแรกและวันสุดท้าย (ยืม 1–2 ส.ค. = 2 วัน · วันที่รับเครื่อง = ใช้ไป 1 วัน)
   * ใบยืมใช้แบบนี้ทุกหน้า (ผู้ใช้ตัดสิน 2569-10-08) ให้ตรงกับ loanDays() ใน lib/loans/loan-view.pure.ts
   * ค่าเริ่มต้น false = นับส่วนต่างของวัน ซึ่งผู้เรียกอื่น (คำขอเบิก: วันที่ขอ → วันที่ต้องการของ) ยังใช้อยู่
   */
  inclusive?: boolean;
}): LoanProgress {
  const { startDate, endDate, status, returnedAt, now } = input;
  const inc = input.inclusive ? 1 : 0;

  const totalDays = Math.max(0, dayDiff(endDate, startDate)) + inc;
  const empty = { totalDays, elapsedDays: 0, daysLeft: Math.max(0, dayDiff(endDate, now)), daysOverdue: 0, lateDays: 0, pct: 0, overflowPct: 0, showBar: false };

  if (status === "cancelled") return { tone: "cancelled", ...empty };

  if (status === "returned") {
    const lateDays = returnedAt ? Math.max(0, dayDiff(returnedAt, endDate)) : 0;
    const used = returnedAt ? Math.max(0, dayDiff(returnedAt, startDate) + inc) : totalDays;
    // แถบของใบที่คืนแล้วสะท้อน "ใช้จริงกี่วัน" ไม่ใช่เวลาปัจจุบัน — เรื่องมันจบไปแล้ว
    const { pct, overflowPct } = splitBar(used, totalDays);
    return {
      tone: lateDays > 0 ? "returned-late" : "returned",
      totalDays, elapsedDays: used, daysLeft: 0, daysOverdue: 0, lateDays, pct, overflowPct, showBar: true,
    };
  }

  // requested / approved — ของยังไม่ออกจากมือ IT จึงยังไม่มีอะไรให้จับเวลา
  if (status !== "picked_up") return { tone: "pending", ...empty };

  const elapsedDays = Math.max(0, dayDiff(now, startDate) + inc);
  const remaining = dayDiff(endDate, now);
  const daysOverdue = remaining < 0 ? -remaining : 0;
  const { pct, overflowPct } = splitBar(elapsedDays, totalDays);

  return {
    tone: daysOverdue > 0 ? "overdue" : remaining <= 1 ? "due-soon" : "ok",
    totalDays,
    elapsedDays,
    daysLeft: Math.max(0, remaining),
    daysOverdue,
    lateDays: 0,
    pct,
    overflowPct,
    showBar: true,
  };
}

/**
 * แบ่งแถบเป็นส่วน "ในกำหนด" กับ "เกินกำหนด"
 * เมื่อเกินแล้ว แถบทั้งเส้น = เวลาที่ใช้จริง ส่วนในกำหนดจึงหดลงตามสัดส่วน (5 ใน 8 วัน = 62.5%)
 *
 * export ไว้ให้โมดูลโครงการ (budget-project-progress.ts) ใช้ซ้ำ — โจทย์เดียวกันเป๊ะ แค่หน่วยเป็น
 * "สัปดาห์ที่ทำจริง เทียบ สัปดาห์ตามแผน" แทนวัน
 */
export function splitBar(elapsed: number, total: number): { pct: number; overflowPct: number } {
  if (total <= 0) return { pct: elapsed > 0 ? 100 : 0, overflowPct: 0 };
  if (elapsed <= total) return { pct: (elapsed / total) * 100, overflowPct: 0 };
  const pct = (total / elapsed) * 100;
  return { pct, overflowPct: 100 - pct };
}
