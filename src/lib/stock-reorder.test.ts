import { test } from "node:test";
import assert from "node:assert/strict";
import { suggestedOrderQty, buildReorderRows } from "./stock-reorder";

test("suggestedOrderQty: เติมให้ถึง 2 เท่าจุดสั่งซื้อ + ยอดที่คนรอ", () => {
  assert.equal(suggestedOrderQty(1, 5, 0), 9);   // 5×2 − 1
  assert.equal(suggestedOrderQty(0, 5, 3), 13);  // 5×2 + 3 − 0
});

test("suggestedOrderQty: คงเหลือพอจ่ายคำขอแล้ว ไม่สั่งเกิน", () => {
  assert.equal(suggestedOrderQty(10, 0, 2), 0);
  assert.equal(suggestedOrderQty(4, 0, 6), 2);
});

test("suggestedOrderQty: ไม่ได้ตั้งจุดสั่งซื้อและไม่มีใครรอ = ไม่เดาจำนวน", () => {
  assert.equal(suggestedOrderQty(0, 0, 0), 0);
});

const stock = [
  { id: 1, name: "เมาส์", unit: "ชิ้น", onHand: 0, reorderLevel: 3 },
  { id: 2, name: "คีย์บอร์ด", unit: "ชิ้น", onHand: 10, reorderLevel: 2 },
  { id: 3, name: "แฟลชไดร์ฟ", unit: "ชิ้น", onHand: 1, reorderLevel: 0 },
];
const w = (stockItemId: number | null, quantity: number, issuedQty = 0, requestNo = "PR-1") =>
  ({ stockItemId, itemDescription: "x", quantity, issuedQty, requestNo, reporterName: "ก" });

test("buildReorderRows: รวมหมด/ใกล้หมด/คนรอ และข้ามของที่คลังยังพอ", () => {
  const { rows } = buildReorderRows(stock, [w(3, 4), w(2, 1)], [{ stockItemId: 1, vendorName: "ร้าน A", unitPrice: 250 }]);
  assert.deepEqual(rows.map((r) => [r.stockItemId, r.reason, r.suggested]), [
    [3, "waiting", 3], // มีคนรอ 4 คงเหลือ 1 → สั่ง 3
    [1, "out", 6],
  ]);
  assert.equal(rows[1].lastVendor, "ร้าน A");
  assert.equal(rows[1].lastUnitPrice, 250);
});

test("buildReorderRows: นับเฉพาะส่วนที่ยังไม่ได้จ่าย และแยกรายการที่ยังไม่ผูกคลัง", () => {
  const { rows, unlinked } = buildReorderRows(stock, [w(3, 5, 3), w(null, 2, 0, "PR-9")], []);
  const flash = rows.find((r) => r.stockItemId === 3)!;
  assert.equal(flash.waitingQty, 2);
  assert.deepEqual(unlinked, [{ itemDescription: "x", qty: 2, requestNo: "PR-9", reporterName: "ก" }]);
});
