import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSignagePlaySpec, buildSignagePlayXlsx, buildSignageProofSpec } from "./signage-play-spec";
import type { MediaRow, ReportScreen, ScreenRow, StatRow } from "../signage/play-report.pure";

const H = { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] };
const screens: ReportScreen[] = [
  { id: 1, name: "ห้องรอตรวจ", siteId: 1, siteName: "รพ.", orientation: "land", hours: H },
  { id: 2, name: "หน้าลิฟต์", siteId: 1, siteName: "รพ.", orientation: "land", hours: H },
];
const m: MediaRow = {
  key: "media:1", kind: "media", refId: 1, name: "โปรตรวจสุขภาพ", typeLabel: "รูปนิ่ง", owner: "mkt@semed.co.th", thumbUrl: null,
  plays: 120, seconds: 1800, daysAired: 2, daysPlanned: 2, targetIds: [1, 2], playedIds: [1], status: "part",
  perScreen: [{ screenId: 1, plays: 120, seconds: 1800, inTarget: true }, { screenId: 2, plays: 0, seconds: 0, inTarget: true }],
  perDay: [{ day: "2026-10-26", plays: 70 }, { day: "2026-10-27", plays: 50 }],
};
const s: ScreenRow = {
  id: 2, name: "หน้าลิฟต์", siteName: "รพ.", onlineSecPerDay: null, expectedMinPerDay: 510, pct: null, plays: 0, status: "none",
  cells: {}, gaps: [{ day: "2026-10-26", from: "allday", to: null, kind: "down" }], perMedia: [],
};
const stats: StatRow[] = [
  { day: "2026-10-26", hour: 9, screenId: 1, kind: "media", refId: 1, plays: 70, seconds: 1050 },
  { day: "2026-10-27", hour: 9, screenId: 1, kind: "media", refId: 1, plays: 50, seconds: 750 },
];
const base = { stats, rangeLabel: "26 – 27 ต.ค. 2569", siteLabel: "ทุกสาขา", firstDay: "2026-10-26", media: [m], screens: [s], screenList: screens, generatedAt: "28 ต.ค. 2569 10:00" };

test("spec ต่อสื่อ: คอลัมน์และแถวตรงลำดับ แนวนอน", () => {
  const spec = buildSignagePlaySpec({ ...base, view: "media" });
  assert.equal(spec.page?.orientation, "landscape");
  assert.equal(spec.docSlug, "signage-play");
  assert.deepEqual(spec.table?.columns, ["สื่อ", "ชนิด", "ผู้ลง", "ครั้ง", "เวลาบนจอ", "วันที่ขึ้นจอ", "จอที่เล่นจริง", "สถานะ"]);
  assert.deepEqual(spec.table?.rows[0], ["โปรตรวจสุขภาพ", "รูปนิ่ง", "mkt@semed.co.th", "120", "30 นาที", "2/2", "1/2", "ขาดบางจอ"]);
  assert.ok(spec.filterSummary?.includes("26 – 27 ต.ค. 2569"));
});

test("spec ต่อจอ: pct null แสดง — · ช่วงผิดปกติเป็นข้อความ", () => {
  const spec = buildSignagePlaySpec({ ...base, view: "screen" });
  assert.deepEqual(spec.table?.columns, ["จอ", "สาขา", "ออนไลน์/วัน (ชม.)", "ควรเปิด/วัน (ชม.)", "% ของเวลาเปิด", "ครั้ง", "สถานะ", "ช่วงผิดปกติ"]);
  assert.deepEqual(spec.table?.rows[0], ["หน้าลิฟต์", "รพ.", "—", "8.5", "—", "0", "ไม่ส่งยอดเลย", "26 ต.ค. ทั้งวัน ไม่ส่งสัญญาณ"]);
});

test("ใบยืนยัน: ตารางรายจอรวมจอเป้าหมายที่ไม่ได้เล่น (0) · ตารางรายวัน · ผู้ออกรายงาน · มีโลโก้", () => {
  const spec = buildSignageProofSpec({ row: m, screens, rangeLabel: base.rangeLabel, preparedBy: "สมชาย ใจดี", generatedAt: base.generatedAt });
  assert.equal(spec.logo, true);
  assert.equal(spec.docSlug, "signage-proof");
  assert.deepEqual(spec.preparedBy, { name: "สมชาย ใจดี" });
  const [byScreen, byDay] = spec.tables ?? [];
  assert.deepEqual(byScreen.rows, [["รพ.", "ห้องรอตรวจ", "120", "30 นาที", "เป้าหมาย"], ["รพ.", "หน้าลิฟต์", "0", "0 นาที", "เป้าหมาย — ไม่ได้เล่น"]]);
  assert.deepEqual(byDay.rows, [["26 ต.ค.", "70"], ["27 ต.ค.", "50"]]);
});

test("Excel: 3 ชีต ชื่อไม่เกิน 31 ตัว มีแถวหัวตาราง", () => {
  const sheets = buildSignagePlayXlsx({ ...base, view: "media" });
  assert.equal(sheets.length, 3);
  for (const sh of sheets) {
    assert.ok(sh.name.length <= 31, sh.name);
    assert.ok((sh.headerFillRows ?? []).length >= 1);
  }
  // ชีต 2 = สื่อ × จอ × วัน จากยอดดิบ (นาทีปัดเป็นจำนวนเต็ม)
  assert.deepEqual(sheets[1].rows.slice(1), [
    ["โปรตรวจสุขภาพ", "รพ.", "ห้องรอตรวจ", "2026-10-26", 70, 18],
    ["โปรตรวจสุขภาพ", "รพ.", "ห้องรอตรวจ", "2026-10-27", 50, 13],
  ]);
});

test("ไม่มีอักขระ checkbox/checkmark ในทุก spec (ฟอนต์ PDF ไม่มีกลีฟ)", () => {
  const all = JSON.stringify([buildSignagePlaySpec({ ...base, view: "media" }), buildSignagePlaySpec({ ...base, view: "screen" }), buildSignageProofSpec({ row: m, screens, rangeLabel: "x", preparedBy: "y", generatedAt: "z" })]);
  assert.ok(!/[☑☒✓✗✔✘]/.test(all));
});
