import type { ExpenseStatus } from "@prisma/client";

/**
 * สูตรเงิน + นิยาม "จองแล้ว" ของโมดูลงบประมาณ IT — แหล่งเดียว ห้ามคัดลอกสูตรไปคำนวณเองที่อื่นอีก
 * (ก่อนหน้านี้มี 2 นิยาม "committed" ต่างกันคนละไฟล์ — dashboard รวมยอดจ่ายแล้วเข้าไปด้วย ส่วนหน้า
 * โครงการนับเฉพาะยังไม่จ่าย ตัวเลขกระทบยอดข้ามหน้าไม่ได้ — แก้ผ่าน wayfinder ticket #14)
 *
 * นิยามที่เลือก (ยืนยันกับผู้ใช้ + docs/research/budget-accounting-principles.md): ตามหลัก
 * encumbrance accounting สากล — **"จองแล้ว" = เฉพาะยอดที่ยังไม่จ่าย (ผูกพันไว้ผ่าน PO/สัญญา)**
 * ไม่รวมยอดที่จ่ายแล้ว ต้องรวม `committed + paid` เองทุกครั้งที่ต้องการ "ยอดใช้จ่ายรวมทั้งหมด"
 * (เทียบกับเพดานงบ) — ดู `totalObligated()`
 */

export type ExpenseAmountLike = { baseAmount: unknown; vatAmount: unknown; whtAmount: unknown };
export type ExpenseStatusLike = { status: ExpenseStatus };

/** ยอดสุทธิของค่าใช้จ่าย 1 รายการ = ฐาน + VAT − หัก ณ ที่จ่าย */
export function expenseNet(e: ExpenseAmountLike): number {
  return Number(e.baseAmount) + Number(e.vatAmount) - Number(e.whtAmount);
}

/** "จองแล้ว" = เฉพาะยอดที่ยังไม่จ่าย (encumbrance เท่านั้น ไม่รวม paid) */
export function isCommittedExpense(e: ExpenseStatusLike): boolean {
  return e.status === "committed";
}

export function isPaidExpense(e: ExpenseStatusLike): boolean {
  return e.status === "paid";
}

/** ยอดใช้จ่ายรวมทั้งหมด (จองแล้ว + จ่ายจริง) — ใช้เทียบกับเพดานงบ/คำนวณ "คงเหลือ"/"% ใช้"
 *  ห้ามใช้แค่ committed อย่างเดียวสำหรับกรณีนี้ (ค่านั้นไม่รวม paid แล้วตั้งแต่ ticket #14) */
export function totalObligated(sums: { committed: number; paid: number }): number {
  return sums.committed + sums.paid;
}
