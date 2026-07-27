import { test } from "node:test";
import assert from "node:assert/strict";
import { rangesOverlap, hasLoanConflict } from "./loan-overlap";

test("rangesOverlap: ช่วงเดียวกันเป๊ะ → ซ้อนทับ", () => {
  assert.equal(rangesOverlap(
    { startDate: new Date("2026-01-05"), endDate: new Date("2026-01-07") },
    { startDate: new Date("2026-01-05"), endDate: new Date("2026-01-07") },
  ), true);
});

test("rangesOverlap: ต่อท้ายพอดี (endDate ของอันแรก = startDate ของอันสอง) → ซ้อนทับ (ยืมเป็นทั้งวัน)", () => {
  assert.equal(rangesOverlap(
    { startDate: new Date("2026-01-01"), endDate: new Date("2026-01-05") },
    { startDate: new Date("2026-01-05"), endDate: new Date("2026-01-08") },
  ), true);
});

test("rangesOverlap: คร่อมช่วงเดิมทั้งหมด → ซ้อนทับ", () => {
  assert.equal(rangesOverlap(
    { startDate: new Date("2026-01-01"), endDate: new Date("2026-01-10") },
    { startDate: new Date("2026-01-03"), endDate: new Date("2026-01-05") },
  ), true);
});

test("rangesOverlap: อยู่ข้างในช่วงเดิม → ซ้อนทับ", () => {
  assert.equal(rangesOverlap(
    { startDate: new Date("2026-01-03"), endDate: new Date("2026-01-05") },
    { startDate: new Date("2026-01-01"), endDate: new Date("2026-01-10") },
  ), true);
});

test("rangesOverlap: ไม่ซ้อนทับเลย (ห่างกันคนละสัปดาห์)", () => {
  assert.equal(rangesOverlap(
    { startDate: new Date("2026-01-01"), endDate: new Date("2026-01-03") },
    { startDate: new Date("2026-01-10"), endDate: new Date("2026-01-12") },
  ), false);
});

test("hasLoanConflict: ไม่ชนกับรายการใดในลิสต์ → false", () => {
  assert.equal(hasLoanConflict(
    { startDate: new Date("2026-02-01"), endDate: new Date("2026-02-03") },
    [{ startDate: new Date("2026-01-01"), endDate: new Date("2026-01-03") }],
  ), false);
});

test("hasLoanConflict: ชนกับอย่างน้อย 1 รายการ → true", () => {
  assert.equal(hasLoanConflict(
    { startDate: new Date("2026-02-01"), endDate: new Date("2026-02-05") },
    [
      { startDate: new Date("2026-01-01"), endDate: new Date("2026-01-03") },
      { startDate: new Date("2026-02-04"), endDate: new Date("2026-02-06") },
    ],
  ), true);
});

test("hasLoanConflict: ลิสต์ว่าง → false เสมอ", () => {
  assert.equal(hasLoanConflict({ startDate: new Date("2026-01-01"), endDate: new Date("2026-01-02") }, []), false);
});
