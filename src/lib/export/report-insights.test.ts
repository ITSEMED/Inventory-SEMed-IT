import { test } from "node:test";
import assert from "node:assert/strict";
import { meanMedianSkewInsight, pendingShareInsight, scoreThresholdInsight, topOutlierInsight, thresholdCountInsight } from "./report-insights";

test("meanMedianSkewInsight: mean > median×2 → เตือน", () => {
  const insights = meanMedianSkewInsight(10, 4);
  assert.equal(insights.length, 1);
  assert.equal(insights[0].tone, "warn");
  assert.match(insights[0].text, /ค้างนานผิดปกติ/);
});

test("meanMedianSkewInsight: mean <= median×2 → ไม่เตือน (ระบบปกติ)", () => {
  assert.deepEqual(meanMedianSkewInsight(7, 4), []);
});

test("meanMedianSkewInsight: mean/median เป็น null (ยังไม่มีข้อมูลปิดงาน) → ไม่มี insight ไม่ throw", () => {
  assert.deepEqual(meanMedianSkewInsight(null, null), []);
  assert.deepEqual(meanMedianSkewInsight(10, null), []);
});

test("meanMedianSkewInsight: median <= 0 ไม่หารด้วยศูนย์", () => {
  assert.deepEqual(meanMedianSkewInsight(10, 0), []);
});

test("pendingShareInsight: ต่ำกว่า warnPct ไม่ต้องเตือน", () => {
  assert.deepEqual(pendingShareInsight(5, 100, { subject: "รายการ" }), []);
});

test("pendingShareInsight: เกิน warnPct แต่ไม่ถึง criticalPct → warn", () => {
  const out = pendingShareInsight(30, 100, { subject: "รายการ" });
  assert.equal(out[0].tone, "warn");
});

test("pendingShareInsight: เกิน criticalPct → critical", () => {
  const out = pendingShareInsight(60, 100, { subject: "รายการ" });
  assert.equal(out[0].tone, "critical");
});

test("pendingShareInsight: totalCount 0 ไม่หารด้วยศูนย์", () => {
  assert.deepEqual(pendingShareInsight(0, 0, { subject: "รายการ" }), []);
});

test("scoreThresholdInsight: คะแนนดี → ok", () => {
  const out = scoreThresholdInsight(90, { subject: "Health Score" });
  assert.equal(out[0].tone, "ok");
});

test("scoreThresholdInsight: ต่ำกว่า warnBelow แต่ไม่ถึง criticalBelow → warn", () => {
  const out = scoreThresholdInsight(70, { subject: "Health Score" });
  assert.equal(out[0].tone, "warn");
});

test("scoreThresholdInsight: ต่ำกว่า criticalBelow → critical", () => {
  const out = scoreThresholdInsight(40, { subject: "Health Score" });
  assert.equal(out[0].tone, "critical");
});

test("topOutlierInsight: รายการเดียวไม่มีอะไรให้เทียบ → ไม่มี insight", () => {
  assert.deepEqual(topOutlierInsight([{ name: "a", value: 10 }], { subject: "ร้าน" }), []);
});

test("topOutlierInsight: ตัวสูงสุดใกล้เคียงค่าเฉลี่ย (ไม่ใช่ outlier) → ไม่เตือน", () => {
  const out = topOutlierInsight([{ name: "a", value: 10 }, { name: "b", value: 9 }], { subject: "ร้าน" });
  assert.deepEqual(out, []);
});

test("topOutlierInsight: ตัวสูงสุดเกิน minRatioToAvg → เตือนพร้อมชื่อ", () => {
  const out = topOutlierInsight([{ name: "ร้าน A", value: 20 }, { name: "ร้าน B", value: 5 }], { subject: "ค่าซ่อม", unit: "บาท" });
  assert.equal(out.length, 1);
  assert.match(out[0].text, /ร้าน A/);
});

test("topOutlierInsight: ไม่เติมคำว่าสูงสุดซ้ำกับที่ subject บอกไว้แล้ว", () => {
  const out = topOutlierInsight([{ name: "UPS", value: 20 }, { name: "จอ", value: 5 }], { subject: "หมวดที่มีค่าซ่อมสูงสุด", unit: "บาท" });
  assert.ok(out[0].text.startsWith("หมวดที่มีค่าซ่อมสูงสุดคือ \"UPS\" (20 บาท)"), out[0].text);
});

test("thresholdCountInsight: ต่ำกว่าเกณฑ์ → ไม่เตือน", () => {
  assert.deepEqual(thresholdCountInsight(2, 3, { subject: "ซ่อม" }), []);
});

test("thresholdCountInsight: ถึงเกณฑ์พอดี → เตือน", () => {
  const out = thresholdCountInsight(3, 3, { subject: "ซ่อม" });
  assert.equal(out[0].tone, "warn");
  assert.match(out[0].text, /3 ครั้ง/);
});

test("topOutlierInsight: ค่าทศนิยมยาวถูกปัดเหลือ 1 ตำแหน่ง (เดิมพิมพ์ 19.081635219907405 วัน ใน PDF MTTR)", () => {
  const [i] = topOutlierInsight([{ name: "Advice", value: 19.081635219907405 }, { name: "x", value: 4.2 }, { name: "y", value: 4 }], { subject: "ร้าน", unit: "วัน" });
  assert.ok(i.text.includes("(19.1 วัน)"), i.text);
});
