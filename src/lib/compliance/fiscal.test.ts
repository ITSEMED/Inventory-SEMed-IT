import { test } from "node:test";
import assert from "node:assert/strict";
import { fiscalYearRange, isSensitiveViewSummary, sensitiveFieldLabel } from "./fiscal";

test("fiscalYearRange: FY 2569 = 1 ต.ค. 2025 ถึงก่อน 1 ต.ค. 2026", () => {
  const r = fiscalYearRange(2569);
  assert.equal(r.start.getFullYear(), 2025);
  assert.equal(r.start.getMonth(), 9); // ตุลาคม (0-indexed)
  assert.equal(r.start.getDate(), 1);
  assert.equal(r.endExclusive.getFullYear(), 2026);
  assert.equal(r.endExclusive.getMonth(), 9);
});

test("isSensitiveViewSummary: marker ความลับ/รหัส → true", () => {
  assert.equal(isSensitiveViewSummary("เปิดดูความลับ: os_product_key"), true);
  assert.equal(isSensitiveViewSummary("เปิดดูรหัสล็อกอินอุปกรณ์เครือข่าย"), true);
});

test("isSensitiveViewSummary: อื่น ๆ → false", () => {
  assert.equal(isSensitiveViewSummary("แก้ไขอุปกรณ์"), false);
  assert.equal(isSensitiveViewSummary(null), false);
  assert.equal(isSensitiveViewSummary(""), false);
});

test("sensitiveFieldLabel: ดึงหลัง ':'", () => {
  assert.equal(sensitiveFieldLabel("เปิดดูความลับ: os_product_key"), "os_product_key");
});

test("sensitiveFieldLabel: ไม่มี ':' → คืน summary", () => {
  assert.equal(sensitiveFieldLabel("เปิดดูรหัสล็อกอินอุปกรณ์เครือข่าย"), "เปิดดูรหัสล็อกอินอุปกรณ์เครือข่าย");
});

test("sensitiveFieldLabel: null → '—'", () => {
  assert.equal(sensitiveFieldLabel(null), "—");
});
