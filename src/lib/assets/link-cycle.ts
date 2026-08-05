/**
 * กันวงจรตอนผูกอุปกรณ์ (A → B → A) — จำเป็นเพราะเปิดให้ผูกได้ทุกหมวดกับทุกหมวดแล้ว
 * (เดิมผูกได้ทางเดียว: ตัวหลักต้องเป็นคอมพิวเตอร์เท่านั้น เกิดวงจรไม่ได้อยู่แล้วเพราะคอมพิวเตอร์
 * ผูกเป็นลูกของใครไม่ได้ — พอเปิดให้ผูกอิสระ ต้องกันวงจรเอง)
 *
 * เดินขึ้นจาก newParentId ไปหาบรรพบุรุษ ถ้าเจอ childId แปลว่าผูกแล้วจะวนกลับมาหาตัวเอง
 * จำกัดความลึกกันวงจรที่มีอยู่ก่อนแล้ว (ข้อมูลเก่าที่หลุดมาได้ก่อนมีการเช็คนี้) วนไม่รู้จบ
 */
export async function wouldCreateCycle(
  childId: number,
  newParentId: number,
  getParentId: (id: number) => Promise<number | null>,
  maxDepth = 10,
): Promise<"cycle" | "too-deep" | null> {
  let current: number | null = newParentId;
  let depth = 0;
  while (current != null) {
    if (current === childId) return "cycle";
    if (depth >= maxDepth) return "too-deep";
    current = await getParentId(current);
    depth++;
  }
  return null;
}
