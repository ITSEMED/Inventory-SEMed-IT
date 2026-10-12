import { test } from "node:test";
import assert from "node:assert/strict";
import { computeComparison, DEFAULT_WEIGHTS, type QuoteInput } from "./price-compare.pure";
import {
  buildVendorSuggestions, byRank, cheapestNet, filterHistory, filterVendorSuggestions, findVendorSuggestion, latestHistoryFor,
  priceLadder, scoreParts, sheetStep, type QuoteHistoryLine,
} from "./price-compare-view.pure";

const items = [{ id: 1, quantity: 2 }, { id: 2, quantity: 1 }];
const quote = (id: number, name: string, p1: number | null, p2: number | null): QuoteInput => ({
  id, vendorName: name, vatMode: "inclusive", vatRate: 7, discount: 0, otherCharges: 0, netOverride: null,
  deliveryDays: 3, warrantyMonths: 12, qualityScore: 80, sortOrder: id,
  lines: [{ itemId: 1, unitPrice: p1, notOffered: false }, { itemId: 2, unitPrice: p2, notOffered: false }],
});

test("sheetStep: ไล่ตามสิ่งที่ใบยังขาด", () => {
  assert.equal(sheetStep({ itemCount: 0, rankedCount: 0, locked: false }), 1);
  assert.equal(sheetStep({ itemCount: 2, rankedCount: 0, locked: false }), 2);
  assert.equal(sheetStep({ itemCount: 2, rankedCount: 1, locked: false }), 3);
  assert.equal(sheetStep({ itemCount: 2, rankedCount: 1, locked: true }), 4);
});

const mixed = computeComparison(items, [quote(1, "แพง", 200, 100), quote(2, "ไม่ครบ", 50, null), quote(3, "ถูก", 100, 100)], DEFAULT_WEIGHTS);

test("byRank: ร้านที่ไม่ถูกจัดอันดับอยู่ท้าย", () => {
  assert.deepEqual(byRank(mixed.quotes).map((q) => q.vendorName), ["ถูก", "แพง", "ไม่ครบ"]);
});

test("scoreParts: ส่วนของแต่ละเกณฑ์รวมกันเท่ากับคะแนนรวม", () => {
  const ranked = mixed.quotes.filter((x) => x.scores);
  assert.equal(ranked.length, 2);
  for (const q of ranked) {
    const sum = scoreParts(q.scores!, DEFAULT_WEIGHTS).reduce((a, p) => a + p.points, 0);
    assert.ok(Math.abs(sum - q.total!) < 1e-6);
  }
});

test("cheapestNet: ไม่นับร้านที่กรอกไม่ครบ", () => {
  assert.equal(cheapestNet(mixed), 300);
  assert.equal(cheapestNet(computeComparison(items, [quote(2, "ไม่ครบ", 50, null)], DEFAULT_WEIGHTS)), null);
});

test("priceLadder: ต้องมีร้านที่มียอดครบอย่างน้อย 2 ร้าน", () => {
  assert.equal(priceLadder(computeComparison(items, [quote(1, "ก", 100, 100), quote(2, "ข", 50, null)], DEFAULT_WEIGHTS), null), null);
});

test("priceLadder: ซ้ายสุดคือถูกสุด และเน้นร้านอันดับ 1 เมื่อยังไม่เลือก", () => {
  const result = computeComparison(items, [quote(1, "แพง", 200, 100), quote(2, "กลาง", 150, 100), quote(3, "ถูก", 100, 100)], DEFAULT_WEIGHTS);
  const l = priceLadder(result, null)!;
  assert.deepEqual([l.min, l.max], [300, 500]);
  assert.ok(Math.abs(l.spreadPct - 66.667) < 0.01);
  assert.deepEqual(l.points.map((p) => [p.vendorName, p.pos, p.highlight]), [["แพง", 100, false], ["กลาง", 50, false], ["ถูก", 0, true]]);
});

test("priceLadder: เน้นร้านที่ถูกเลือกแทนอันดับ 1", () => {
  const result = computeComparison(items, [quote(1, "แพง", 200, 100), quote(3, "ถูก", 100, 100)], DEFAULT_WEIGHTS);
  assert.deepEqual(priceLadder(result, 1)!.points.filter((p) => p.highlight).map((p) => p.vendorName), ["แพง"]);
});

test("priceLadder: ยอดเท่ากันทุกร้านไม่หารศูนย์", () => {
  const result = computeComparison(items, [quote(1, "ก", 100, 100), quote(2, "ข", 100, 100)], DEFAULT_WEIGHTS);
  assert.deepEqual(priceLadder(result, null)!.points.map((p) => p.pos), [0, 0]);
});

const suggestions = buildVendorSuggestions(
  [{ name: "JIB", status: "active" }, { name: "Advice", status: "active" }, { name: "ร้านมีปัญหา", status: "blacklist" }],
  ["Cloud HM", "advice", " J-I-B ", "Cloud HM", ""],
);

test("รายการแนะนำ: ทะเบียนมาก่อน ชื่อที่ตรงกับทะเบียนไม่ขึ้นซ้ำ", () => {
  assert.deepEqual(suggestions.map((s) => `${s.name}|${s.source}`), ["Advice|register", "JIB|register", "ร้านมีปัญหา|register", "Cloud HM|past"]);
});

test("รายการแนะนำ: ร้านบัญชีดำยังอยู่ในรายการพร้อมธง", () => {
  assert.equal(suggestions.find((s) => s.name === "ร้านมีปัญหา")?.blacklisted, true);
});

test("รายการแนะนำ: ค้นหาและจับคู่ไม่สนตัวพิมพ์และช่องว่าง", () => {
  assert.deepEqual(filterVendorSuggestions(suggestions, "cloud").map((s) => s.name), ["Cloud HM"]);
  assert.equal(filterVendorSuggestions(suggestions, "  ").length, 4);
  assert.equal(findVendorSuggestion(suggestions, "cloudhm")?.name, "Cloud HM");
  assert.equal(findVendorSuggestion(suggestions, "ร้านใหม่"), undefined);
});

const history: QuoteHistoryLine[] = [
  { description: "Toner HP 107A", unit: "ตลับ", unitPrice: 1620, vatMode: "exclusive", compareNo: "QC-2569-0003", dateKey: "2026-10-06" },
  { description: "toner  hp 107a", unit: "ตลับ", unitPrice: 1700, vatMode: "inclusive", compareNo: "QC-2569-0001", dateKey: "2026-08-01" },
  { description: "Toner Brother TN-2480", unit: "ตลับ", unitPrice: 2280, vatMode: "exclusive", compareNo: "QC-2569-0003", dateKey: "2026-10-06" },
];

test("ประวัติราคา: คืนบรรทัดล่าสุดที่ชื่อตรงกันหลัง normalize", () => {
  assert.equal(latestHistoryFor(history, " TONER HP  107A ")?.unitPrice, 1620);
});

test("ประวัติราคา: ชื่อคล้ายแต่ไม่ตรงไม่นับ", () => {
  assert.equal(latestHistoryFor(history, "Toner HP 107"), undefined);
  assert.equal(latestHistoryFor(history, ""), undefined);
});

test("ประวัติราคา: ค้นด้วยบางส่วนของชื่อ", () => {
  assert.equal(filterHistory(history, "brother").length, 1);
  assert.equal(filterHistory(history, "").length, 3);
});
