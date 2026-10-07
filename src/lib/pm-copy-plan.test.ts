import { test } from "node:test";
import assert from "node:assert/strict";
import { cycleStepLabel, planPmCopy, suggestNextDate } from "./pm-copy-plan";

const src = (key: number, assetId: number | null, assetStatus: string | null = "active", deviceName = `เครื่อง ${key}`) => ({ key, deviceName, assetId, assetStatus });

test("เครื่องปกติ + งานพื้นที่ (ไม่ผูกอุปกรณ์) สร้างได้", () => {
  const r = planPmCopy([src(1, 10), src(2, null, null, "ห้อง Server")], new Map());
  assert.deepEqual(r.create.map((c) => c.key), [1, 2]);
  assert.equal(r.skipped.length, 0);
});

test("ข้ามเครื่องปลดระวาง/สูญหาย พร้อมเหตุผล", () => {
  const r = planPmCopy([src(1, 10, "retired"), src(2, 11, "lost"), src(3, 12, "spare")], new Map());
  assert.deepEqual(r.create.map((c) => c.key), [3]);
  assert.deepEqual(r.skipped.map((s) => s.reason), ["ปลดระวางแล้ว", "สูญหาย"]);
});

test("ข้ามเครื่องที่มีแผน PM ค้างอยู่ และบอกเลข PM", () => {
  const r = planPmCopy([src(1, 10), src(2, 11)], new Map([[10, "PM-0042"]]));
  assert.deepEqual(r.create.map((c) => c.key), [2]);
  assert.equal(r.skipped[0].reason, "มีแผน PM ค้างอยู่แล้ว (PM-0042)");
});

test("เครื่องซ้ำในรอบเดิม สร้างแค่ใบเดียว", () => {
  const r = planPmCopy([src(1, 10), src(2, 10)], new Map());
  assert.deepEqual(r.create.map((c) => c.key), [1]);
  assert.equal(r.skipped[0].reason, "เครื่องซ้ำในรอบเดียวกัน");
});

test("suggestNextDate: ตามรอบของแม่แบบ", () => {
  const d = new Date("2026-03-15T00:00:00Z");
  assert.equal(suggestNextDate(d, "monthly"), "2026-04-15");
  assert.equal(suggestNextDate(d, "quarterly"), "2026-06-15");
  assert.equal(suggestNextDate(d, "yearly"), "2027-03-15");
  assert.equal(suggestNextDate(d, null), "2027-03-15");
});

test("suggestNextDate: ปัดวันที่เกินเดือนปลายทาง + ข้ามปี", () => {
  assert.equal(suggestNextDate(new Date("2026-01-31T00:00:00Z"), "monthly"), "2026-02-28");
  assert.equal(suggestNextDate(new Date("2028-01-31T00:00:00Z"), "monthly"), "2028-02-29");
  assert.equal(suggestNextDate(new Date("2026-11-30T00:00:00Z"), "quarterly"), "2027-02-28");
  assert.equal(suggestNextDate(new Date("2024-02-29T00:00:00Z"), "yearly"), "2025-02-28");
});

test("cycleStepLabel: ระยะตรงกับที่ suggestNextDate เลื่อนจริง", () => {
  assert.equal(cycleStepLabel("monthly"), "+1 เดือน (รายเดือน)");
  assert.equal(cycleStepLabel("quarterly"), "+3 เดือน (รายไตรมาส)");
  assert.equal(cycleStepLabel("yearly"), "+1 ปี (รายปี)");
  // รายครั้ง และงานที่ไม่ได้สร้างจากแม่แบบ เลื่อน 1 ปีเหมือนกัน แต่ไม่ใช่รอบ "รายปี" ของแม่แบบ
  assert.equal(cycleStepLabel("adhoc"), "+1 ปี");
  assert.equal(cycleStepLabel(null), "+1 ปี");
});
