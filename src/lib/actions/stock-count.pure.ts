export type CountLineLike = {
  id: number;
  stockItemId: number;
  countedQty: number;
  countedAt: Date;
  countedByEmail: string | null;
  confirmed: boolean;
};

/** เลือก "แถวนับล่าสุด" ต่อ stockItemId จากลิสต์ทั้งหมดของรอบ (append-only — นับซ้ำได้)
 *  รับลิสต์ที่เรียงจากเก่า→ใหม่ (countedAt asc) แล้วเก็บตัวสุดท้ายที่เจอต่อ stockItemId */
export function latestLineByItem<T extends CountLineLike>(linesAscending: T[]): Map<number, T> {
  const map = new Map<number, T>();
  for (const l of linesAscending) map.set(l.stockItemId, l);
  return map;
}

export type CountItemStatus = "not_counted" | "pending_confirm" | "confirmed";

export function countItemStatus(latest: CountLineLike | null): CountItemStatus {
  if (!latest) return "not_counted";
  return latest.confirmed ? "confirmed" : "pending_confirm";
}

/** จำนวนที่นับต้องเป็นจำนวนเต็มไม่ติดลบ */
export function validateCountedQty(qty: number): string | null {
  if (!Number.isInteger(qty) || qty < 0) return "จำนวนต้องเป็นเลขจำนวนเต็มไม่ติดลบ";
  return null;
}

/** ของที่สแกน/เลือกมาต้องอยู่หมวดเดียวกับที่กำลังเปิดรอบนับอยู่ (null = ไม่มีหมวด = ไม่ตรงเสมอ) */
export function categoryMismatch(itemCategoryId: number | null, sessionCategoryId: number): boolean {
  return itemCategoryId !== sessionCategoryId;
}
