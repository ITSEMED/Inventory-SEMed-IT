// Pure date-range overlap detection for asset loans — no Prisma/IO (unit-testable).

export type LoanRange = { startDate: Date; endDate: Date };

/** สองช่วงวันซ้อนทับกันไหม (รวมขอบเขต — ต่อท้ายวันเดียวกันพอดีถือว่าซ้อนทับ เพราะยืมเป็นทั้งวัน) */
export function rangesOverlap(a: LoanRange, b: LoanRange): boolean {
  return a.startDate.getTime() <= b.endDate.getTime() && b.startDate.getTime() <= a.endDate.getTime();
}

/** เครื่องนี้ถูกจองซ้อนทับกับช่วงที่ขอยืมไหม (เทียบกับการจองที่ยัง active อยู่เท่านั้น — caller กรอง status ก่อนส่งเข้ามา) */
export function hasLoanConflict(requested: LoanRange, existing: LoanRange[]): boolean {
  return existing.some((e) => rangesOverlap(requested, e));
}

export type HoldLoan = LoanRange & { status: "requested" | "approved" | "picked_up"; purpose?: string };

/**
 * ใบที่ทำให้เครื่อง "ไม่ว่างตอนนี้" (ใช้กับป้ายในตัวเลือกเครื่อง) — today = เที่ยงคืน UTC ของวันนี้ตามเวลาไทย (thTodayDate())
 * - มีคนถือเครื่องอยู่ (picked_up) → ไม่ว่างเสมอ แม้เลยกำหนดคืนแล้ว (until = กำหนดคืน หรือวันนี้ถ้าเลยมาแล้ว)
 * - ใบที่ขอ/อนุมัติแล้วซึ่งช่วงวันครอบวันนี้ → ไม่ว่าง
 * - การจองที่ยังไม่ถึงวันเริ่ม **ไม่นับ** — เครื่องยังว่างวันนี้ (เดิมขึ้น "ติดจองถึง …" ทั้งที่ยังไม่ถึงวัน)
 *   ช่วงที่ชนกันจริงยังถูกกันตอนบันทึกด้วย assetHasLoanConflict
 */
export function currentHold<T extends HoldLoan>(loans: readonly T[], today: Date): { loan: T; until: Date } | null {
  const t = today.getTime();
  const out = loans.find((l) => l.status === "picked_up");
  if (out) return { loan: out, until: out.endDate.getTime() >= t ? out.endDate : today };
  const now = loans.find((l) => l.startDate.getTime() <= t && l.endDate.getTime() >= t);
  return now ? { loan: now, until: now.endDate } : null;
}
