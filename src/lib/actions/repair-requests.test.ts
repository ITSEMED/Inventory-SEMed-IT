import { test } from "node:test";
import assert from "node:assert/strict";
import { pickBulkTargets, requestStatusChangeError } from "./repair-requests.pure";

test("เปลี่ยนสถานะ: ข้ามใบที่แปลงเป็นใบซ่อมแล้ว", () => {
  const rows = [
    { id: 1, status: "new" },
    { id: 2, status: "converted" },
    { id: 3, status: "closed" },
  ];
  assert.deepEqual(pickBulkTargets(rows, "status"), [1, 3]);
});

test("มอบหมาย: ข้ามใบที่ปิดแล้ว", () => {
  const rows = [
    { id: 1, status: "new" },
    { id: 2, status: "closed" },
    { id: 3, status: "converted" },
  ];
  assert.deepEqual(pickBulkTargets(rows, "assign"), [1, 3]);
});

test("ไม่มีอะไรให้ทำ → array ว่าง", () => {
  assert.deepEqual(pickBulkTargets([], "status"), []);
});

test("เปลี่ยนสถานะ: ข้ามแถวที่อยู่สถานะปลายทางอยู่แล้ว (ปิดซ้ำไม่ประทับ closedAt ใหม่)", () => {
  const rows = [
    { id: 1, status: "new" },
    { id: 2, status: "closed" },
    { id: 3, status: "converted" },
  ];
  assert.deepEqual(pickBulkTargets(rows, "status", "closed"), [1]);
  assert.deepEqual(pickBulkTargets(rows, "status", "reviewing"), [1, 2]);
});

test("ด่านเปลี่ยนสถานะทีละใบ", () => {
  assert.equal(requestStatusChangeError({ status: "new", deletedAt: null }, "reviewing"), null);
  assert.ok(requestStatusChangeError(null, "reviewing"));
  assert.ok(requestStatusChangeError({ status: "new", deletedAt: new Date() }, "reviewing"));
  assert.ok(requestStatusChangeError({ status: "converted", deletedAt: null }, "closed"));
  assert.ok(requestStatusChangeError({ status: "new", deletedAt: null }, "converted"));
});
