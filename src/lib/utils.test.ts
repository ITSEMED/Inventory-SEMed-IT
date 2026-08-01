import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDate, formatDateTime } from "./utils";

test("formatDate: ค่าว่าง/null/undefined คืน -", () => {
  assert.equal(formatDate(null), "-");
  assert.equal(formatDate(undefined), "-");
  assert.equal(formatDate(""), "-");
});

test("formatDate: วันที่ใช้ไม่ได้ต้องคืน - ไม่ใช่ Invalid Date", () => {
  assert.equal(formatDate(new Date("garbage")), "-");
  assert.equal(formatDate("ไม่ใช่วันที่"), "-");
  assert.equal(formatDate("0000-00-00"), "-");
});

test("formatDate: วันที่ปกติแสดงผลได้ (ค.ศ. ตาม DESIGN.md)", () => {
  const out = formatDate("2026-03-15T00:00:00.000Z");
  assert.notEqual(out, "-");
  assert.ok(!out.includes("Invalid"), `ไม่ควรมีคำว่า Invalid: ${out}`);
});

test("formatDateTime: วันที่ใช้ไม่ได้ต้องคืน - (กันพฤติกรรมถอยหลัง)", () => {
  assert.equal(formatDateTime(new Date("garbage")), "-");
  assert.equal(formatDateTime(null), "-");
});
