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
