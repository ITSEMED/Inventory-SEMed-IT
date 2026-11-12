/** ป้ายรอบบิลของสัญญา — ไฟล์ธรรมดา (ไม่ใช่ "use client") เพราะใช้ทั้งหน้ารายการ (client) และหน้าของสัญญา (server) */
export const CONTRACT_BILLING_LABEL: Record<string, string> = { monthly: "รายเดือน", yearly: "รายปี", biennial: "ทุก 2 ปี", "one-time": "จ่ายครั้งเดียว" };

/** ค่าที่ไม่อยู่ในรายการ (ข้อมูลเก่าที่พิมพ์เอง) แสดงตามจริงพร้อมกำกับว่าเป็นค่าเดิม */
export function billingLabel(cycle: string | null): string | null {
  return cycle ? (CONTRACT_BILLING_LABEL[cycle] ?? `${cycle} (ค่าเดิม)`) : null;
}
