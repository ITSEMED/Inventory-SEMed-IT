/** เพดานของคอลัมน์เงินทุกตัวในโมดูลงบ — Decimal(12,2) ใน schema (สูงสุด 10 หลักก่อนจุด + 2 หลังจุด)
 *  เกินนี้ Postgres จะโยน "numeric field overflow" ดิบใส่ผู้ใช้ — เช็คก่อนคืนข้อความไทยที่อ่านออก
 *  (wayfinder ticket #12) · ย้ายมาจาก actions/budget.ts ให้ actions/budget-replacement.ts ใช้ร่วม
 *  (ไฟล์ "use server" export ฟังก์ชันช่วยไม่ได้ — ทุก export กลายเป็น endpoint) */
export const MAX_MONEY_AMOUNT = 9_999_999_999.99;

export function validateMoneyAmount(label: string, value: number): string | null {
  if (!Number.isFinite(value)) return `${label}ต้องเป็นตัวเลข`;
  if (value < 0) return `${label}ต้องไม่ติดลบ`;
  if (value > MAX_MONEY_AMOUNT) return `${label}เกินเพดานที่ระบบรองรับ (สูงสุด ${MAX_MONEY_AMOUNT.toLocaleString("th-TH")} บาท)`;
  return null;
}
