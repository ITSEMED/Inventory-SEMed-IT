import { test } from "node:test";
import assert from "node:assert/strict";
import { addPlay, addSpan, capSpan, mergeTally, playStatCutoff, tallyRows, thHourParts, trimTally, type Tally } from "./play-tally.pure";

// เวลาไทย = UTC+7 · 2026-10-28T03:00Z = 10:00 ไทย
const th = (hhmmss: string, day = "2026-10-28") => Date.parse(`${day}T${hhmmss}+07:00`);

test("thHourParts: 2026-10-27T17:30Z = วันที่ 2026-10-28 ชั่วโมง 0 (ไทย)", () => {
  assert.deepEqual(thHourParts(Date.parse("2026-10-27T17:30:00Z")), { day: "2026-10-28", hour: 0 });
});

test("addSpan แบ่งข้ามชั่วโมง: 09:59:30–10:00:45 → ชั่วโมง 9 = 30 วิ ชั่วโมง 10 = 45 วิ", () => {
  const t = addSpan({}, "media", 5, th("09:59:30"), th("10:00:45"));
  assert.equal(t["2026-10-28|9|media|5"].sec, 30);
  assert.equal(t["2026-10-28|10|media|5"].sec, 45);
  assert.equal(t["2026-10-28|10|media|5"].plays, 0);
});

test("addSpan ข้ามเที่ยงคืนไทย → 2 วัน", () => {
  const t = addSpan({}, "idle", 0, th("23:59:50", "2026-10-28"), th("00:00:20", "2026-10-29"));
  assert.equal(t["2026-10-28|23|idle|0"].sec, 10);
  assert.equal(t["2026-10-29|0|idle|0"].sec, 20);
});

test("addSpan ช่วงย้อนกลับหรือยาวศูนย์ = ไม่บวกอะไร", () => {
  assert.deepEqual(addSpan({}, "media", 1, th("10:00:10"), th("10:00:00")), {});
});

test("addPlay นับครั้งในชั่วโมงที่จบ", () => {
  const t = addPlay(addPlay({}, "bcast", 3, th("11:05:00")), "bcast", 3, th("11:59:59"));
  assert.equal(t["2026-10-28|11|bcast|3"].plays, 2);
  assert.equal(t["2026-10-28|11|bcast|3"].sec, 0);
});

test("capSpan: ห่าง 40 วิ = นับถึงตอนนี้ · ห่าง 10 นาที (หลับ) = นับแค่ 30 วิ", () => {
  const last = th("10:00:00");
  assert.equal(capSpan(last, last + 40_000), last + 40_000);
  assert.equal(capSpan(last, last + 600_000), last + 30_000);
  assert.equal(capSpan(last, last - 5_000), last); // นาฬิกาถอยหลัง = ไม่นับ
});

test("trimTally ทิ้งวันที่เก่าที่สุดก่อนเมื่อเกิน maxKeys", () => {
  let t: Tally = {};
  t = addSpan(t, "media", 1, th("10:00:00", "2026-10-26"), th("10:00:05", "2026-10-26"));
  t = addSpan(t, "media", 1, th("10:00:00", "2026-10-27"), th("10:00:05", "2026-10-27"));
  t = addSpan(t, "media", 1, th("10:00:00", "2026-10-28"), th("10:00:05", "2026-10-28"));
  const r = trimTally(t, 2);
  assert.deepEqual(Object.keys(r).sort(), ["2026-10-27|10|media|1", "2026-10-28|10|media|1"]);
});

test("tallyRows ปัดวินาทีและข้ามแถวศูนย์", () => {
  const t: Tally = { "2026-10-28|10|media|1": { plays: 1, sec: 9.6 }, "2026-10-28|10|media|2": { plays: 0, sec: 0.2 } };
  assert.deepEqual(tallyRows(t), [{ day: "2026-10-28", hour: 10, kind: "media", ref: 1, plays: 1, sec: 10 }]);
});

test("mergeTally บวกคีย์ซ้ำ", () => {
  const a: Tally = { "2026-10-28|10|media|1": { plays: 1, sec: 10 } };
  const b: Tally = { "2026-10-28|10|media|1": { plays: 2, sec: 5 }, "2026-10-28|11|idle|0": { plays: 0, sec: 60 } };
  assert.deepEqual(mergeTally(a, b), { "2026-10-28|10|media|1": { plays: 3, sec: 15 }, "2026-10-28|11|idle|0": { plays: 0, sec: 60 } });
});

test("playStatCutoff = วันที่ 1 ของเดือนเมื่อ 13 เดือนก่อน (เวลาไทย)", () => {
  assert.equal(playStatCutoff(Date.parse("2026-10-28T03:00:00Z")), "2025-09-01");
  assert.equal(playStatCutoff(Date.parse("2026-01-05T03:00:00Z")), "2024-12-01");
  assert.equal(playStatCutoff(Date.parse("2026-10-31T18:00:00Z")), "2025-10-01"); // 1 พ.ย. 01:00 ไทย
});
