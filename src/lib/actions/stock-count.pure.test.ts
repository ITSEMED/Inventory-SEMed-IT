import { test } from "node:test";
import assert from "node:assert/strict";
import { latestLineByItem, countItemStatus, validateCountedQty, categoryMismatch, sheetStatus, sessionProgress, countAdjustTarget, type CountLineLike } from "./stock-count.pure";

function line(p: Partial<CountLineLike> & { id: number; stockItemId: number }): CountLineLike {
  return { countedQty: 0, countedAt: new Date(2026, 0, 1), countedByEmail: null, confirmed: false, ...p };
}

test("latestLineByItem: หลายแถวของ item เดียวกัน — ตัวท้ายสุดในลิสต์ (ascending) ชนะ", () => {
  const rows = [line({ id: 1, stockItemId: 10, countedQty: 5 }), line({ id: 2, stockItemId: 10, countedQty: 7 })];
  const map = latestLineByItem(rows);
  assert.equal(map.get(10)?.id, 2);
  assert.equal(map.get(10)?.countedQty, 7);
});

test("latestLineByItem: item คนละตัวไม่ทับกัน", () => {
  const rows = [line({ id: 1, stockItemId: 10 }), line({ id: 2, stockItemId: 20 })];
  const map = latestLineByItem(rows);
  assert.equal(map.size, 2);
});

test("latestLineByItem: ลิสต์ว่าง → map ว่าง", () => {
  assert.equal(latestLineByItem([]).size, 0);
});

test("countItemStatus: ไม่มีแถวเลย → not_counted", () => {
  assert.equal(countItemStatus(null), "not_counted");
});

test("countItemStatus: มีแถวแต่ยังไม่ยืนยัน → pending_confirm", () => {
  assert.equal(countItemStatus(line({ id: 1, stockItemId: 10, confirmed: false })), "pending_confirm");
});

test("countItemStatus: ยืนยันแล้ว → confirmed (แม้ยอดตรงกันพอดี ก็ยังต้องกดยืนยันเพื่อขึ้นสถานะนี้)", () => {
  assert.equal(countItemStatus(line({ id: 1, stockItemId: 10, confirmed: true })), "confirmed");
});

test("validateCountedQty: จำนวนเต็มไม่ติดลบ ผ่าน", () => {
  assert.equal(validateCountedQty(0), null);
  assert.equal(validateCountedQty(42), null);
});

test("validateCountedQty: ติดลบ ไม่ผ่าน", () => {
  assert.match(validateCountedQty(-1) ?? "", /ไม่ติดลบ/);
});

test("validateCountedQty: ไม่ใช่จำนวนเต็ม ไม่ผ่าน", () => {
  assert.match(validateCountedQty(1.5) ?? "", /จำนวนเต็ม/);
});

test("categoryMismatch: หมวดตรงกัน → false", () => {
  assert.equal(categoryMismatch(3, 3), false);
});

test("categoryMismatch: หมวดต่างกัน → true", () => {
  assert.equal(categoryMismatch(3, 4), true);
});

test("categoryMismatch: item ไม่มีหมวดเลย (null) ก็ถือว่าไม่ตรงกับหมวดที่กำลังนับ", () => {
  assert.equal(categoryMismatch(null, 4), true);
});

test("sheetStatus: ยังไม่นับ / ตรง / ไม่ตรง / ยืนยันแล้ว", () => {
  assert.equal(sheetStatus(null), "none");
  assert.equal(sheetStatus({ countedQty: 5, systemOnHand: 5, confirmed: false }), "match");
  assert.equal(sheetStatus({ countedQty: 4, systemOnHand: 5, confirmed: false }), "diff");
  assert.equal(sheetStatus({ countedQty: 4, systemOnHand: 5, confirmed: true }), "done");
});

test("sessionProgress: นับซ้ำใช้ครั้งล่าสุด และนับเฉพาะรายการที่ยอดล่าสุดไม่ตรง", () => {
  const p = sessionProgress([
    { stockItemId: 1, countedQty: 3, systemOnHand: 5 },
    { stockItemId: 1, countedQty: 5, systemOnHand: 5 },
    { stockItemId: 2, countedQty: 1, systemOnHand: 2 },
  ]);
  assert.deepEqual(p, { counted: 2, variance: 1 });
  assert.deepEqual(sessionProgress([]), { counted: 0, variance: 0 });
});

test("countAdjustTarget: ใช้ส่วนต่างที่นับได้บวกกับยอดสด — ไม่ทับรายการเบิกที่แทรกระหว่างนับกับยืนยัน", () => {
  // นับได้ 8 ตอนระบบมี 10 (หาย 2) แล้วมีคนเบิกไป 3 ก่อนกดยืนยัน (ยอดสด 7) → ต้องเหลือ 5 ไม่ใช่ 8
  assert.equal(countAdjustTarget(7, { countedQty: 8, systemOnHand: 10 }), 5);
  // นับเกิน 2 แล้วมีรับเข้า 4 ระหว่างทาง
  assert.equal(countAdjustTarget(14, { countedQty: 12, systemOnHand: 10 }), 16);
  // ไม่มีอะไรแทรก = เท่ากับยอดที่นับได้
  assert.equal(countAdjustTarget(10, { countedQty: 8, systemOnHand: 10 }), 8);
  // ติดลบ → null
  assert.equal(countAdjustTarget(1, { countedQty: 0, systemOnHand: 5 }), null);
  assert.equal(countAdjustTarget(5, { countedQty: 0, systemOnHand: 5 }), 0);
});
