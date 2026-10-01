import test from "node:test";
import assert from "node:assert/strict";
import { calendarWindowRange, isOutsideCalendarWindow } from "./calendar-window";

const now = new Date(2026, 9, 1); // ต.ค. 2569

test("ช่วงโหลด = -2 ถึง +3 เดือน (ต้นเดือนแรก–สิ้นเดือนสุดท้าย)", () => {
  const { from, to } = calendarWindowRange(now);
  assert.equal(from.getMonth(), 7); // ส.ค.
  assert.equal(from.getDate(), 1);
  assert.equal(to.getMonth(), 0); // ม.ค. ปีถัดไป
  assert.equal(to.getFullYear(), 2027);
  assert.equal(to.getDate(), 31);
});
test("เดือนที่ดูอยู่นอกช่วงถูกจับได้ทั้งสองด้าน", () => {
  assert.equal(isOutsideCalendarWindow(2026, 7, now), false);
  assert.equal(isOutsideCalendarWindow(2026, 6, now), true);
  assert.equal(isOutsideCalendarWindow(2027, 0, now), false);
  assert.equal(isOutsideCalendarWindow(2027, 1, now), true);
});
