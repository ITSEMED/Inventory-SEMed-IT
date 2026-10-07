import { test } from "node:test";
import assert from "node:assert/strict";
import { currentFiscalYearBE, daysUntil, thTodayDate, todayISOInThailand } from "./utils";
import { isAwayToday } from "./performance/scoring";

// เทสต์ชุดนี้ต้องผ่านไม่ว่าเครื่องที่รันจะอยู่เขตเวลาไหน (เครื่องพัฒนา = ไทย, CI และ Vercel = UTC)
// 2026-10-06 17:11 UTC = 7 ต.ค. 00:11 น. เวลาไทย — ช่วงที่ server แบบ UTC ยังเป็นวันที่ 6
const AFTER_MIDNIGHT_TH = new Date("2026-10-06T17:11:00.000Z");
// 2026-10-07 03:00 UTC = 7 ต.ค. 10:00 น. เวลาไทย
const WORK_HOURS_TH = new Date("2026-10-07T03:00:00.000Z");
// 2026-10-07 16:59 UTC = 7 ต.ค. 23:59 น. เวลาไทย
const BEFORE_MIDNIGHT_TH = new Date("2026-10-07T16:59:00.000Z");

test("thTodayDate: หลังเที่ยงคืนเวลาไทยเป็นวันใหม่แล้ว และได้ค่าเป็นเที่ยงคืน UTC ของวันนั้น (รูปของ @db.Date)", () => {
  assert.equal(todayISOInThailand(AFTER_MIDNIGHT_TH), "2026-10-07");
  for (const now of [AFTER_MIDNIGHT_TH, WORK_HOURS_TH, BEFORE_MIDNIGHT_TH]) assert.equal(thTodayDate(now).toISOString(), "2026-10-07T00:00:00.000Z");
});

test("daysUntil: นับวันตามปฏิทินไทย ได้ค่าเดียวกันทุกชั่วโมงของวัน", () => {
  for (const now of [AFTER_MIDNIGHT_TH, WORK_HOURS_TH, BEFORE_MIDNIGHT_TH]) {
    assert.equal(daysUntil(new Date("2026-10-08T00:00:00.000Z"), now), 1);
    assert.equal(daysUntil("2026-10-07", now), 0);
    assert.equal(daysUntil(new Date("2026-10-06T00:00:00.000Z"), now), -1);
    assert.equal(daysUntil(new Date("2027-10-07T00:00:00.000Z"), now), 365);
  }
  assert.equal(daysUntil(null), null);
  assert.equal(daysUntil("ไม่ใช่วันที่"), null);
});

test("currentFiscalYearBE: ขึ้นปีงบใหม่ตอน 00:00 น. ของ 1 ต.ค. ตามเวลาไทย", () => {
  assert.equal(currentFiscalYearBE(new Date("2026-09-30T16:59:00.000Z")), 2569); // 30 ก.ย. 23:59 น.
  assert.equal(currentFiscalYearBE(new Date("2026-09-30T17:00:00.000Z")), 2570); // 1 ต.ค. 00:00 น.
  assert.equal(currentFiscalYearBE(WORK_HOURS_TH), 2570);
});

test("isAwayToday: ลา 1 วันนับวันที่ลาเอง ลา 2 วันนับถึงวันถัดไป และไม่นับวันหลังจากนั้น", () => {
  const leave = (date: string, days: number) => [{ date, days, type: "sick" as const, planned: false }];
  assert.equal(isAwayToday(leave("2026-10-07", 1), "2026-10-07"), true);
  assert.equal(isAwayToday(leave("2026-10-07", 1), "2026-10-08"), false);
  assert.equal(isAwayToday(leave("2026-10-07", 2), "2026-10-08"), true);
  assert.equal(isAwayToday(leave("2026-10-07", 2), "2026-10-09"), false);
  assert.equal(isAwayToday(leave("2026-10-08", 1), "2026-10-07"), false);
  // ข้ามเดือน
  assert.equal(isAwayToday(leave("2026-10-31", 2), "2026-11-01"), true);
});
