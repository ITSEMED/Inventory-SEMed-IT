import { test } from "node:test";
import assert from "node:assert/strict";
import { isUnpriced, lineAmount, lineStatus, minEditableQty, pendingQty, reqSummary, validateLineResult } from "./purchase-req.pure";

const L = (quantity: number, receivedQty = 0, rejectedQty = 0, unitPrice: number | null = null) => ({ quantity, receivedQty, rejectedQty, unitPrice });

test("สถานะรายการ: ยังไม่ได้ / ได้บางส่วน / จบ / ปฏิเสธทั้งรายการ", () => {
  assert.equal(lineStatus(L(3)), "waiting");
  assert.equal(lineStatus(L(3, 1)), "partial");
  assert.equal(lineStatus(L(3, 3)), "done");
  assert.equal(lineStatus(L(3, 0, 3)), "rejected");
});

test("ได้บางส่วนแล้วปฏิเสธที่เหลือ = จบ ไม่นับเป็นปฏิเสธทั้งรายการ", () => {
  assert.equal(lineStatus(L(5, 3, 2)), "done");
  assert.equal(pendingQty(L(5, 3, 2)), 0);
});

test("ยอดเงินคิดจากจำนวนที่ได้จริง ไม่ใช่จำนวนที่ขอ", () => {
  assert.equal(lineAmount(L(5, 3, 0, 420)), 1260);
});

test("ได้ของแต่ยังไม่ใส่ราคา: ยอดเป็น 0 และถูกนับว่าต้องเตือน · ยังไม่ได้ของไม่ต้องเตือน", () => {
  assert.equal(lineAmount(L(1, 1)), 0);
  assert.equal(isUnpriced(L(1, 1)), true);
  assert.equal(isUnpriced(L(1)), false);
  assert.equal(isUnpriced(L(1, 1, 0, 0)), false); // ของฟรีราคา 0 คือใส่ราคาแล้ว
});

test("สรุปใบนับเป็นรายการ และบอกว่าใบยังเปิดอยู่ไหม", () => {
  const s = reqSummary([L(3, 3, 0, 185), L(1, 1), L(5, 3, 0, 420), L(2), L(1, 0, 1)]);
  assert.deepEqual(s, { total: 5, received: 2, open: 2, rejected: 1, amount: 1815, unpriced: 1, isOpen: true });
  assert.equal(reqSummary([L(1, 1, 0, 10), L(1, 0, 1)]).isOpen, false);
});

test("ลงผลเกินจำนวนที่ขอหักส่วนที่ปฏิเสธไม่ได้", () => {
  assert.ok(validateLineResult({ quantity: 5, rejectedQty: 2, receivedQty: 4, unitPrice: null }).receivedQty);
  assert.deepEqual(validateLineResult({ quantity: 5, rejectedQty: 2, receivedQty: 3, unitPrice: 0 }), {});
  assert.ok(validateLineResult({ quantity: 5, rejectedQty: 0, receivedQty: -1, unitPrice: null }).receivedQty);
  assert.ok(validateLineResult({ quantity: 5, rejectedQty: 0, receivedQty: 1.5, unitPrice: null }).receivedQty);
  assert.ok(validateLineResult({ quantity: 5, rejectedQty: 0, receivedQty: 1, unitPrice: -1 }).unitPrice);
});

test("แก้จำนวนที่ขอลดต่ำกว่าที่ลงผลแล้วไม่ได้", () => {
  assert.equal(minEditableQty({ receivedQty: 2, rejectedQty: 1 }), 3);
  assert.equal(minEditableQty({ receivedQty: 0, rejectedQty: 0 }), 1);
});
