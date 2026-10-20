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

/** สถานะของหนึ่งรายการในใบนับ — แถบสรุปและป้ายในแถวใช้ชุดเดียวกัน
 *  none = ยังไม่นับ · match = นับแล้วตรง รอยืนยัน · diff = นับแล้วไม่ตรง รอยืนยัน · done = ยืนยันแล้ว */
export type SheetStatus = "none" | "match" | "diff" | "done";

export function sheetStatus(latest: { countedQty: number; systemOnHand: number; confirmed: boolean } | null): SheetStatus {
  if (!latest) return "none";
  if (latest.confirmed) return "done";
  return latest.countedQty === latest.systemOnHand ? "match" : "diff";
}

/** ความคืบหน้าของรอบจากแถวนับทั้งหมด (เรียงเก่า→ใหม่): จำนวนรายการที่นับแล้ว และที่ยอดนับล่าสุดไม่ตรงยอดระบบ */
export function sessionProgress(linesAscending: { stockItemId: number; countedQty: number; systemOnHand: number }[]): { counted: number; variance: number } {
  const latest = new Map<number, { countedQty: number; systemOnHand: number }>();
  for (const l of linesAscending) latest.set(l.stockItemId, l);
  let variance = 0;
  for (const l of latest.values()) if (l.countedQty !== l.systemOnHand) variance += 1;
  return { counted: latest.size, variance };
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

/** ยอดเป้าหมายตอนยืนยันแถวนับ = ยอดระบบ "สด" + ส่วนต่างที่นับได้ (นับได้ − ยอดระบบตอนนับ)
 *  เดิมเขียนทับเป็น countedQty ตรง ๆ ทำให้รายการเบิก/รับที่เกิดระหว่างนับกับกดยืนยันหายไปจากยอด
 *  คืน null ถ้าปรับแล้วติดลบ (ของถูกเบิกออกไปมากกว่าที่เหลือหลังหักส่วนต่าง) — ให้ผู้ใช้นับใหม่ */
export function countAdjustTarget(liveOnHand: number, line: { countedQty: number; systemOnHand: number }): number | null {
  const target = liveOnHand + (line.countedQty - line.systemOnHand);
  return target < 0 ? null : target;
}
