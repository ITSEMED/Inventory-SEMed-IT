import { test } from "node:test";
import assert from "node:assert/strict";
import { inDateRange } from "./date-range";

test("inDateRange: ไม่ระบุช่วง → ผ่านหมด", () => {
  assert.equal(inDateRange("2026-07-15", "", ""), true);
  assert.equal(inDateRange(null, "", ""), true);
});

test("inDateRange: รวมปลายทั้งสองข้าง", () => {
  assert.equal(inDateRange("2026-07-01", "2026-07-01", "2026-07-31"), true);
  assert.equal(inDateRange("2026-07-31", "2026-07-01", "2026-07-31"), true);
  assert.equal(inDateRange("2026-06-30", "2026-07-01", "2026-07-31"), false);
  assert.equal(inDateRange("2026-08-01", "2026-07-01", "2026-07-31"), false);
});

test("inDateRange: ค่า null/undefined ถูกคัดออกเมื่อมีการระบุช่วง", () => {
  assert.equal(inDateRange(null, "2026-07-01", "2026-07-31"), false);
  assert.equal(inDateRange(undefined, "2026-07-01", ""), false);
});

test("inDateRange: รับทั้ง Date และ ISO string ได้ผลเท่ากัน", () => {
  const d = new Date("2026-07-15T00:00:00.000Z");
  assert.equal(inDateRange(d, "2026-07-01", "2026-07-31"), inDateRange("2026-07-15", "2026-07-01", "2026-07-31"));
});

test("inDateRange: ระบุแค่ from หรือ to อย่างเดียวก็ใช้ได้", () => {
  assert.equal(inDateRange("2026-07-15", "2026-07-01", ""), true);
  assert.equal(inDateRange("2026-06-15", "2026-07-01", ""), false);
  assert.equal(inDateRange("2026-07-15", "", "2026-07-31"), true);
  assert.equal(inDateRange("2026-08-15", "", "2026-07-31"), false);
});
