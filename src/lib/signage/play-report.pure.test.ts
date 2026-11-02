import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type ReportMedia, type ReportScreen, type StatRow,
  expectedMinutes, listDays, mediaReport, missingMediaName, resolveRange, screenReport,
} from "./play-report.pure";
import type { MediaLite } from "./signage.pure";

test("resolveRange: กำหนดเองได้ไม่เกิน 92 วัน เกินแล้วกลับค่าเริ่มต้น", () => {
  assert.deepEqual(resolveRange("2026-08-01..2026-10-31", "2026-11-02"), { from: "2026-08-01", to: "2026-10-31" });
  assert.notEqual(resolveRange("2026-07-31..2026-10-31", "2026-11-02").from, "2026-07-31");
});

const H = { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] }; // จ.–ส.
const scr = (id: number, siteId = 1, o: ReportScreen["orientation"] = "land"): ReportScreen => ({ id, name: `จอ ${id}`, siteId, siteName: "รพ.", orientation: o, hours: H });
const lite = (id: number, o: Partial<MediaLite> = {}): MediaLite => ({
  id, kind: "file", hasLand: true, hasPort: true, startsOn: "2026-10-20", endsOn: null, targetMode: "all", siteIds: [], screenIds: [], sortOrder: 0, ...o,
});
const med = (id: number, o: Partial<MediaLite> = {}): ReportMedia => {
  const l = lite(id, o);
  return { key: `media:${id}`, kind: "media", refId: id, name: `สื่อ ${id}`, typeLabel: "รูป", owner: null, thumbUrl: null, startsOn: l.startsOn, endsOn: l.endsOn, lite: l, bcTargets: null };
};
const st = (o: Partial<StatRow>): StatRow => ({ day: "2026-10-26", hour: 9, screenId: 1, kind: "media", refId: 1, plays: 10, seconds: 600, ...o });
const R = { from: "2026-10-26", to: "2026-10-27" }; // จ.–อ.
const NOW = Date.parse("2026-10-28T03:00:00Z"); // พ. 10:00 ไทย (หลังช่วงรายงาน)

test("expectedMinutes: เปิด 07:30 ชั่วโมง 7 = 30 นาที · ชั่วโมง 8 = 60 · ชั่วโมง 16 = 0", () => {
  assert.equal(expectedMinutes(H, "2026-10-26", 7, new Set()), 30);
  assert.equal(expectedMinutes(H, "2026-10-26", 8, new Set()), 60);
  assert.equal(expectedMinutes(H, "2026-10-26", 16, new Set()), 0);
});

test("expectedMinutes: วันหยุดองค์กร = 0 · วันอาทิตย์ (ไม่อยู่ใน days) = 0", () => {
  assert.equal(expectedMinutes(H, "2026-10-26", 9, new Set(["2026-10-26"])), 0);
  assert.equal(expectedMinutes(H, "2026-10-25", 9, new Set()), 0);
});

test("listDays / resolveRange: 7 · 14 · เดือนนี้ · เดือนก่อน · กำหนดเอง · กำหนดเองผิด = 14 วัน", () => {
  assert.deepEqual(listDays({ from: "2026-10-30", to: "2026-11-01" }), ["2026-10-30", "2026-10-31", "2026-11-01"]);
  assert.deepEqual(resolveRange("7", "2026-10-28"), { from: "2026-10-22", to: "2026-10-28" });
  assert.deepEqual(resolveRange("14", "2026-10-28"), { from: "2026-10-15", to: "2026-10-28" });
  assert.deepEqual(resolveRange("m", "2026-10-28"), { from: "2026-10-01", to: "2026-10-28" });
  assert.deepEqual(resolveRange("pm", "2026-01-05"), { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(resolveRange("2026-10-01..2026-10-07", "2026-10-28"), { from: "2026-10-01", to: "2026-10-07" });
  assert.deepEqual(resolveRange("2026-10-07..2026-10-01", "2026-10-28"), { from: "2026-10-15", to: "2026-10-28" });
  assert.deepEqual(resolveRange("ขยะ", "2026-10-28"), { from: "2026-10-15", to: "2026-10-28" });
});

test("mediaReport สถานะ: เล่นครบทุกจอเป้าหมาย = ok · ขาดบางจอ = part · ไม่ได้เล่นเลย = none", () => {
  const screens = [scr(1), scr(2)];
  const rows = mediaReport({
    stats: [st({ refId: 1, screenId: 1 }), st({ refId: 1, screenId: 2 }), st({ refId: 2, screenId: 1, plays: 3, seconds: 30 })],
    media: [med(1), med(2), med(3)], screens, range: R,
  });
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(by["media:1"].status, "ok");
  assert.equal(by["media:2"].status, "part");
  assert.deepEqual(by["media:2"].perScreen.map((p) => [p.screenId, p.plays, p.inTarget]), [[1, 3, true], [2, 0, true]]);
  assert.equal(by["media:3"].status, "none");
  assert.equal(by["media:1"].daysPlanned, 2);
  assert.equal(by["media:1"].daysAired, 1);
  assert.deepEqual(rows.map((r) => r.key), ["media:1", "media:2", "media:3"]); // เรียงครั้งมากไปน้อย
});

test("mediaReport: จอนอกเป้าหมายที่มียอด อยู่ใน perScreen (inTarget=false) และไม่ทำให้สถานะดีขึ้น", () => {
  const rows = mediaReport({
    stats: [st({ refId: 1, screenId: 2 })],
    media: [med(1, { targetMode: "screens", screenIds: [1] })], screens: [scr(1), scr(2)], range: R,
  });
  assert.equal(rows[0].status, "part");
  assert.deepEqual(rows[0].perScreen.map((p) => [p.screenId, p.inTarget]), [[1, true], [2, false]]);
  assert.deepEqual(rows[0].playedIds, [2]);
});

test("mediaReport: สื่อนอกช่วงวันฉายแต่มียอด (ส่งช้า) = ok · สื่อที่ลบถาวรแล้วได้ชื่อ missingMediaName", () => {
  const rows = mediaReport({ stats: [st({ refId: 99, screenId: 1 }), st({ kind: "bcast", refId: 7, screenId: 1, plays: 1 })], media: [], screens: [scr(1)], range: R });
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(by["media:99"].name, missingMediaName("media", 99));
  assert.equal(by["media:99"].status, "ok");
  assert.equal(by["bcast:7"].name, "ประกาศที่ลบแล้ว #7");
});

test("mediaReport: ไฟล์แนวนอนอย่างเดียว จอแนวตั้งไม่นับเป็นเป้าหมาย", () => {
  const rows = mediaReport({ stats: [st({ refId: 1 })], media: [med(1, { hasPort: false })], screens: [scr(1), scr(2, 1, "port_right")], range: R });
  assert.deepEqual(rows[0].targetIds, [1]);
  assert.equal(rows[0].status, "ok");
});

test("screenReport ตารางสี: down · closed · idle · l1 · l2 · l3", () => {
  const stats = [
    st({ hour: 9, seconds: 600 }), // 10 นาที → l1
    st({ hour: 10, seconds: 1800 }), // 30 นาที → l2
    st({ hour: 11, seconds: 3000 }), // 50 นาที → l3
    st({ hour: 12, kind: "idle", refId: 0, plays: 0, seconds: 3000 }), st({ hour: 12, seconds: 300 }), // idle ≥ media → idle
  ];
  const [r] = screenReport({ stats, screens: [scr(1)], range: R, holidays: [], nowMs: NOW });
  const c = r.cells["2026-10-26"];
  assert.equal(c[9], "l1"); assert.equal(c[10], "l2"); assert.equal(c[11], "l3"); assert.equal(c[12], "idle");
  assert.equal(c[8], "down"); // ควรเปิดแต่ไม่มียอด
  assert.equal(c[20], "closed"); // นอกเวลา
  assert.equal(r.cells["2026-10-27"][9], "down");
});

test("screenReport ช่วงผิดปกติ: รวมชั่วโมงติดกัน ขอบใช้เวลาเปิดจริง · วันที่ไม่ส่งเลย = ทั้งวัน", () => {
  // 26 ต.ค. มียอด 10:00–16:00 → 07:30–10:00 ไม่ส่งสัญญาณ · 27 ต.ค. ไม่มีเลย
  const stats = [10, 11, 12, 13, 14, 15].map((h) => st({ hour: h, seconds: 3600 }));
  const [r] = screenReport({ stats, screens: [scr(1)], range: R, holidays: [], nowMs: NOW });
  assert.deepEqual(r.gaps, [
    { day: "2026-10-26", from: "07:30", to: "10:00", kind: "down" },
    { day: "2026-10-27", from: "allday", to: null, kind: "down" },
  ]);
  assert.equal(r.status, "part");
});

test("screenReport: ชั่วโมงที่ยังไม่จบ (ภายใน 10 นาทีก่อนตอนนี้) ไม่เป็น down", () => {
  const now = Date.parse("2026-10-26T03:05:00Z"); // 10:05 ไทย
  const [r] = screenReport({ stats: [st({ hour: 8, seconds: 3600 })], screens: [scr(1)], range: { from: "2026-10-26", to: "2026-10-26" }, holidays: [], nowMs: now });
  const c = r.cells["2026-10-26"];
  assert.equal(c[7], "down"); // 07:30–08:00 จบไปนานแล้ว ไม่มียอด
  assert.equal(c[8], "l3");
  assert.equal(c[9], "closed"); // จบ 10:00 ตอนนี้ 10:05 — ยอดยังมาไม่ถึง ยังไม่ตัดสิน
  assert.equal(c[10], "closed"); // ชั่วโมงปัจจุบัน
  assert.deepEqual(r.gaps, [{ day: "2026-10-26", from: "07:30", to: "08:00", kind: "down" }]);
});

test("screenReport: pct = null เมื่อช่วงทั้งหมดไม่มีเวลาที่ควรเปิด (วันหยุด) · ไม่มียอดเลย = none", () => {
  const [r] = screenReport({ stats: [], screens: [scr(1)], range: { from: "2026-10-25", to: "2026-10-25" }, holidays: [], nowMs: NOW });
  assert.equal(r.pct, null);
  assert.equal(r.status, "none");
  assert.deepEqual(r.gaps, []);
});

test("screenReport: pct และออนไลน์ต่อวัน · ไม่มีช่วงผิดปกติ + ≥90% = ok", () => {
  const hours = [7, 8, 9, 10, 11, 12, 13, 14, 15];
  const stats = ["2026-10-26", "2026-10-27"].flatMap((d) => hours.map((h) => st({ day: d, hour: h, seconds: h === 7 ? 1800 : 3600 })));
  const [r] = screenReport({ stats, screens: [scr(1)], range: R, holidays: [], nowMs: NOW });
  assert.equal(r.pct, 1);
  assert.equal(r.expectedMinPerDay, 510);
  assert.equal(r.onlineSecPerDay, 510 * 60);
  assert.equal(r.status, "ok");
  assert.equal(r.plays, 180);
});

test("mediaReport: วันก่อนเริ่มเก็บข้อมูล (dataFrom) ไม่นับเป็นวันที่ตั้งไว้", () => {
  const rows = mediaReport({ stats: [st({ day: "2026-10-27", refId: 1 })], media: [med(1)], screens: [scr(1)], range: R, dataFrom: "2026-10-27" });
  assert.equal(rows[0].daysPlanned, 1);
  assert.equal(rows[0].daysAired, 1);
  assert.deepEqual(rows[0].perDay.map((p) => p.day), ["2026-10-27"]);
});

test("mediaReport: สื่อที่ไม่มีจอเป้าหมายในรายงาน (เช่น กรองสาขาอื่น) และไม่มียอด ไม่อยู่ในรายงาน", () => {
  const rows = mediaReport({ stats: [], media: [med(1, { targetMode: "sites", siteIds: [9] })], screens: [scr(1)], range: R });
  assert.deepEqual(rows, []);
});

test("screenReport: วันก่อนเริ่มเก็บข้อมูลไม่เป็น down ไม่นับเวลาที่ควรเปิด และไม่มีช่วงผิดปกติ", () => {
  const hours = [7, 8, 9, 10, 11, 12, 13, 14, 15];
  const stats = hours.map((h) => st({ day: "2026-10-27", hour: h, seconds: h === 7 ? 1800 : 3600 }));
  const [r] = screenReport({ stats, screens: [scr(1)], range: R, holidays: [], nowMs: NOW, dataFrom: "2026-10-27" });
  assert.equal(r.cells["2026-10-26"][9], "closed");
  assert.deepEqual(r.gaps, []);
  assert.equal(r.pct, 1);
  assert.equal(r.status, "ok");
  assert.equal(r.expectedMinPerDay, 510); // หารเฉพาะวันที่มีข้อมูลแล้ว
});

test("screenReport: วันแรกที่มีข้อมูลแยกต่อจอ — จอใหม่ไม่ถูกนับว่าขาดช่วงก่อนเริ่มใช้", () => {
  const range = { from: "2026-10-05", to: "2026-10-07" }; // จ.–พ.
  const nowMs = Date.parse("2026-10-08T12:00:00+07:00");
  const rows = screenReport({ stats: [], screens: [scr(1), scr(2)], range, holidays: [], nowMs, dataFrom: "2026-10-05", firstByScreen: { 1: "2026-10-05", 2: "2026-10-07" } });
  const down = (r: (typeof rows)[number], d: string) => r.cells[d].includes("down");
  assert.equal(down(rows[0], "2026-10-05"), true);
  assert.equal(down(rows[1], "2026-10-05"), false);
  assert.equal(down(rows[1], "2026-10-07"), true);
});
