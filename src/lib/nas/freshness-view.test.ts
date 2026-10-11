import { test } from "node:test";
import assert from "node:assert/strict";
import { buildNasFreshnessView } from "./freshness-view";

const NOW = Date.parse("2026-10-11T12:30:00Z"); // 19:30 น. เวลาไทย
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
const base = { lastCollectorError: null, lastMapError: null, diskCount: 5, volumeCount: 1 };
const states = (v: ReturnType<typeof buildNasFreshnessView>) => v.steps.map((s) => s.state).join(",");

test("freshness view: ข้อมูลสด — ทุกช่วงผ่าน ไม่มีสิ่งที่ต้องแก้ บอกรอบถัดไป", () => {
  const v = buildNasFreshnessView({ ...base, collectedAt: "2026-10-11T12:02:00Z", lastReportAt: ago(0.2) }, NOW);
  assert.deepEqual([v.level, v.pill, states(v), v.fix], ["fresh", "ข้อมูลสด", "ok,ok,ok", null]);
  assert.match(v.sub, /รอบถัดไปประมาณ 20:02 น\./);
  assert.match(v.steps[2].detail, /ดิสก์ 5 ลูก · 1 วอลุ่ม/);
});

test("freshness view: NAS ไม่เขียนไฟล์ใหม่ ตัวส่งยังทำงาน (เหตุจริง 8–11 ต.ค. 2569) — ติดที่ NAS", () => {
  const v = buildNasFreshnessView({ ...base, collectedAt: "2026-10-08T03:54:14Z", lastReportAt: ago(0.2) }, NOW);
  assert.deepEqual([v.level, v.pill, states(v), v.age], ["offline", "ขาดการติดต่อ", "bad,ok,ok", "3 วันก่อน"]);
  assert.match(v.when, /8 ต\.ค\. 2569/);
  assert.equal(v.fix?.[0], "ติดที่ NAS");
  assert.match(v.fix?.[1] ?? "", /Task Scheduler/);
});

test("freshness view: ล่าช้า 5 ชั่วโมงเพราะตัวส่งอ่านโฟลเดอร์แชร์ไม่ได้ — ติดที่ตัวส่ง สถานะของ NAS ไม่ทราบ", () => {
  const v = buildNasFreshnessView({ ...base, collectedAt: ago(5), lastReportAt: ago(0.2), lastCollectorError: "smb: win32 1326" }, NOW);
  assert.deepEqual([v.level, states(v), v.fix?.[0]], ["late", "idle,bad,ok", "ติดที่ตัวส่ง"]);
  assert.match(v.sub, /ขาดไป 5 รอบ/);
  assert.match(v.steps[1].detail, /smb: win32 1326/);
});

test("freshness view: อ่านโฟลเดอร์แชร์ไม่ได้ตั้งแต่รอบแรก ยังไม่ถึงเกณฑ์ล่าช้า — บอกว่าติดที่ตัวส่งเลย", () => {
  const v = buildNasFreshnessView({ ...base, collectedAt: ago(1.5), lastReportAt: ago(0.2), lastCollectorError: "smb: win32 1326" }, NOW);
  assert.deepEqual([v.level, states(v), v.fix?.[0]], ["fresh", "idle,bad,ok", "ติดที่ตัวส่ง"]);
});

test("freshness view: เครื่องตัวส่งดับ — NAS และเว็บไม่ทราบสถานะ", () => {
  const v = buildNasFreshnessView({ ...base, collectedAt: ago(27), lastReportAt: ago(26.8) }, NOW);
  assert.deepEqual([v.level, states(v), v.fix?.[0]], ["offline", "idle,bad,idle", "ติดที่ตัวส่ง"]);
  assert.match(v.steps[1].detail, /^เงียบตั้งแต่/);
});

test("freshness view: แปลงรายงานไม่ได้ — ช่วงเว็บไม่ผ่านแม้ข้อมูลชุดก่อนยังสด", () => {
  const v = buildNasFreshnessView({ ...base, collectedAt: ago(1), lastReportAt: ago(0.2), lastMapError: "ไม่พบ disks" }, NOW);
  assert.deepEqual([states(v), v.fix?.[0]], ["ok,ok,bad", "ติดที่เว็บ"]);
});

test("freshness view: ยังไม่เคยมีข้อมูล", () => {
  const v = buildNasFreshnessView({ ...base, collectedAt: null, lastReportAt: null, diskCount: 0, volumeCount: 0 }, NOW);
  assert.deepEqual([v.level, v.pill, v.age, states(v)], ["never", "ยังไม่มีข้อมูล", null, "idle,bad,idle"]);
  assert.equal(v.steps[1].detail, "ยังไม่เคยติดต่อเข้ามา");
});
