/**
 * ค่าใช้จ่ายต่อปีโดยประมาณของลิขสิทธิ์หนึ่งรายการ
 *
 * เดิมสูตรนี้อยู่ในฟอร์มกรอกข้อมูลเท่านั้น (software-form-dialog) — เห็นตอนพิมพ์แล้วหายไป
 * ไม่มีที่ไหนในระบบเอามาแสดงอีกเลย ทั้งที่เป็นตัวเลขที่ใช้ตัดสินใจต่อสัญญา
 *
 * ฐาน = ราคา/seat × จำนวน seat ถ้ากรอกไว้ครบ ไม่งั้นใช้ยอดรวมที่กรอกมา
 * รอบบิล: monthly ×12 · annual ×1 · perpetual = จ่ายครั้งเดียว (ไม่ใช่ค่าใช้จ่ายรายปี → null)
 * ไม่บันทึกลง DB — คำนวณสดเสมอ
 */
export type CostInput = {
  pricePerSeat: number | null | undefined;
  totalSeats: number | null | undefined;
  purchasePrice: number | null | undefined;
  billingCycle: string | null | undefined;
};

/** ยอดต่อหนึ่งรอบบิล — ราคา/seat × จำนวน seat ถ้าครบ ไม่งั้นใช้ยอดรวมที่กรอกมา (0 = ไม่รู้) */
export function costBase(input: CostInput): number {
  const per = Number(input.pricePerSeat) || 0;
  const seats = Number(input.totalSeats) || 0;
  return per && seats ? per * seats : Number(input.purchasePrice) || 0;
}

export function annualCost(input: CostInput): number | null {
  const base = costBase(input);
  if (!base || !input.billingCycle) return null;
  if (input.billingCycle === "monthly") return base * 12;
  if (input.billingCycle === "annual") return base;
  return null; // perpetual = ซื้อขาด ไม่มีค่าใช้จ่ายรายปี
}

export const BILLING_CYCLE_TH: Record<string, string> = {
  perpetual: "ซื้อขาด (ถาวร)",
  annual: "รายปี",
  monthly: "รายเดือน",
};
