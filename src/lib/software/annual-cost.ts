/**
 * ค่าใช้จ่ายต่อปีโดยประมาณของลิขสิทธิ์หนึ่งรายการ
 *
 * เดิมสูตรนี้อยู่ในฟอร์มกรอกข้อมูลเท่านั้น (software-form-dialog) — เห็นตอนพิมพ์แล้วหายไป
 * ไม่มีที่ไหนในระบบเอามาแสดงอีกเลย ทั้งที่เป็นตัวเลขที่ใช้ตัดสินใจต่อสัญญา
 *
 * ฐาน = ราคา/seat × จำนวน seat ถ้ากรอกไว้ครบ ไม่งั้นใช้ยอดรวมที่กรอกมา (= ราคาเหมาทั้งแพ็ก)
 * รอบบิล: monthly ×12 · annual ×1 · perpetual = จ่ายครั้งเดียว (ไม่ใช่ค่าใช้จ่ายรายปี → null)
 * ยอดที่คืนเป็น "ก่อน VAT" เสมอ — ราคาที่กรอกแบบรวม VAT (includesVat) ถูกหารออกก่อน · ยอดรวม VAT ใช้ withVat()
 * ไม่บันทึกลง DB — คำนวณสดเสมอ
 */
export type CostInput = {
  pricePerSeat: number | null | undefined;
  totalSeats: number | null | undefined;
  purchasePrice: number | null | undefined;
  billingCycle: string | null | undefined;
  /** ราคาที่กรอกรวม VAT แล้ว */
  includesVat?: boolean | null;
};

/**
 * อัตรา VAT ของไทย — ค่าเดียวของทั้งระบบ (เปรียบเทียบราคาใช้เป็นค่าตั้งต้นของใบใหม่)
 * ตั้งใจไม่ทำเป็นค่าตั้งที่หน้าเว็บ: ราคาลิขสิทธิ์ที่บันทึกแบบ "รวม VAT" ถูกหารด้วยอัตรานี้สดทุกครั้ง
 * ถ้าเปลี่ยนอัตรากลาง รายการที่ซื้อไปแล้วจะคิดผิด — ถ้ากฎหมายเปลี่ยนจริง ต้องเก็บอัตราต่อรายการก่อน
 */
export const VAT_PERCENT = 7;
export const VAT_RATE = VAT_PERCENT / 100;
/** ยอดก่อน VAT ของราคาที่กรอก */
export const exVat = (amount: number, includesVat: boolean | null | undefined) => (includesVat ? amount / (1 + VAT_RATE) : amount);
/** ยอดรวม VAT ของยอดก่อน VAT */
export const withVat = (amount: number) => amount * (1 + VAT_RATE);

/** ยอดต่อหนึ่งรอบบิล ก่อน VAT — ราคา/seat × จำนวน seat ถ้าครบ ไม่งั้นใช้ยอดรวมที่กรอกมา (0 = ไม่รู้) */
export function costBase(input: CostInput): number {
  const per = Number(input.pricePerSeat) || 0;
  const seats = Number(input.totalSeats) || 0;
  return exVat(per && seats ? per * seats : Number(input.purchasePrice) || 0, input.includesVat);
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
