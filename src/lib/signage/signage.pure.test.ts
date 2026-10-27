import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mediaForScreen, isOpenNow, screenStatus, canAutoStart, overrideEndsAt, weekCoverage,
  isPortrait, SCREEN_FRESH_MINUTES, type MediaLite, type Hours, type Orientation,
} from "./signage.pure";

const HOURS: Hours = { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] };
const NO_HOL: ReadonlySet<string> = new Set();
const m = (o: Partial<MediaLite> & { id: number }): MediaLite => ({
  kind: "file", hasLand: true, hasPort: false, startsOn: "2026-10-01", endsOn: null,
  targetMode: "all", siteIds: [], screenIds: [], sortOrder: 0, ...o,
});
const land = { id: 1, siteId: 1, orientation: "land" as const };
const port = { id: 2, siteId: 1, orientation: "port_right" as const };
const TODAY = "2026-10-27";

test("isPortrait", () => {
  assert.equal(isPortrait("land"), false);
  assert.equal(isPortrait("port_left"), true);
  assert.equal(isPortrait("port_right"), true);
});

test("mediaForScreen: แนวภาพ", () => {
  const list = [m({ id: 1 })];
  assert.deepEqual(mediaForScreen(list, port, TODAY), []);
  assert.equal(mediaForScreen(list, land, TODAY).length, 1);
  const web = [m({ id: 2, kind: "web", hasLand: false, hasPort: false })];
  assert.equal(mediaForScreen(web, port, TODAY).length, 1);
  assert.equal(mediaForScreen(web, land, TODAY).length, 1);
});

test("mediaForScreen: เป้าหมาย", () => {
  const rjn = m({ id: 1, targetMode: "sites", siteIds: [7] });
  assert.deepEqual(mediaForScreen([rjn], { ...land, siteId: 8 }, TODAY), []);
  assert.equal(mediaForScreen([rjn], { ...land, siteId: 7 }, TODAY).length, 1);
  const s5 = m({ id: 2, targetMode: "screens", screenIds: [5] });
  assert.equal(mediaForScreen([s5], { ...land, id: 5 }, TODAY).length, 1);
  assert.deepEqual(mediaForScreen([s5], { ...land, id: 6 }, TODAY), []);
});

test("mediaForScreen: ช่วงวันที่ + เรียง", () => {
  const e = m({ id: 1, endsOn: "2026-10-31" });
  assert.equal(mediaForScreen([e], land, "2026-10-31").length, 1);
  assert.equal(mediaForScreen([e], land, "2026-11-01").length, 0);
  assert.equal(mediaForScreen([m({ id: 2, startsOn: "2026-10-28" })], land, TODAY).length, 0);
  const sorted = mediaForScreen([m({ id: 3, sortOrder: 1 }), m({ id: 2, sortOrder: 0 }), m({ id: 1, sortOrder: 1 })], land, TODAY);
  assert.deepEqual(sorted.map((x) => x.id), [2, 1, 3]);
});

test("isOpenNow", () => {
  assert.equal(isOpenNow(HOURS, new Date("2026-10-27T00:31:00Z"), NO_HOL), true);
  assert.equal(isOpenNow(HOURS, new Date("2026-10-27T00:29:00Z"), NO_HOL), false);
  assert.equal(isOpenNow(HOURS, new Date("2026-10-27T09:01:00Z"), NO_HOL), false);
  assert.equal(isOpenNow(HOURS, new Date("2026-10-25T03:00:00Z"), NO_HOL), false); // อาทิตย์
  assert.equal(isOpenNow(HOURS, new Date("2026-10-27T03:00:00Z"), new Set(["2026-10-27"])), false);
});

test("isOpenNow: วัน/วันหยุดเปลี่ยนที่เที่ยงคืนเวลาไทย", () => {
  const hol = new Set(["2026-10-27"]);
  const mon2359 = new Date("2026-10-26T16:59:00Z"); // จันทร์ 23:59 ไทย
  const tue0030 = new Date("2026-10-26T17:30:00Z"); // อังคาร 00:30 ไทย
  assert.equal(isOpenNow(HOURS, mon2359, NO_HOL), false);
  assert.equal(isOpenNow(HOURS, tue0030, NO_HOL), false);
  // ใช้ชั่วโมงเปิดเกือบทั้งวัน เพื่อดูว่าคีย์วันเปลี่ยนจริง
  const allDay: Hours = { open: "00:00", close: "24:00", days: [1, 2, 3, 4, 5, 6] };
  assert.equal(isOpenNow(allDay, mon2359, hol), true); // ยังเป็นวันที่ 26 ไม่โดนวันหยุดวันที่ 27
  assert.equal(isOpenNow(allDay, tue0030, hol), false); // ข้ามเป็นวันที่ 27 แล้ว
  assert.equal(isOpenNow(allDay, new Date("2026-10-27T01:00:00Z"), hol), false);
  const monOnly: Hours = { open: "00:00", close: "24:00", days: [1] };
  assert.equal(isOpenNow(monOnly, new Date("2026-10-25T16:59:00Z"), NO_HOL), false); // อาทิตย์ 23:59
  assert.equal(isOpenNow(monOnly, new Date("2026-10-25T17:30:00Z"), NO_HOL), true); // จันทร์ 00:30
});

test("screenStatus", () => {
  const base = { hours: HOURS, holidays: NO_HOL, needsBox: false, mediaCount: 3, inGuest: false };
  const now = new Date("2026-10-27T05:00:00Z"); // 12:00 ไทย
  const fresh = new Date(now.getTime() - 5 * 60_000);
  const stale = new Date(now.getTime() - (SCREEN_FRESH_MINUTES + 10) * 60_000);
  // นอกเวลา แม้ lastSeen เก่า
  assert.equal(screenStatus({ ...base, now: new Date("2026-10-27T10:00:00Z"), lastSeenAt: stale }), "off");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: fresh }), "on");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: stale }), "down");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: null }), "down");
  // เพิ่งเปิดไม่ถึง 30 นาที ยังไม่เห็น -> off
  const justOpen = new Date("2026-10-27T00:50:00Z"); // 07:50
  assert.equal(screenStatus({ ...base, now: justOpen, lastSeenAt: null }), "off");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: fresh, inGuest: true }), "guest");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: fresh, mediaCount: 0 }), "empty");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: null, needsBox: true }), "box");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: stale, needsBox: true }), "box");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: fresh, needsBox: true }), "on");
  // โหมดแขกแต่ heartbeat เก่า/ไม่เคยเห็น (พ้นช่วงผ่อนผัน) ต้องเป็น down/box ไม่ใช่ guest
  assert.equal(screenStatus({ ...base, now, lastSeenAt: stale, inGuest: true }), "down");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: null, inGuest: true }), "down");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: stale, inGuest: true, needsBox: true }), "box");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: null, inGuest: true, needsBox: true }), "box");
});

test("canAutoStart", () => {
  assert.equal(canAutoStart("หน้าแรกของทีวี=ไม่ใช่ · สิทธิ์แสดงทับ=มี"), true);
  assert.equal(canAutoStart("หน้าแรกของทีวี=ใช่ · สิทธิ์แสดงทับ=ไม่มี"), true);
  assert.equal(canAutoStart("หน้าแรกของทีวี=ไม่ใช่ · สิทธิ์แสดงทับ=ไม่มี"), false);
  assert.equal(canAutoStart(null), false);
  assert.equal(canAutoStart("อื่นๆ"), false);
});

test("overrideEndsAt", () => {
  const now = new Date("2026-10-27T03:00:00Z"); // 10:00 ไทย
  assert.equal(overrideEndsAt("120", now, HOURS)?.toISOString(), "2026-10-27T05:00:00.000Z");
  assert.equal(overrideEndsAt("30", now, HOURS)?.toISOString(), "2026-10-27T03:30:00.000Z");
  assert.equal(overrideEndsAt("eod", now, HOURS)?.toISOString(), "2026-10-27T09:00:00.000Z"); // 16:00 ไทย
  assert.equal(overrideEndsAt("manual", now, HOURS), null);
});

const sc = (id: number, siteId: number, orientation: Orientation = "land") => ({ id, siteId, orientation });

test("weekCoverage: สาขาที่มีสัปดาห์ว่าง", () => {
  const weeks = ["2026-10-27", "2026-11-03", "2026-11-10"];
  const screens = [sc(11, 1), sc(21, 2), sc(22, 2, "port_left")];
  const list = [
    m({ id: 1, startsOn: "2026-10-01", endsOn: "2026-10-31" }), // ทุกสาขา: สัปดาห์ 27 ต.ค.
    m({ id: 2, startsOn: "2026-10-30", endsOn: "2026-11-05", targetMode: "sites", siteIds: [1] }), // สัปดาห์ 27 ต.ค. และ 3 พ.ย.
    m({ id: 3, startsOn: "2026-11-10", endsOn: null, targetMode: "sites", siteIds: [2] }), // สาขา 2 เท่านั้น
    m({ id: 4, startsOn: "2026-10-01", targetMode: "screens", screenIds: [22] }), // เป้าหมายจอ 22 (สาขา 2 แนวตั้ง) แต่เป็นไฟล์แนวนอนล้วน จึงไม่ขึ้นจริง
  ];
  assert.deepEqual(weekCoverage(list, 1, weeks, screens), [2, 1, 0]); // สาขา 1 ว่างสัปดาห์ 10 พ.ย.
  assert.deepEqual(weekCoverage(list, 2, weeks, screens), [1, 0, 1]); // สาขา 2 ว่างสัปดาห์ 3 พ.ย.
});

test("weekCoverage: สื่อเป้าหมายจอ ครอบคลุมสาขาของจอนั้น", () => {
  const list = [m({ id: 1, targetMode: "screens", screenIds: [11] })];
  const screens = [sc(11, 1), sc(21, 2)];
  assert.deepEqual(weekCoverage(list, 1, ["2026-10-27"], screens), [1]);
  assert.deepEqual(weekCoverage(list, 2, ["2026-10-27"], screens), [0]);
});

test("weekCoverage: ไฟล์แนวตั้งอย่างเดียวไม่ครอบคลุมสาขาที่มีแต่จอแนวนอน", () => {
  const list = [m({ id: 1, hasLand: false, hasPort: true })];
  assert.deepEqual(weekCoverage(list, 1, ["2026-10-27"], [sc(11, 1)]), [0]);
  assert.deepEqual(weekCoverage(list, 1, ["2026-10-27"], [sc(11, 1), sc(12, 1, "port_right")]), [1]);
});

test("weekCoverage: สาขาที่ไม่มีจอ ถอยเป็นเช็กเป้าหมายอย่างเดียว", () => {
  const list = [
    m({ id: 1, hasLand: false, hasPort: true }), // ไม่สนแนวภาพ
    m({ id: 2, targetMode: "sites", siteIds: [9] }), // สาขาอื่น
    m({ id: 3, targetMode: "screens", screenIds: [11] }), // ไม่มีจอ ไม่นับ
  ];
  assert.deepEqual(weekCoverage(list, 1, ["2026-10-27"], []), [1]);
  assert.deepEqual(weekCoverage(list, 1, ["2026-10-27"], [sc(21, 2)]), [1]); // จอของสาขาอื่นไม่นับ
});

test("screenStatus: ประกาศด่วนมาก่อนทุกสถานะเมื่อจอยังส่งสัญญาณ (แม้นอกเวลาเปิด) · จอหลุดยังเป็นหลุด", () => {
  const base = { hours: HOURS, holidays: NO_HOL, needsBox: false, mediaCount: 3, inGuest: true, inBroadcast: true };
  const now = new Date("2026-10-27T05:00:00Z");
  const fresh = new Date(now.getTime() - 5 * 60_000);
  const stale = new Date(now.getTime() - (SCREEN_FRESH_MINUTES + 10) * 60_000);
  assert.equal(screenStatus({ ...base, now, lastSeenAt: fresh }), "alert");
  const night = new Date("2026-10-27T13:00:00Z"); // 20:00 ไทย
  assert.equal(screenStatus({ ...base, now: night, lastSeenAt: new Date(night.getTime() - 60_000) }), "alert");
  assert.equal(screenStatus({ ...base, now, lastSeenAt: stale }), "down");
});
