import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WEIGHTS, assessSelection, assessWeights, buildScoreSnapshot, computeComparison, computeMoney, formatMoney2,
  applySnapshot, firstError, isQuoteExpired, validateItemsDraft, validateQuoteDraft, MAX_ITEMS, type ItemInput, type QuoteInput,
} from "./price-compare.pure";

/**
 * ตัวเลขอ้างอิงมาจากภาพตัวอย่างหน้า "เปรียบเทียบราคา" ของผู้ใช้ (PR-2569-00002):
 *   เครื่อง PC 2 เครื่อง + จอ 2 เครื่อง · VAT 7% แยกนอก
 *   ร้าน B 25,900 / 4,600 → 65,270.00 · ร้าน A 26,500 / 4,390 → 66,104.60 · ร้าน C 27,800 / 4,200 → 68,480.00
 *   ส่งมอบ 30/15/7 วัน · รับประกัน 12/36/36 เดือน · คุณภาพ 70/80/85 · น้ำหนัก 50/15/15/20 → ร้าน C อันดับ 1
 */
const items: ItemInput[] = [
  { id: 1, quantity: 2 },
  { id: 2, quantity: 2 },
];

function quote(id: number, p1: number, p2: number, days: number, months: number, quality: number, extra: Partial<QuoteInput> = {}): QuoteInput {
  return {
    id, vendorName: `ร้าน ${id}`, vatMode: "exclusive", vatRate: 7, discount: 0, otherCharges: 0, netOverride: null,
    deliveryDays: days, warrantyMonths: months, qualityScore: quality, sortOrder: id,
    lines: [
      { itemId: 1, unitPrice: p1, notOffered: false },
      { itemId: 2, unitPrice: p2, notOffered: false },
    ],
    ...extra,
  };
}
const B = () => quote(1, 25900, 4600, 30, 12, 70);
const A = () => quote(2, 26500, 4390, 15, 36, 80);
const C = () => quote(3, 27800, 4200, 7, 36, 85);
const close = (a: number | null, b: number, eps = 0.01) => assert.ok(a != null && Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("ยอดสุทธิตรงภาพตัวอย่าง: 65,270.00 / 66,104.60 / 68,480.00", () => {
  const r = computeComparison(items, [B(), A(), C()], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].money.net, 65270);
  assert.equal(r.quotes[1].money.net, 66104.6);
  assert.equal(r.quotes[2].money.net, 68480);
  assert.equal(r.quotes[0].money.vat, 4270);
  assert.equal(r.quotes[1].money.vat, 4324.6);
});

test("คะแนนรายเกณฑ์และคะแนนรวมตรงภาพตัวอย่าง → ร้าน C อันดับ 1", () => {
  const r = computeComparison(items, [B(), A(), C()], DEFAULT_WEIGHTS);
  const [b, a, c] = r.quotes;
  close(b.scores!.price, 100); close(a.scores!.price, 98.74); close(c.scores!.price, 95.31);
  close(b.scores!.delivery, 25.81); close(a.scores!.delivery, 50); close(c.scores!.delivery, 100);
  close(b.scores!.warranty, 33.33); close(a.scores!.warranty, 100); close(c.scores!.warranty, 100);
  close(b.total, 72.87); close(a.total, 87.87); close(c.total, 94.66);
  assert.deepEqual([b.rank, a.rank, c.rank], [3, 2, 1]);
});

test("ถูกสุดต่อรายการ: เปรียบเทียบข้ามร้านบนราคารวม VAT", () => {
  const r = computeComparison(items, [B(), A(), C()], DEFAULT_WEIGHTS);
  const cheapestOf = (itemId: number) => r.quotes.filter((q) => q.lines.find((l) => l.itemId === itemId)!.cheapest).map((q) => q.quoteId);
  assert.deepEqual(cheapestOf(1), [1]); // PC: ร้าน B ถูกสุด
  assert.deepEqual(cheapestOf(2), [3]); // จอ: ร้าน C ถูกสุด
});

test("ราคาถูกสุดต่อรายการเทียบบนฐานรวม VAT — ร้านราคา exclusive ไม่ได้เปรียบเพราะยังไม่บวก VAT", () => {
  const ex = quote(1, 100, 100, 10, 12, 50, { vatMode: "exclusive" }); // รวม VAT = 107
  const inc = quote(2, 105, 105, 10, 12, 50, { vatMode: "inclusive" }); // รวม VAT แล้ว 105
  const r = computeComparison(items, [ex, inc], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].lines[0].cheapest, false);
  assert.equal(r.quotes[1].lines[0].cheapest, true);
});

test("ถูกสุดต่อรายการ: มีร้านเดียวที่เสนอราคา = ไม่ติดป้าย", () => {
  const only = quote(1, 100, 100, 10, 12, 50);
  const none = quote(2, 0, 0, 10, 12, 50, { lines: [{ itemId: 1, unitPrice: null, notOffered: true }, { itemId: 2, unitPrice: null, notOffered: true }] });
  const r = computeComparison(items, [only, none], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].lines[0].cheapest, false);
});

test("VAT 3 แบบ: exclusive / inclusive (คิดย้อน) / none", () => {
  const sub = 61000_00; // สตางค์
  const ex = computeMoney(sub, { vatMode: "exclusive", vatRate: 7, discount: 0, otherCharges: 0, netOverride: null });
  assert.equal(ex.money.net, 65270);
  const inc = computeMoney(sub, { vatMode: "inclusive", vatRate: 7, discount: 0, otherCharges: 0, netOverride: null });
  assert.equal(inc.money.net, 61000);
  assert.equal(inc.money.vat, 3990.65); // 61,000 × 7/107
  const none = computeMoney(sub, { vatMode: "none", vatRate: 7, discount: 0, otherCharges: 0, netOverride: null });
  assert.equal(none.money.net, 61000);
  assert.equal(none.money.vat, 0);
});

test("ส่วนลด + ค่าใช้จ่ายอื่น คิดก่อน VAT", () => {
  const { money } = computeMoney(100000_00, { vatMode: "exclusive", vatRate: 7, discount: 5000, otherCharges: 1000, netOverride: null });
  assert.equal(money.base, 96000);
  assert.equal(money.vat, 6720);
  assert.equal(money.net, 102720);
});

test("netOverride ทับยอดที่ระบบคิด (ร้านปัดเศษไม่ตรง) และแจ้งว่าถูกทับ", () => {
  const { money } = computeMoney(61000_00, { vatMode: "exclusive", vatRate: 7, discount: 0, otherCharges: 0, netOverride: 65270.5 });
  assert.equal(money.net, 65270.5);
  assert.equal(money.netComputed, 65270);
  assert.equal(money.overridden, true);
});

test("ส่วนลดมากกว่ายอดรวม / ยอดสุทธิ ≤ 0 = ไม่ถูกต้อง ไม่เข้าการจัดอันดับ", () => {
  const bad = quote(1, 100, 100, 10, 12, 50, { discount: 999999 });
  const ok = quote(2, 100, 100, 10, 12, 50);
  const r = computeComparison(items, [bad, ok], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].rankable, false);
  assert.equal(r.quotes[0].invalidReason, "ส่วนลดมากกว่ายอดรวมรายการ");
  assert.equal(r.quotes[1].rank, 1);
});

test("ปัด VAT ครั้งเดียวท้ายสุด (กันเศษสตางค์สะสมรายบรรทัด)", () => {
  const it: ItemInput[] = [{ id: 1, quantity: 3 }];
  const q = quote(1, 33.33, 0, 5, 12, 50, { lines: [{ itemId: 1, unitPrice: 33.33, notOffered: false }] });
  const r = computeComparison(it, [q], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].money.subtotal, 99.99);
  assert.equal(r.quotes[0].money.vat, 7); // 99.99 × 7% = 6.9993 → 7.00
  assert.equal(r.quotes[0].money.net, 106.99);
});

test("จำนวนทศนิยม (เช่น สาย 12.5 เมตร) คูณราคาต่อหน่วยถูกต้อง", () => {
  const it: ItemInput[] = [{ id: 1, quantity: 12.5 }];
  const q = quote(1, 10, 0, 5, 12, 50, { vatMode: "none", lines: [{ itemId: 1, unitPrice: 10, notOffered: false }] });
  assert.equal(computeComparison(it, [q], DEFAULT_WEIGHTS).quotes[0].money.net, 125);
});

test("ร้านที่ยังกรอกไม่ครบ ('missing') ไม่เข้าการจัดอันดับ และไม่ดึงค่าต่ำสุดของร้านอื่น", () => {
  const cheapButPartial = quote(9, 1, 1, 1, 99, 100, { lines: [{ itemId: 1, unitPrice: 1, notOffered: false }] }); // ขาดรายการ 2
  const r = computeComparison(items, [B(), A(), C(), cheapButPartial], DEFAULT_WEIGHTS);
  const partial = r.quotes[3];
  assert.equal(partial.completeness, "missing");
  assert.equal(partial.rank, null);
  assert.equal(partial.missingCount, 1);
  // คะแนนของ A/B/C เท่าเดิมเป๊ะ (ถ้านับร้านไม่ครบ ราคา 1 บาทจะทำให้ทุกคนได้ราคาเกือบ 0)
  close(r.quotes[2].total, 94.66);
  assert.equal(r.rankedCount, 3);
});

test("'ร้านไม่เสนอ' (notOffered) คนละสถานะกับ 'ยังไม่กรอก' — ทั้งคู่ไม่ถูกจัดอันดับ", () => {
  const declined = quote(8, 100, 0, 5, 12, 50, { lines: [{ itemId: 1, unitPrice: 100, notOffered: false }, { itemId: 2, unitPrice: null, notOffered: true }] });
  const r = computeComparison(items, [B(), declined], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[1].completeness, "notOffered");
  assert.equal(r.quotes[1].notOfferedCount, 1);
  assert.equal(r.quotes[1].missingCount, 0);
  assert.equal(r.quotes[1].rank, null);
});

test("เพิ่มรายการทีหลัง: ร้านเดิมที่ไม่มีบรรทัดของรายการใหม่ = 'ยังไม่กรอก' ไม่ใช่ 'ร้านไม่เสนอ'", () => {
  const newItems: ItemInput[] = [...items, { id: 3, quantity: 1 }];
  const r = computeComparison(newItems, [B()], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].lines[2].state, "missing");
  assert.equal(r.quotes[0].completeness, "missing");
});

test("ร้านเดียวที่ครบ = อันดับ 1 และติดป้าย soleQuote", () => {
  const r = computeComparison(items, [B()], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].rank, 1);
  assert.equal(r.quotes[0].soleQuote, true);
  close(r.quotes[0].scores!.price, 100);
});

test("ไม่มีร้านครบเลย = ไม่มีอันดับ (rankedCount 0)", () => {
  const partial = quote(1, 1, 1, 1, 1, 1, { lines: [] });
  const r = computeComparison(items, [partial], DEFAULT_WEIGHTS);
  assert.equal(r.rankedCount, 0);
  assert.equal(r.quotes[0].rank, null);
  assert.equal(r.quotes[0].total, null);
});

test("ระยะส่งมอบ 0 วันไม่หารศูนย์ ((min+1)/(days+1))", () => {
  const same = quote(1, 100, 100, 0, 12, 50);
  const slow = quote(2, 100, 100, 9, 12, 50);
  const r = computeComparison(items, [same, slow], DEFAULT_WEIGHTS);
  close(r.quotes[0].scores!.delivery, 100);
  close(r.quotes[1].scores!.delivery, 10);
});

test("ส่งมอบ/รับประกัน: ทุกร้านเท่ากันหรือว่างหมด = 100 เท่ากัน (ไม่ลงโทษใคร)", () => {
  const x = quote(1, 100, 100, 10, 12, 50, { deliveryDays: null, warrantyMonths: null });
  const y = quote(2, 100, 100, 10, 12, 50, { deliveryDays: null, warrantyMonths: null });
  const r = computeComparison(items, [x, y], DEFAULT_WEIGHTS);
  for (const q of r.quotes) { assert.equal(q.scores!.delivery, 100); assert.equal(q.scores!.warranty, 100); assert.deepEqual(q.flags.filter((f) => f.startsWith("ไม่ระบุ")), []); }
});

test("ส่งมอบ/รับประกัน: ร้านหนึ่งว่าง อีกร้านมีค่า → ร้านที่ว่างได้ 0 พร้อมป้าย 'ไม่ระบุ'", () => {
  const blank = quote(1, 100, 100, 10, 12, 50, { deliveryDays: null, warrantyMonths: null });
  const full = quote(2, 100, 100, 10, 12, 50, { deliveryDays: 5, warrantyMonths: 24 });
  const r = computeComparison(items, [blank, full], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].scores!.delivery, 0);
  assert.equal(r.quotes[0].scores!.warranty, 0);
  assert.deepEqual(r.quotes[0].flags, ["ไม่ระบุระยะส่งมอบ", "ไม่ระบุรับประกัน"]);
});

test("รับประกัน 0 เดือนทุกร้าน (max = 0) ไม่หารศูนย์", () => {
  const x = quote(1, 100, 100, 5, 0, 50);
  const y = quote(2, 100, 100, 6, 0, 50);
  const r = computeComparison(items, [x, y], DEFAULT_WEIGHTS);
  assert.equal(r.quotes[0].scores!.warranty, 100);
});

test("คุณภาพว่าง = 0 และเตือนเมื่อมีน้ำหนัก; น้ำหนักคุณภาพ 0 ไม่เตือน", () => {
  const q = quote(1, 100, 100, 5, 12, 0, { qualityScore: null });
  assert.deepEqual(computeComparison(items, [q], DEFAULT_WEIGHTS).quotes[0].flags, ["ยังไม่ให้คะแนนคุณภาพ"]);
  assert.deepEqual(computeComparison(items, [q], { price: 50, delivery: 25, warranty: 25, quality: 0 }).quotes[0].flags, []);
});

test("เสมอกัน: ตัดด้วยยอดสุทธิต่ำกว่า แล้วลำดับที่กรอก", () => {
  const w = { price: 0, delivery: 0, warranty: 0, quality: 100 };
  const pricey = quote(1, 200, 200, 5, 12, 80);
  const cheap = quote(2, 100, 100, 5, 12, 80);
  const r = computeComparison(items, [pricey, cheap], w);
  assert.equal(r.quotes[1].rank, 1);
  assert.equal(r.quotes[0].rank, 2);
});

test("น้ำหนัก: ต้องเป็นจำนวนเต็ม 0–100 รวม 100", () => {
  assert.equal(assessWeights(DEFAULT_WEIGHTS), null);
  assert.match(assessWeights({ price: 50, delivery: 15, warranty: 15, quality: 15 })!, /รวมต้องเป็น 100 \(ตอนนี้ 95\)/);
  assert.match(assessWeights({ price: 50.5, delivery: 14.5, warranty: 15, quality: 20 })!, /จำนวนเต็ม/);
  assert.match(assessWeights({ price: 120, delivery: -20, warranty: 0, quality: 0 })!, /จำนวนเต็ม 0–100/);
});

test("เลือกผู้ชนะ: อันดับ 1 ไม่ต้องใส่เหตุผล", () => {
  const r = computeComparison(items, [B(), A(), C()], DEFAULT_WEIGHTS);
  const a = assessSelection({ result: r.quotes[2], reason: null, blacklisted: false, expired: false });
  assert.equal(a.error, null);
  assert.equal(a.reasonRequired, false);
});

test("เลือกผู้ชนะ: ไม่ใช่อันดับ 1 / ไม่ครบ / บัญชีดำ / ยืนราคาหมดอายุ → บังคับเหตุผล", () => {
  const partial = quote(9, 1, 1, 1, 1, 1, { lines: [] });
  const r = computeComparison(items, [B(), A(), C(), partial], DEFAULT_WEIGHTS);
  const notFirst = assessSelection({ result: r.quotes[0], reason: "  ", blacklisted: false, expired: false });
  assert.match(notFirst.error!, /ไม่ใช่อันดับ 1 \(อันดับ 3\)/);
  assert.equal(assessSelection({ result: r.quotes[0], reason: "ใกล้สำนักงาน", blacklisted: false, expired: false }).error, null);
  assert.match(assessSelection({ result: r.quotes[3], reason: null, blacklisted: false, expired: false }).error!, /ไม่มีอันดับ/);
  assert.match(assessSelection({ result: r.quotes[2], reason: null, blacklisted: true, expired: false }).error!, /บัญชีดำ/);
  assert.match(assessSelection({ result: r.quotes[2], reason: null, blacklisted: false, expired: true }).error!, /หมดอายุ/);
  assert.equal(assessSelection({ result: undefined, reason: "x", blacklisted: false, expired: false }).error, "ไม่พบใบเสนอราคานี้");
});

test("ส่วนต่างจากราคาที่เคยซื้อ คิดบนราคารวม VAT", () => {
  const withRef: ItemInput[] = [{ id: 1, quantity: 2, refUnitPrice: 24000 }, { id: 2, quantity: 2 }];
  const r = computeComparison(withRef, [B()], DEFAULT_WEIGHTS);
  const l = r.quotes[0].lines[0]; // 25,900 + VAT 7% = 27,713
  close(l.normalizedUnitPrice, 27713);
  close(l.refDeltaPct, ((27713 - 24000) / 24000) * 100);
  assert.equal(r.quotes[0].lines[1].refDeltaPct, null);
});

test("ยืนราคาหมดอายุ: เทียบ yyyy-mm-dd", () => {
  assert.equal(isQuoteExpired("2026-10-27", "2026-10-28"), true);
  assert.equal(isQuoteExpired("2026-10-28", "2026-10-28"), false);
  assert.equal(isQuoteExpired(null, "2026-10-28"), false);
});

test("snapshot เก็บอันดับ/คะแนน/น้ำหนัก ณ ตอนเลือก", () => {
  const r = computeComparison(items, [B(), A(), C()], DEFAULT_WEIGHTS);
  const snap = buildScoreSnapshot(r, DEFAULT_WEIGHTS);
  assert.deepEqual(snap.weights, DEFAULT_WEIGHTS);
  assert.equal(snap.rows.length, 3);
  assert.equal(snap.rows.find((x) => x.quoteId === 3)!.rank, 1);
});

test("formatMoney2: ทศนิยม 2 ตำแหน่งคงที่ ว่าง = '-'", () => {
  assert.equal(formatMoney2(65270), "65,270.00");
  assert.equal(formatMoney2(66104.6), "66,104.60");
  assert.equal(formatMoney2(null), "-");
});

test("ตรวจรายการ: ว่าง / ชื่อว่าง / จำนวน ≤ 0 / เกินเพดาน → error รายช่อง", () => {
  assert.deepEqual(validateItemsDraft([]), { items: "ต้องมีอย่างน้อย 1 รายการ" });
  const e = validateItemsDraft([
    { description: "  ", quantity: 1, refUnitPrice: null },
    { description: "จอ", quantity: 0, refUnitPrice: null },
    { description: "เมาส์", quantity: 2, refUnitPrice: -5 },
  ]);
  assert.equal(e["desc-0"], "กรอกชื่อรายการ");
  assert.equal(e["qty-1"], "จำนวนต้องมากกว่า 0");
  assert.equal(e["ref-2"], "ราคาที่เคยซื้อไม่ถูกต้อง");
  assert.equal(Object.keys(e).length, 3);
  const many = Array.from({ length: MAX_ITEMS + 1 }, () => ({ description: "x", quantity: 1, refUnitPrice: null }));
  assert.match(validateItemsDraft(many).items, /ไม่เกิน 30/);
  assert.deepEqual(validateItemsDraft([{ description: "ok", quantity: 12.5, refUnitPrice: 100 }]), {});
});

test("ตรวจใบเสนอราคา: ชื่อร้าน/ตัวเลข/ช่วงค่า รายช่อง · ร้านไม่เสนอไม่ต้องมีราคา", () => {
  const ok = { vendorName: "ร้าน A", vatRate: 7, discount: 0, otherCharges: 0, netOverride: null, deliveryDays: 7, warrantyMonths: 12, qualityScore: 80,
    lines: [{ itemId: 1, unitPrice: 100, notOffered: false }, { itemId: 2, unitPrice: null, notOffered: true }] };
  assert.deepEqual(validateQuoteDraft(ok), {});
  const bad = validateQuoteDraft({ ...ok, vendorName: " ", vatRate: 101, discount: -1, netOverride: 0, deliveryDays: 1.5, warrantyMonths: -1, qualityScore: 101,
    lines: [{ itemId: 1, unitPrice: -3, notOffered: false }, { itemId: 2, unitPrice: -3, notOffered: true }] });
  assert.deepEqual(Object.keys(bad).sort(), ["deliveryDays", "discount", "netOverride", "price-1", "qualityScore", "vatRate", "vendorName", "warrantyMonths"]);
  assert.equal(firstError({}), null);
  assert.equal(firstError({ a: "x", b: "y" }), "x");
});

test("applySnapshot: ใบที่ล็อกแล้วใช้คะแนน/อันดับที่แช่ไว้ ไม่ใช่ค่าคำนวณสด", () => {
  const live = computeComparison(items, [B(), A(), C()], DEFAULT_WEIGHTS);
  // จำลองว่าตอนเลือก สูตรให้ B อันดับ 1 (ต่างจากสูตรปัจจุบันที่ C อันดับ 1)
  const snap = { weights: DEFAULT_WEIGHTS, rows: [
    { quoteId: 1, vendorName: "B", net: 65270, total: 99, rank: 1, scores: { price: 100, delivery: 100, warranty: 100, quality: 100 } },
    { quoteId: 2, vendorName: "A", net: 66104.6, total: 50, rank: 3, scores: null },
    { quoteId: 3, vendorName: "C", net: 68480, total: 60, rank: 2, scores: null },
  ] };
  const out = applySnapshot(live, snap);
  assert.deepEqual(out.quotes.map((q) => q.rank), [1, 3, 2]);
  assert.equal(out.quotes[0].total, 99);
  assert.equal(out.quotes[0].money.net, 65270); // ยอดเงินยังมาจากข้อมูลจริง
});

test("applySnapshot: snapshot ว่าง/รูปแบบผิด = คืนค่าคำนวณสดเดิม", () => {
  const live = computeComparison(items, [B(), A(), C()], DEFAULT_WEIGHTS);
  assert.equal(applySnapshot(live, null), live);
  assert.equal(applySnapshot(live, { rows: "x" }), live);
  assert.equal(applySnapshot(live, { rows: [] }), live);
  assert.equal(applySnapshot(live, { rows: [{ nope: 1 }] }), live);
});
