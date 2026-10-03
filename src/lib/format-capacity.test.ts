import { test } from "node:test";
import assert from "node:assert/strict";
import { formatGib, formatLabelTb, labelTbFromGib } from "./format-capacity";

test("formatGib: TB ทศนิยม 1 ตำแหน่งตรงกับที่ DSM แสดง (7.2 / 27.7 / 36.3)", () => {
  assert.equal(formatGib(7344), "7.2 TB"); // วอลุ่ม NAS จริงเหลือ 7344 GiB
  assert.equal(formatGib(28367), "27.7 TB");
  assert.equal(formatGib(37215), "36.3 TB");
});

test("formatGib: ตัด .0 ท้าย, ต่ำกว่า 1 TB แสดงเป็น GB, ค่าไม่ถูกต้องเป็น —", () => {
  assert.equal(formatGib(2048), "2 TB");
  assert.equal(formatGib(1536), "1.5 TB");
  assert.equal(formatGib(500), "500 GB");
  assert.equal(formatGib(null), "—");
  assert.equal(formatGib(Number.NaN), "—");
  assert.equal(formatGib(204800), "200 TB");
});

test("labelTbFromGib: ดิสก์ 10TB (9.1 TiB = 9313 GiB) → 10 และ 16TB → 16", () => {
  assert.equal(labelTbFromGib(9313), 10);
  assert.equal(labelTbFromGib(14902), 16);
  assert.equal(formatLabelTb(10), "10 TB");
  assert.equal(formatLabelTb(0.5), "0.5 TB");
});
