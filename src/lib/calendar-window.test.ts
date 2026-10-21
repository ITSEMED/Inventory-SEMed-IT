import test from "node:test";
import assert from "node:assert/strict";
import { calendarWindowRange, isOutsideCalendarWindow } from "./calendar-window";

const now = new Date(2026, 9, 1); // ต.ค. 2569

test("ช่วงโหลด = -2 ถึง +3 เดือน (ต้นเดือนแรก–สิ้นเดือนสุดท้าย ตามเวลาไทย ไม่ขึ้นกับเขตเวลาของเครื่อง)", () => {
  const { from, to } = calendarWindowRange(new Date("2026-10-01T10:00:00+07:00"));
  assert.equal(from.toISOString(), "2026-07-31T17:00:00.000Z"); // 1 ส.ค. 00:00 น. ไทย
  assert.equal(to.toISOString(), "2027-01-31T16:59:59.999Z"); // 31 ม.ค. 23:59:59.999 น. ไทย
});
test("ช่วงโหลดครอบวันสุดท้ายทั้งวัน — คอลัมน์ @db.Date ของวันสุดท้าย (เที่ยงคืน UTC) อยู่ในช่วง", () => {
  const { from, to } = calendarWindowRange(new Date("2026-10-01T10:00:00+07:00"));
  const lastDay = new Date("2027-01-31T00:00:00.000Z");
  const firstDay = new Date("2026-08-01T00:00:00.000Z");
  assert.ok(lastDay >= from && lastDay <= to);
  assert.ok(firstDay >= from && firstDay <= to);
});
test("เช้ามืดวันที่ 1 (ยังเป็นเดือนก่อนตาม UTC) ใช้เดือนไทย", () => {
  const { from } = calendarWindowRange(new Date("2026-11-01T02:00:00+07:00")); // = 31 ต.ค. 19:00 UTC
  assert.equal(from.toISOString(), "2026-08-31T17:00:00.000Z"); // 1 ก.ย. 00:00 น. ไทย
});
test("เดือนที่ดูอยู่นอกช่วงถูกจับได้ทั้งสองด้าน", () => {
  assert.equal(isOutsideCalendarWindow(2026, 7, now), false);
  assert.equal(isOutsideCalendarWindow(2026, 6, now), true);
  assert.equal(isOutsideCalendarWindow(2027, 0, now), false);
  assert.equal(isOutsideCalendarWindow(2027, 1, now), true);
});
