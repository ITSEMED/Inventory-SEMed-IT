import { test } from "node:test";
import assert from "node:assert/strict";
import { wouldCreateCycle } from "./link-cycle";

/** จำลองต้นไม้ parent จาก map คงที่ — id → parentId (null = ไม่มีพ่อ) */
function parentMap(map: Record<number, number | null>) {
  return async (id: number) => map[id] ?? null;
}

test("ผูกปกติ ไม่มีวงจร → null", async () => {
  const getParent = parentMap({ 2: null }); // B (2) ยังไม่มีพ่อ
  const result = await wouldCreateCycle(1, 2, getParent); // ผูก A(1) เข้ากับ B(2)
  assert.equal(result, null);
});

test("ผูกตัวเองเป็นพ่อของตัวเอง → cycle", async () => {
  const getParent = parentMap({});
  const result = await wouldCreateCycle(1, 1, getParent);
  assert.equal(result, "cycle");
});

test("A → B → A (วงจรทางอ้อม) → cycle", async () => {
  // ตอนนี้ B(2) เป็นลูกของ A(1) อยู่แล้ว — ถ้าจะผูก A(1) เข้ากับ B(2) จะวนกลับมาหาตัวเอง
  const getParent = parentMap({ 2: 1 });
  const result = await wouldCreateCycle(1, 2, getParent);
  assert.equal(result, "cycle");
});

test("A → B → C → A (วงจรยาวขึ้น) → cycle", async () => {
  // C(3) เป็นลูกของ B(2), B(2) เป็นลูกของ A(1) — จะผูก A(1) เข้ากับ C(3) วนกลับมาหาตัวเอง
  const getParent = parentMap({ 3: 2, 2: 1 });
  const result = await wouldCreateCycle(1, 3, getParent);
  assert.equal(result, "cycle");
});

test("ลึกเกินกำหนด (วงจรเก่าที่หลุดมาก่อนมีการเช็ค) → too-deep ไม่วนไม่รู้จบ", async () => {
  // ห่วงวงจรเก่า 100↔101 ที่ไม่เกี่ยวกับ id ที่กำลังจะผูกเลย — เดินขึ้นจาก 100 จะวน 100→101→100→...
  const getParent = parentMap({ 100: 101, 101: 100 });
  const result = await wouldCreateCycle(999, 100, getParent, 10);
  assert.equal(result, "too-deep");
});

test("โซ่ยาวปกติไม่เกินขีดจำกัด → null", async () => {
  // 5 → 4 → 3 → 2 → 1 → null (ลึก 5 ชั้น ไม่เกิน maxDepth=10)
  const getParent = parentMap({ 5: 4, 4: 3, 3: 2, 2: 1, 1: null });
  const result = await wouldCreateCycle(999, 5, getParent, 10);
  assert.equal(result, null);
});
