import { test } from "node:test";
import assert from "node:assert/strict";
import { pickBulkTargets } from "./repair-requests.pure";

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
