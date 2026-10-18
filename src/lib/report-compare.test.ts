import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRange } from "./report-range";
import { compareDelta, previousRange } from "./report-compare";

// 18 ต.ค. 2569 10:00 น. เวลาไทย
const NOW = new Date("2026-10-18T03:00:00Z");

test("งวดก่อนยาวเท่ากัน: เดือนนี้ถึงวันที่ 18 → เดือนก่อน 1–18", () => {
  const p = previousRange(resolveRange({ period: "month" }, NOW));
  assert.equal(p.label, "1 ก.ย. 2569 – 18 ก.ย. 2569");
  assert.equal(p.word, "เดือนก่อน");
});

test("ปีนี้ / ปีงบ / ไตรมาส ย้อน 12 / 12 / 3 เดือน", () => {
  assert.equal(previousRange(resolveRange({ period: "year" }, NOW)).label, "1 ม.ค. 2568 – 18 ต.ค. 2568");
  assert.equal(previousRange(resolveRange({ period: "fiscal" }, NOW)).label, "1 ต.ค. 2568 – 18 ต.ค. 2568");
  assert.equal(previousRange(resolveRange({ period: "quarter" }, NOW)).label, "1 ก.ค. 2569 – 18 ก.ค. 2569");
});

test("วันที่ที่ไม่มีในเดือนก่อน หนีบเป็นวันสุดท้าย (31 มี.ค. → 28 ก.พ.)", () => {
  const p = previousRange(resolveRange({ period: "month" }, new Date("2027-03-31T03:00:00Z")));
  assert.equal(p.label, "1 ก.พ. 2570 – 28 ก.พ. 2570");
});

test("กำหนดเอง / สัปดาห์ / วันนี้: ช่วงก่อนหน้าความยาวเท่ากันต่อท้ายพอดี", () => {
  assert.equal(previousRange(resolveRange({ period: "custom", from: "2026-10-11", to: "2026-10-17" }, NOW)).label, "4 ต.ค. 2569 – 10 ต.ค. 2569");
  assert.equal(previousRange(resolveRange({ period: "today" }, NOW)).label, "17 ต.ค. 2569");
});

test("ข้อความเทียบ: ทิศที่ดี · งวดก่อนว่าง · เท่าเดิม · % เป็นจุด", () => {
  assert.deepEqual(compareDelta(48200, 30300, { word: "เดือนก่อน", higherIsGood: false }), { delta: "▲ 17,900 (+59%) จากเดือนก่อน", deltaTone: "bad" });
  assert.deepEqual(compareDelta(90, 80, { word: "ปีก่อน", higherIsGood: true, percentPoints: true }), { delta: "▲ 10 จุด จากปีก่อน", deltaTone: "good" });
  assert.deepEqual(compareDelta(935, 786, { word: "ปีก่อน" }), { delta: "▲ 149 (+19%) จากปีก่อน" });
  assert.deepEqual(compareDelta(18389, 0, { word: "ปีก่อน", higherIsGood: false }), { delta: "ปีก่อนยังไม่มีข้อมูล" });
  assert.deepEqual(compareDelta(5, null, { word: "ปีก่อน" }), { delta: "ปีก่อนยังไม่มีข้อมูล" });
  assert.deepEqual(compareDelta(0, 0, { word: "เดือนก่อน" }), { delta: "เท่ากับเดือนก่อน" });
  assert.deepEqual(compareDelta(3, 5, { word: "เดือนก่อน", higherIsGood: false }), { delta: "▼ 2 (−40%) จากเดือนก่อน", deltaTone: "good" });
});
