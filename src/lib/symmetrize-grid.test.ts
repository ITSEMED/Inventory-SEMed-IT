import { test } from "node:test";
import assert from "node:assert/strict";
import { symmetrizeGrid } from "./symmetrize-grid";

function items(spec: (boolean | undefined)[]) {
  return spec.map((full, i) => ({ key: i, node: `n${i}`, full }));
}
function fulls(spec: (boolean | undefined)[]) {
  return symmetrizeGrid(items(spec)).map((r) => r.full);
}

test("จำนวนคู่ — ไม่มีตัวไหนต้องกินเต็มแถว", () => {
  assert.deepEqual(fulls([undefined, undefined, undefined, undefined]), [false, false, false, false]);
});

test("จำนวนคี่ — ตัวสุดท้ายกินเต็มแถวแทนการค้างคนเดียว", () => {
  assert.deepEqual(fulls([undefined, undefined, undefined]), [false, false, true]);
});

test("ตัวเต็มแถวมาต่อจากคู่ครบพอดี — ไม่ต้องแก้อะไร", () => {
  assert.deepEqual(fulls([undefined, undefined, true, undefined, undefined]), [false, false, true, false, false]);
});

test("ตัวเต็มแถวมาต่อจากเลขคี่ — ตัวก่อนหน้าถูกดันให้กินเต็มแถวแทน ไม่ใช่ตัวเต็มแถวเอง", () => {
  assert.deepEqual(fulls([undefined, true, undefined, undefined]), [true, true, false, false]);
});

test("รายการว่างเปล่า — ไม่พัง", () => {
  assert.deepEqual(fulls([]), []);
});

test("ตัวเดียวในรายการทั้งหมด — กินเต็มแถว", () => {
  assert.deepEqual(fulls([undefined]), [true]);
});

test("จำลองสถานการณ์จริงของ asset-form.tsx โหมดเพิ่ม/หมวดทั่วไป (9 ช่องครึ่งคอลัมน์ท้ายกริด — คี่)", () => {
  // dateAdded,warrantyEnd,warrantyAdvice,purchasePrice,vendorName,acquisitionSource,color,labelAttached,status
  const spec = Array(9).fill(undefined);
  const result = fulls(spec);
  assert.equal(result.filter(Boolean).length, 1);
  assert.equal(result[result.length - 1], true);
});
