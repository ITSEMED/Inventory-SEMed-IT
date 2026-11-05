import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BUSINESS_HOURS, DESIGN_LEAVE_KEY, makeBusinessHours, withStreamLeave } from "@/lib/business-hours";
import { computeEffectiveDueDate, computePausedBusinessMinutes, DEFAULT_PAUSE_CAP_BUSINESS_DAYS } from "./pause";

const d = (s: string) => new Date(s); // เขียนเป็น ISO UTC ตรงๆ แล้วแปลงเป็นเวลาไทยเองด้วย +7 ในสตริง

test("computeEffectiveDueDate: ไม่เคยหยุดเลย → เท่ากับเวลาเลิกงานของวัน due พอดี (ไม่เลื่อนวัน)", () => {
  // committedDueDate เก็บแบบ @db.Date เสมอเที่ยงคืน UTC ของวันนั้น
  const due = computeEffectiveDueDate(d("2026-09-30T00:00:00.000Z"), 0, DEFAULT_BUSINESS_HOURS);
  // เวลาเลิกงาน 17:00 ไทย ของ 30 ก.ย. = 10:00 UTC วันเดียวกัน
  assert.equal(due.toISOString(), "2026-09-30T10:00:00.000Z");
});

test("computeEffectiveDueDate: หยุดนาฬิกาไป 120 นาที → เส้นตายเลื่อนออกไป 120 นาทีทำการ", () => {
  const rawDue = computeEffectiveDueDate(d("2026-09-30T00:00:00.000Z"), 0, DEFAULT_BUSINESS_HOURS);
  const extended = computeEffectiveDueDate(d("2026-09-30T00:00:00.000Z"), 120, DEFAULT_BUSINESS_HOURS);
  assert.ok(extended.getTime() > rawDue.getTime());
  // 17:00 + 120 นาทีทำการ = เลื่อนไปเปิดทำการวันถัดไป (จ.-ส.) แล้วบวกต่อ 120 นาที = 10:00 น. วันทำการถัดไป
  assert.equal(extended.toISOString(), "2026-10-01T03:00:00.000Z"); // 08:00+120min ไทย = 10:00 ไทย = 03:00 UTC
});

test("computePausedBusinessMinutes: ช่วงที่ปิดแล้วนับตามจริง (ไม่เกินเพดาน)", () => {
  const minutes = computePausedBusinessMinutes(
    [{ startedAt: d("2026-09-10T02:00:00.000Z"), endedAt: d("2026-09-10T04:00:00.000Z") }], // 09:00-11:00 ไทย
    { hardStop: d("2026-09-30T00:00:00.000Z"), cfg: DEFAULT_BUSINESS_HOURS }
  );
  assert.equal(minutes, 120);
});

test("computePausedBusinessMinutes: ช่วงที่หยุดค้างไม่ปิดเลย นับถึง hardStop", () => {
  const minutes = computePausedBusinessMinutes(
    [{ startedAt: d("2026-09-10T02:00:00.000Z"), endedAt: null }], // เริ่ม 09:00 ไทย 10 ก.ย.
    { hardStop: d("2026-09-10T04:00:00.000Z"), cfg: DEFAULT_BUSINESS_HOURS } // hardStop 11:00 ไทยวันเดียวกัน
  );
  assert.equal(minutes, 120);
});

test("computePausedBusinessMinutes: เกินเพดานต่อครั้ง ถูกตัดที่เพดาน ไม่ใช่นับเต็ม", () => {
  const cap = 1; // 1 วันทำการ = 540 นาที (08:00-17:00)
  const minutes = computePausedBusinessMinutes(
    [{ startedAt: d("2026-09-01T00:00:00.000Z"), endedAt: null }], // หยุดค้างยาวนานมาก
    { hardStop: d("2026-09-30T00:00:00.000Z"), cfg: DEFAULT_BUSINESS_HOURS, capBusinessDays: cap }
  );
  assert.equal(minutes, 540); // เท่ากับเพดาน 1 วันทำการ ไม่ใช่ยอดจริงที่มากกว่านี้เยอะ
});

test("computePausedBusinessMinutes: หลายช่วง แต่ละช่วงมีเพดานของตัวเอง (ไม่ใช่เพดานรวม)", () => {
  const cap = 1; // เพดาน 540 นาที/ครั้ง
  const minutes = computePausedBusinessMinutes(
    [
      { startedAt: d("2026-09-01T00:00:00.000Z"), endedAt: d("2026-09-20T00:00:00.000Z") }, // ยาวมาก ตัดที่เพดาน
      { startedAt: d("2026-09-21T02:00:00.000Z"), endedAt: d("2026-09-21T04:00:00.000Z") }, // 120 นาทีจริง ไม่ถึงเพดาน
    ],
    { hardStop: d("2026-09-30T00:00:00.000Z"), cfg: DEFAULT_BUSINESS_HOURS, capBusinessDays: cap }
  );
  assert.equal(minutes, 540 + 120);
});

test("DEFAULT_PAUSE_CAP_BUSINESS_DAYS เป็นค่าที่ตกลงกันไว้ (10 วันทำการ)", () => {
  assert.equal(DEFAULT_PAUSE_CAP_BUSINESS_DAYS, 10);
});

// ── วันลาของกราฟิก (เพิ่ม 2569-11-05) ───────────────────────────────────────
// วันส่ง พฤ. 1 ต.ค. 2569 · ลา พ. 30 ก.ย. ทั้งวัน · รับงาน จ. 28 ก.ย. 10:00 (08:00–17:00 ไม่มีพัก)
const ACCEPTED = d("2026-09-28T03:00:00.000Z"); // 10:00 ไทย
const leaveCfg = (recordedAt: string) =>
  withStreamLeave(makeBusinessHours({ leaveDays: [{ streamCode: DESIGN_LEAVE_KEY, date: "2026-09-30", part: "full", recordedAt }] }), DESIGN_LEAVE_KEY);

test("วันลาที่กรอกหลังรับงาน (ป่วยกะทันหัน) เลื่อนวันส่งออกไป 1 วันทำการ", () => {
  const cfg = leaveCfg("2026-09-30T01:00:00.000Z");
  const due = computeEffectiveDueDate(d("2026-10-01T00:00:00.000Z"), 0, cfg, ACCEPTED);
  // เดิม 17:00 พฤ. 1 ต.ค. → 17:00 ศ. 2 ต.ค.
  assert.equal(due.toISOString(), "2026-10-02T10:00:00.000Z");
});

test("วันลาที่กรอกไว้ก่อนรับงาน ถือว่ารู้ล่วงหน้าตอนยืนยันวันส่ง ไม่เลื่อนซ้ำ", () => {
  const cfg = leaveCfg("2026-09-20T01:00:00.000Z");
  const due = computeEffectiveDueDate(d("2026-10-01T00:00:00.000Z"), 0, cfg, ACCEPTED);
  assert.equal(due.toISOString(), "2026-10-01T10:00:00.000Z");
});

test("ไม่ส่งจุดรับงาน = ไม่เลื่อนเพราะวันลา (ผู้เรียกเดิมได้ผลเหมือนเดิม)", () => {
  const cfg = leaveCfg("2026-09-30T01:00:00.000Z");
  assert.equal(computeEffectiveDueDate(d("2026-10-01T00:00:00.000Z"), 0, cfg).toISOString(), "2026-10-01T10:00:00.000Z");
});
