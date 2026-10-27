import test from "node:test";
import assert from "node:assert/strict";
import { boxDecision, bootedLateEveryDay, lastBusinessDays, orphanPaths, parseBootLog, reportsAutoStart } from "./signage-daily.pure";

const hours = { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] };
const none = new Set<string>();
// วันนี้ พุธ 2026-10-28 → วันทำการล่าสุด: อ. 27, จ. 26, ส. 24 (อา. 25 ไม่ใช่วันเปิด)
const today = "2026-10-28";
// beat แรกเวลาไทย HH:MM ของวัน key
const at = (key: string, hm: string) => new Date(`${key}T${hm}:00+07:00`).toISOString();

test("lastBusinessDays ข้ามวันอาทิตย์และวันหยุด", () => {
  assert.deepEqual(lastBusinessDays(today, hours, none, 3), ["2026-10-27", "2026-10-26", "2026-10-24"]);
  assert.deepEqual(lastBusinessDays(today, hours, new Set(["2026-10-26"]), 3), ["2026-10-27", "2026-10-24", "2026-10-23"]);
});

test("parseBootLog อ่านแบบระวัง", () => {
  assert.deepEqual(parseBootLog(null), {});
  assert.deepEqual(parseBootLog({ bootLog: ["x"] }), {});
  assert.deepEqual(Object.keys(parseBootLog({ bootLog: { "2026-10-27": at("2026-10-27", "09:00"), bad: "x", "2026-10-26": 5 } })), ["2026-10-27"]);
});

test("beat แรกช้าเกิน 30 นาทีทุกวันทำการ 3 วัน → ตั้งป้าย", () => {
  const lastInfo = { bootLog: { "2026-10-27": at("2026-10-27", "09:10"), "2026-10-26": at("2026-10-26", "08:15"), "2026-10-24": at("2026-10-24", "10:00") } };
  assert.equal(bootedLateEveryDay(parseBootLog(lastInfo), hours, none, today), true);
  assert.equal(boxDecision({ current: false, lastInfo, hours, holidays: none, todayKey: today }), "set");
});

test("มีวันหนึ่งตรงเวลา (ภายใน 30 นาที) หรือไม่มี beat → ไม่ตั้ง", () => {
  const ok = { bootLog: { "2026-10-27": at("2026-10-27", "09:10"), "2026-10-26": at("2026-10-26", "07:45"), "2026-10-24": at("2026-10-24", "10:00") } };
  assert.equal(boxDecision({ current: false, lastInfo: ok, hours, holidays: none, todayKey: today }), "keep");
  const missing = { bootLog: { "2026-10-27": at("2026-10-27", "09:10"), "2026-10-24": at("2026-10-24", "10:00") } };
  assert.equal(boxDecision({ current: false, lastInfo: missing, hours, holidays: none, todayKey: today }), "keep");
});

test("วันอาทิตย์ไม่ถูกนับเป็นวันทำการ (ส. 24 ไม่มี beat → ไม่ตั้ง)", () => {
  const lastInfo = { bootLog: { "2026-10-27": at("2026-10-27", "09:10"), "2026-10-26": at("2026-10-26", "09:00"), "2026-10-25": at("2026-10-25", "11:00") } };
  assert.equal(boxDecision({ current: false, lastInfo, hours, holidays: none, todayKey: today }), "keep");
});

test("แอปรายงานเปิดเองได้ → ล้างป้าย (ล้างชนะการตั้ง)", () => {
  const lastInfo = { appVersion: "0.1.4", autoStart: "หน้าแรกของทีวี=ใช่ · สิทธิ์แสดงทับ=ไม่มี", bootLog: { "2026-10-27": at("2026-10-27", "09:10"), "2026-10-26": at("2026-10-26", "09:00"), "2026-10-24": at("2026-10-24", "10:00") } };
  assert.equal(reportsAutoStart(lastInfo), true);
  assert.equal(boxDecision({ current: true, lastInfo, hours, holidays: none, todayKey: today }), "clear");
  assert.equal(boxDecision({ current: false, lastInfo, hours, holidays: none, todayKey: today }), "keep");
  assert.equal(reportsAutoStart({ appVersion: "", autoStart: "สิทธิ์แสดงทับ=มี" }), false);
  assert.equal(reportsAutoStart({ appVersion: "1", autoStart: "หน้าแรกของทีวี=ไม่ใช่ · สิทธิ์แสดงทับ=ไม่มี" }), false);
});

test("orphanPaths เอาเฉพาะไฟล์เก่ากว่าเกณฑ์และไม่มีใครอ้าง", () => {
  const now = Date.UTC(2026, 9, 28);
  const files = [
    { name: "signage/media/a.mp4", createdAtMs: now - 3 * 86_400_000 },
    { name: "signage/media/b.mp4", createdAtMs: now - 3 * 86_400_000 },
    { name: "signage/media/new.mp4", createdAtMs: now - 3600_000 },
    { name: "signage/media/nodate.mp4", createdAtMs: null },
  ];
  assert.deepEqual(orphanPaths(files, new Set(["signage/media/a.mp4"]), now, 86_400_000), ["signage/media/b.mp4"]);
});
