import { test } from "node:test";
import assert from "node:assert/strict";
import { currentHold, rangesOverlap, hasLoanConflict } from "./loan-overlap";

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

// ── currentHold: เครื่อง "ไม่ว่างตอนนี้" ไหม (ป้ายในตัวเลือกเครื่อง) ──────────────
{
  const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
  const today = d("2026-10-08");

  test("currentHold: การจองล่วงหน้าไม่ทำให้เครื่องติดจองวันนี้", () => {
    assert.equal(currentHold([{ status: "approved", startDate: d("2026-10-20"), endDate: d("2026-10-21") }], today), null);
    assert.equal(currentHold([{ status: "requested", startDate: d("2026-10-09"), endDate: d("2026-10-09") }], today), null);
  });

  test("currentHold: ใบที่ช่วงวันครอบวันนี้ = ติดจองถึงกำหนดคืน (รวมวันแรกและวันสุดท้าย)", () => {
    assert.deepEqual(currentHold([{ status: "approved", startDate: d("2026-10-08"), endDate: d("2026-10-10") }], today)?.until, d("2026-10-10"));
    assert.deepEqual(currentHold([{ status: "requested", startDate: d("2026-10-06"), endDate: d("2026-10-08") }], today)?.until, d("2026-10-08"));
  });

  test("currentHold: เครื่องที่มีคนถืออยู่และเลยกำหนดคืนแล้ว ยังไม่ว่าง (เดิมขึ้นว่าว่าง)", () => {
    const hold = currentHold([{ status: "picked_up", startDate: d("2026-10-01"), endDate: d("2026-10-05") }], today);
    assert.ok(hold);
    assert.deepEqual(hold.until, today);
  });

  test("currentHold: คนที่ถือเครื่องอยู่มาก่อนการจองอื่น", () => {
    const hold = currentHold([
      { status: "approved", startDate: d("2026-10-08"), endDate: d("2026-10-12"), purpose: "จอง" },
      { status: "picked_up", startDate: d("2026-10-06"), endDate: d("2026-10-09"), purpose: "ถืออยู่" },
    ], today);
    assert.equal(hold?.loan.purpose, "ถืออยู่");
    assert.deepEqual(hold?.until, d("2026-10-09"));
  });

  test("currentHold: ใบที่จบไปแล้วและไม่มีใครถือ = ว่าง", () => {
    assert.equal(currentHold([{ status: "approved", startDate: d("2026-10-01"), endDate: d("2026-10-07") }], today), null);
    assert.equal(currentHold([], today), null);
  });
}
