/**
 * แผนคืนอุปกรณ์ของพนักงานที่ลาออก/ถูกลบ — ตรรกะบริสุทธิ์ (แยกจาก unassign.ts ที่ import "server-only"
 * ซึ่งเทสต์เรียกตรงไม่ได้)
 *
 * เดิมตั้งทุกชิ้นเป็น spare รวดเดียว รวมถึงเครื่องที่อยู่ระหว่างซ่อม (ใบซ่อมยังเปิด) — ตอนรับคืนจากซ่อม
 * closeRepair ดู asset.status === "repair" เป็นสัญญาณว่าเครื่องถูกส่งไปจริง จึงข้าม repair_in และ
 * เครื่องหายจากบอร์ด "ค้างที่ร้าน" · และ movement เขียน "คลัง IT" แต่ Asset.location ไม่ถูกแก้ตาม
 * (บั๊กเดียวกับที่ returnAsset เคยแก้ไปแล้ว)
 *
 * กติกา: ชิ้นที่ใช้งาน/สำรองอยู่ (active/spare) → กลับเข้าคลัง (spare + location = คลัง)
 * ชิ้นที่สถานะอื่น (ซ่อม/ปลดระวาง/สูญหาย/โอนออก) → ปลดผู้ถือครองอย่างเดียว คงสถานะและที่อยู่เดิม
 */
export const UNASSIGN_STOCK_LOCATION = "คลัง IT";

export function planUnassign(status: string): { toStock: boolean } {
  return { toStock: status === "active" || status === "spare" };
}
