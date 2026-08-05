import { test } from "node:test";
import assert from "node:assert/strict";
import { formatAge, ageParts } from "./age-format";

const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

test("ครบทั้งปี เดือน วัน", () => {
  assert.equal(formatAge(at(2023, 3, 10), at(2026, 6, 25)), "3 ปี 3 เดือน 15 วัน");
});

test("ไม่ถึงปี → ขึ้นต้นด้วยเดือน", () => {
  assert.equal(formatAge(at(2026, 1, 10), at(2026, 6, 25)), "5 เดือน 15 วัน");
});

test("ไม่ถึงเดือน → เหลือแต่วัน", () => {
  assert.equal(formatAge(at(2026, 6, 10), at(2026, 6, 25)), "15 วัน");
});

test("วันเดียวกัน → 'วันนี้'", () => {
  assert.equal(formatAge(at(2026, 6, 25), at(2026, 6, 25)), "วันนี้");
});

test("หน่วยที่เป็น 0 ถูกตัดออก", () => {
  assert.equal(formatAge(at(2024, 6, 25), at(2026, 6, 25)), "2 ปี");
  assert.equal(formatAge(at(2024, 3, 25), at(2026, 6, 25)), "2 ปี 3 เดือน");
  assert.equal(formatAge(at(2024, 6, 10), at(2026, 6, 25)), "2 ปี 15 วัน");
});

test("ยืมวันข้ามเดือนถูกต้อง (ปลายเดือน → ต้นเดือน)", () => {
  // 31 ม.ค. → 1 มี.ค. = 1 เดือน 1 วัน (ก.พ. 2026 มี 28 วัน)
  assert.deepEqual(ageParts(at(2026, 1, 31), at(2026, 3, 1)), { years: 0, months: 1, days: 1 });
});

test("ปีอธิกสุรทินไม่เพี้ยน", () => {
  // 29 ก.พ. 2024 → 28 ก.พ. 2025 = ยังไม่ครบปี
  const p = ageParts(at(2024, 2, 29), at(2025, 2, 28));
  assert.equal(p?.years, 0);
  assert.equal(p?.months, 11);
});

test("เคสจริง 17001020: ได้มา 1 ม.ค. 2025", () => {
  assert.equal(formatAge(at(2025, 1, 1), at(2026, 8, 5)), "1 ปี 7 เดือน 4 วัน");
});

test("ไม่มีวันที่ / วันที่ใช้ไม่ได้ → null", () => {
  assert.equal(formatAge(null), null);
  assert.equal(formatAge(undefined), null);
  assert.equal(formatAge("ไม่ใช่วันที่"), null);
});

test("วันที่ได้มาเป็นอนาคต → null (ยังไม่มีอายุ)", () => {
  assert.equal(formatAge(at(2027, 1, 1), at(2026, 6, 25)), null);
});
