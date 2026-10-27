import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayPlan, dowOf, nextAfter, parseSchedule, playableNow, ruleLabel, scheduleActive, scheduleShort, thaiClock, validateSchedule,
} from "./schedule.pure";

const WD = [{ days: [1, 2, 3, 4, 5], from: "10:00", to: "11:00" }];
// 2026-10-28 = วันพุธ · 2026-10-31 = วันเสาร์
test("dowOf: วันในสัปดาห์จากข้อความวันที่", () => {
  assert.equal(dowOf("2026-10-28"), 3);
  assert.equal(dowOf("2026-10-31"), 6);
  assert.equal(dowOf("2026-11-01"), 0);
});

test("scheduleActive: ตรงวัน + อยู่ในช่วง [from, to)", () => {
  assert.equal(scheduleActive(WD, "2026-10-28", 600), true);
  assert.equal(scheduleActive(WD, "2026-10-28", 659), true);
  assert.equal(scheduleActive(WD, "2026-10-28", 660), false); // 11:00 ไม่รวม
  assert.equal(scheduleActive(WD, "2026-10-31", 630), false); // เสาร์
  assert.equal(scheduleActive([{ date: "2026-10-31", from: "14:00", to: "15:00" }], "2026-10-31", 870), true);
  assert.equal(scheduleActive(null, "2026-10-28", 600), false);
});

test("playableNow: ช่วงที่มีสื่อตั้งเวลา เล่นเฉพาะชิ้นนั้น · นอกช่วงกลับไปสื่อทั่วไป", () => {
  const items = [{ id: 1, schedule: null }, { id: 2, schedule: WD }, { id: 3, schedule: [{ days: [3], from: "10:30", to: "12:00" }] }];
  assert.deepEqual(playableNow(items, "2026-10-28", 540).map((i) => i.id), [1]);
  assert.deepEqual(playableNow(items, "2026-10-28", 600).map((i) => i.id), [2]);
  assert.deepEqual(playableNow(items, "2026-10-28", 640).map((i) => i.id), [2, 3]);
  assert.deepEqual(playableNow(items, "2026-10-28", 700).map((i) => i.id), [3]);
  assert.deepEqual(playableNow(items, "2026-10-28", 720).map((i) => i.id), [1]);
  assert.deepEqual(playableNow([{ id: 2, schedule: WD }], "2026-10-28", 540), []); // มีแต่ตั้งเวลา นอกช่วง = จอพัก
});

test("nextAfter: หาชิ้นถัดไปตาม id · ชิ้นเดิมหายไปแล้วเริ่มใหม่", () => {
  const l = [{ id: 4 }, { id: 7 }, { id: 9 }];
  assert.equal(nextAfter(l, null)?.id, 4);
  assert.equal(nextAfter(l, 7)?.id, 9);
  assert.equal(nextAfter(l, 9)?.id, 4);
  assert.equal(nextAfter(l, 99)?.id, 4);
  assert.equal(nextAfter([], 1), null);
});

test("thaiClock: UTC+7", () => {
  assert.deepEqual(thaiClock(Date.parse("2026-10-27T17:30:00Z")), { dayKey: "2026-10-28", minute: 30 });
  assert.deepEqual(thaiClock(Date.parse("2026-10-28T03:15:00Z")), { dayKey: "2026-10-28", minute: 615 });
});

test("validateSchedule: กรณีผิด", () => {
  assert.equal(validateSchedule(null, "2026-10-28", null), null);
  assert.equal(validateSchedule(WD, "2026-10-28", null), null);
  assert.match(validateSchedule([], "2026-10-28", null)!, /อย่างน้อย 1 ช่วง/);
  assert.match(validateSchedule([{ days: [1], from: "11:00", to: "10:00" }], "2026-10-28", null)!, /หลังเวลาเริ่ม/);
  assert.match(validateSchedule([{ days: [], from: "10:00", to: "11:00" }], "2026-10-28", null)!, /อย่างน้อย 1 วัน/);
  assert.match(validateSchedule([{ date: "2026-10-27", from: "10:00", to: "11:00" }], "2026-10-28", "2026-11-10")!, /นอกช่วง/);
  assert.match(validateSchedule([{ date: "2026-11-11", from: "10:00", to: "11:00" }], "2026-10-28", "2026-11-10")!, /นอกช่วง/);
  assert.match(validateSchedule([{ days: [1], from: "25:00", to: "26:00" }], "2026-10-28", null)!, /ใส่เวลา/);
  assert.match(validateSchedule([{ date: "2027-02-30", from: "10:00", to: "11:00" }], "2027-01-01", null)!, /เลือกวันที่/);
});

test("parseSchedule: ทิ้งกฎที่รูปแบบผิด · ว่าง = null", () => {
  assert.equal(parseSchedule(null), null);
  assert.equal(parseSchedule([]), null);
  assert.deepEqual(parseSchedule([{ days: [5, 1, 1, 9], from: "10:00", to: "11:00" }, { from: "x", to: "y" }]), [{ days: [1, 5], from: "10:00", to: "11:00" }]);
});

test("ป้ายเวลา", () => {
  assert.equal(ruleLabel(WD[0]), "จ.–ศ. 10:00–11:00");
  assert.equal(ruleLabel({ days: [6, 0], from: "14:00", to: "15:00" }), "ส. อา. 14:00–15:00");
  assert.equal(ruleLabel({ date: "2026-10-28", from: "18:00", to: "19:00" }), "28 ต.ค. 18:00–19:00");
  assert.equal(scheduleShort([...WD, { days: [6], from: "14:00", to: "15:00" }]), "จ.–ศ. 10:00–11:00 · +1");
  assert.equal(scheduleShort(null), null);
});

test("dayPlan: ปิด / ทั่วไป / ตั้งเวลา และรวมช่วงที่เหมือนกัน", () => {
  const items = [{ id: 1, schedule: null }, { id: 2, schedule: WD }];
  const p = dayPlan(items, "2026-10-28", { from: 450, to: 960 });
  assert.deepEqual(p.map((s) => [s.from, s.to, s.kind, s.ids.join()]), [
    [0, 450, "off", ""], [450, 600, "general", "1"], [600, 660, "timed", "2"], [660, 960, "general", "1"], [960, 1440, "off", ""],
  ]);
  assert.deepEqual(dayPlan(items, "2026-10-28", null).map((s) => s.kind), ["off", "timed", "off"]);
  // ช่วงตั้งเวลานอกเวลาเปิดจอ: แสดงเป็น timed + outside (หน้าเล่นไม่ปิดเองตามเวลา)
  const late = dayPlan([{ id: 1, schedule: null }, { id: 5, schedule: [{ days: [3], from: "22:00", to: "22:30" }] }], "2026-10-28", { from: 450, to: 960 });
  assert.deepEqual(late.filter((s) => s.kind === "timed").map((s) => [s.from, s.to, s.outside]), [[1320, 1350, true]]);
  assert.deepEqual(dayPlan([{ id: 2, schedule: WD }], "2026-10-31", { from: 450, to: 960 }).map((s) => s.kind), ["off", "empty", "off"]);
});
