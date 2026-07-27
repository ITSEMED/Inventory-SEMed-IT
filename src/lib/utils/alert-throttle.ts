// Pure logic for throttling slow-moving alert digests — no Prisma/IO here so it stays unit-testable
// (mirrors the shape of maintenance-cost.ts / vendor-scorecard.ts).

/** ฟิลด์เดียวที่ throttle ต้องใช้ — คัดจาก AlertItem ของ src/lib/alerts.ts เอง เพื่อไม่ต้อง import "server-only" */
export type ThrottleItem = { days?: number | null };

/**
 * กรองหมวด "นับถอยหลังไกลๆ" (ประกัน/สัญญา/ใบอนุญาตที่ยังเหลือเวลาเป็นเดือน) ให้ส่งเฉพาะสัปดาห์สุดท้าย
 * (≤7 วัน ส่งทุกวัน) หรือเช็คพอยต์ทุก 7 วัน (90, 83, 76, … วัน) แทนที่จะส่งซ้ำรายการเดิมทุกวันนาน 90 วัน
 * จนกลายเป็น noise — รายการที่ไม่มี days (null) ถือว่าไม่ทราบกำหนด ส่งไปเสมอกันตกหล่น
 */
export function throttleSlowAlert<T extends ThrottleItem>(items: T[]): T[] {
  return items.filter((i) => i.days == null || i.days <= 7 || i.days % 7 === 0);
}
