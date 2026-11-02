import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultMonth, diffFromPrev, expenseToRow, monthlyTotals, prItemToRow, sumNet } from "./general-spend.pure";

const exp = (date: string, status: "paid" | "committed" = "paid") => expenseToRow({
  id: 1, date, docNo: "INV-1", title: "คอมพิวเตอร์เซิฟเวอร์ DELL", vendorName: "Secure", category: "Hardware", status, project: null,
  baseAmount: "100000", vatAmount: "7000", whtAmount: "2000",
});
const pr = (receivedDate: string, unitPrice: number | null) => prItemToRow({
  id: 2, receivedDate, itemName: "กลอน", unit: "ชิ้น", prNo: null, poNo: "PO-1", category: "Hardware", quantity: 5, receivedQty: 3, rejectedQty: 0, unitPrice,
});

test("ใบเบิกจ่ายใช้ยอดสุทธิจาก expenseNet (ฐาน + VAT - หัก ณ ที่จ่าย)", () => {
  assert.equal(exp("2026-07-20").net, 105000);
  assert.equal(exp("2026-07-20").month, 6);
});

test("รายการ PR คิดจากจำนวนที่ได้ × ราคา เข้าเดือนที่ได้ของ และไม่แตก VAT", () => {
  const r = pr("2026-10-30", 420);
  assert.equal(r.net, 1260);
  assert.equal(r.month, 9);
  assert.equal(r.base, 0);
  assert.equal(r.status, "paid");
  assert.equal(r.docNo, "PR ไม่มีเลขใบ");
  assert.equal(r.detail, "ได้ 3 ชิ้น · PO PO-1");
});

test("รายการ PR ที่ยังไม่ใส่ราคาถูกติดธง และไม่บวกยอด", () => {
  const r = pr("2026-10-30", null);
  assert.equal(r.unpriced, true);
  assert.equal(r.net, 0);
});

test("ยอดรายเดือนรวมสองแหล่ง แยกจ่ายแล้วกับจองงบ", () => {
  const rows = [exp("2026-07-20"), exp("2026-07-21", "committed"), pr("2026-07-22", 100)];
  const m = monthlyTotals(rows);
  assert.deepEqual(m[6], { paid: 105300, committed: 105000 });
  assert.equal(m.length, 12);
  assert.equal(sumNet(rows), 210300);
});

test("เดือนเริ่มต้น: เดือนนี้ถ้ามีรายการ ไม่งั้นเดือนล่าสุดที่มี ไม่งั้นเดือนนี้", () => {
  assert.equal(defaultMonth([exp("2026-11-02")], 10), 10);
  assert.equal(defaultMonth([exp("2026-07-20")], 10), 6);
  assert.equal(defaultMonth([], 10), 10);
  assert.equal(defaultMonth([], -1), 0);
});

test("มกราคมไม่มีเดือนก่อนให้เทียบ", () => {
  const t = [10, 30, ...Array(10).fill(0)];
  assert.equal(diffFromPrev(t, 0), null);
  assert.equal(diffFromPrev(t, 1), 20);
});
