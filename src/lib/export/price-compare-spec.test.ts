import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkBalanced, buildPriceCompareSpec, vendorColWidth, estimateLines, packRows, MAX_VENDORS_PER_TABLE } from "./price-compare-spec";
import { DEFAULT_WEIGHTS, computeComparison, type ItemInput, type QuoteInput } from "@/lib/price-compare/price-compare.pure";
import type { PcQuote, PriceComparisonDetail } from "@/lib/price-compare-query";
import type { FormSection } from "./form-document";

const NOW = new Date("2026-10-02T03:00:00.000Z");
const ITEMS = [
  { id: 1, sortOrder: 0, description: "Desktop PC i5/16GB/512SSD", quantity: 2, unit: "เครื่อง", refUnitPrice: null, refNote: null },
  { id: 2, sortOrder: 1, description: "จอมอนิเตอร์ 24 นิ้ว", quantity: 2, unit: "เครื่อง", refUnitPrice: 4000, refNote: "คลัง" },
];

function pcQuote(id: number, p1: number, p2: number, days: number, months: number, quality: number, extra: Partial<PcQuote> = {}): PcQuote {
  return {
    id, vendorName: `ร้าน ${id}`, quoteNo: null, quoteDateKey: null, vatMode: "exclusive", vatRate: 7, discount: 0, otherCharges: 0,
    netOverride: null, deliveryDays: days, warrantyMonths: months, paymentTerms: "เครดิต 30 วัน", validUntilKey: null,
    qualityScore: quality, note: null, sortOrder: id,
    lines: [{ itemId: 1, unitPrice: p1, notOffered: false, offeredModel: null }, { itemId: 2, unitPrice: p2, notOffered: false, offeredModel: null }],
    attachments: [], blacklisted: false, expired: false, ...extra,
  };
}

function detail(quotes: PcQuote[], over: Partial<PriceComparisonDetail> = {}): PriceComparisonDetail {
  const items: ItemInput[] = ITEMS.map((i) => ({ id: i.id, quantity: i.quantity, refUnitPrice: i.refUnitPrice }));
  const qi: QuoteInput[] = quotes.map((q) => ({
    id: q.id, vendorName: q.vendorName, vatMode: q.vatMode, vatRate: q.vatRate, discount: q.discount, otherCharges: q.otherCharges,
    netOverride: q.netOverride, deliveryDays: q.deliveryDays, warrantyMonths: q.warrantyMonths, qualityScore: q.qualityScore,
    sortOrder: q.sortOrder, lines: q.lines.map((l) => ({ itemId: l.itemId, unitPrice: l.unitPrice, notOffered: l.notOffered })),
  }));
  return {
    id: 1, compareNo: "QC-2569-0001", title: "จัดซื้อ Desktop PC ฝ่ายบัญชี", note: null, weights: DEFAULT_WEIGHTS,
    selectedQuoteId: null, selectionReason: null, selectedByName: null, selectedAt: null, createdByName: "ผู้ทดสอบ",
    createdAt: NOW.toISOString(), items: ITEMS, quotes, result: computeComparison(items, qi, DEFAULT_WEIGHTS), locked: false, todayKey: "2026-10-02",
    ...over,
  };
}

const THREE = () => [pcQuote(1, 25900, 4600, 30, 12, 70), pcQuote(2, 26500, 4390, 15, 36, 80), pcQuote(3, 27800, 4200, 7, 36, 85)];
const tables = (secs: FormSection[]) => secs.filter((s): s is Extract<FormSection, { type: "table" }> => s.type === "table");
const cellText = (c: unknown): string => (typeof c === "string" ? c : c && typeof c === "object" && "text" in c ? (c as { text: string }).text : "");

test("chunkBalanced: แบ่งใกล้เคียงกัน ไม่เกิน max (6→3+3, 7→4+3, 8→4+4)", () => {
  assert.deepEqual(chunkBalanced([1, 2, 3], 4).map((c) => c.length), [3]);
  assert.deepEqual(chunkBalanced([1, 2, 3, 4], 4).map((c) => c.length), [4]);
  assert.deepEqual(chunkBalanced([1, 2, 3, 4, 5, 6], 4).map((c) => c.length), [3, 3]);
  assert.deepEqual(chunkBalanced([1, 2, 3, 4, 5, 6, 7], 4).map((c) => c.length), [4, 3]);
  assert.deepEqual(chunkBalanced([1, 2, 3, 4, 5, 6, 7, 8], 4).map((c) => c.length), [4, 4]);
  assert.deepEqual(chunkBalanced([], 4), []);
});

test("ความกว้างคอลัมน์ร้าน: 3/4/5 ร้าน = 130/110/92 pt", () => {
  assert.equal(vendorColWidth(1), 130); assert.equal(vendorColWidth(3), 130);
  assert.equal(vendorColWidth(4), 110); assert.equal(vendorColWidth(5), 92);
  assert.equal(MAX_VENDORS_PER_TABLE, 4);
});

test("ใบพิมพ์แนวนอน มีหัวใบ/เลขที่/โลโก้/ช่องเซ็น 3 ช่อง แบบเว้นว่างให้เซ็นมือ", () => {
  const spec = buildPriceCompareSpec(detail(THREE()), { name: "ผู้จัดทำ ทดสอบ", jobTitle: "IT" }, NOW);
  assert.equal(spec.orientation, "landscape");
  assert.equal(spec.formCode, "QC-2569-0001");
  assert.equal(spec.logo, true);
  assert.deepEqual(spec.signatures.map((s) => s.role), ["ผู้จัดทำ", "ผู้ตรวจสอบ", "ผู้อนุมัติ"]);
  assert.ok(spec.signatures.every((s) => s.mode === "blank"));
  assert.equal(spec.signatures[0].nameValue, "ผู้จัดทำ ทดสอบ");
});

test("3 ร้าน: 2 ตาราง (รายการและราคา / เงื่อนไขและคะแนน) คอลัมน์ร้านกว้าง 130 เท่ากันและเป็นคอลัมน์ท้ายสุด", () => {
  const spec = buildPriceCompareSpec(detail(THREE()), { name: null, jobTitle: null }, NOW);
  const t = tables(spec.sections);
  assert.equal(t.length, 2);
  for (const tb of t) {
    const vendorCols = tb.columns.filter((c) => c.key.startsWith("v"));
    assert.equal(vendorCols.length, 3);
    assert.ok(vendorCols.every((c) => c.width === 130));
    assert.deepEqual(tb.columns.slice(-3).map((c) => c.key), vendorCols.map((c) => c.key)); // อยู่ท้ายสุด เรียงตรงกันทั้งสองตาราง
  }
  assert.equal(t[0].columns.find((c) => c.key === "v1")!.align, "right");
  assert.equal(t[1].columns.find((c) => c.key === "v1")!.align, "center");
  assert.equal(t[1].pageBreakBefore, true); // เงื่อนไขและคะแนนขึ้นหน้าใหม่
});

test("ยอดสุทธิเป็นแถวเน้น และตัวเลขตรงภาพตัวอย่าง (65,270.00 / 66,104.60 / 68,480.00)", () => {
  const t = tables(buildPriceCompareSpec(detail(THREE()), { name: null, jobTitle: null }, NOW).sections)[0];
  const netIdx = t.rows.findIndex((r) => cellText(r.item).startsWith("ยอดสุทธิ"));
  assert.ok(netIdx >= 0);
  assert.deepEqual(t.emphasisRows, [netIdx]);
  assert.equal(cellText(t.rows[netIdx].v1), "65,270.00");
  assert.equal(cellText(t.rows[netIdx].v2), "66,104.60");
  assert.equal(cellText(t.rows[netIdx].v3), "68,480.00");
});

test("ราคาต่ำสุดต่อรายการ = ตัวหนา + '(ต่ำสุด)' (ไม่ใช้ ✓/★ ที่ฟอนต์ไม่มี) · ส่วนต่างจากราคาที่เคยซื้อขึ้นเป็น %", () => {
  const t = tables(buildPriceCompareSpec(detail(THREE()), { name: null, jobTitle: null }, NOW).sections)[0];
  const pc = t.rows[0]; // Desktop PC: ร้าน 1 ถูกสุด
  assert.deepEqual(pc.v1, { text: "25,900.00 (ต่ำสุด)\nรวม 51,800.00", bold: true });
  assert.equal(typeof pc.v2, "string");
  assert.ok(!cellText(pc.v2).includes("ต่ำสุด"));
  const monitor = t.rows[1]; // จอ: มีราคาเคยซื้อ 4,000 → ร้าน 3 (4,200 +VAT = 4,494) ถูกสุด
  assert.match(cellText(monitor.v3), /\(ต่ำสุด\)/);
  assert.match(cellText(monitor.v3), /\+12\.4% จากราคาเดิม|\+12\.3% จากราคาเดิม/);
});

test("ตารางเงื่อนไขและคะแนน: คะแนนรวม+อันดับเป็นแถวเน้น และค่าตรงภาพตัวอย่าง (72.9/87.9/94.7)", () => {
  const t = tables(buildPriceCompareSpec(detail(THREE()), { name: null, jobTitle: null }, NOW).sections)[1];
  const totalIdx = t.rows.findIndex((r) => cellText(r.label) === "คะแนนรวม");
  assert.deepEqual(t.emphasisRows, [totalIdx, totalIdx + 1]);
  assert.equal(cellText(t.rows[totalIdx].v1), "72.9");
  assert.equal(cellText(t.rows[totalIdx].v2), "87.9");
  assert.equal(cellText(t.rows[totalIdx].v3), "94.7");
  assert.match(cellText(t.rows[totalIdx + 1].v3), /^อันดับ 1/);
});

test("ไม่มีกลีฟที่ Sarabun ไม่รองรับ (✓ ☑ ★ ▲ ▼ → ←) ในข้อความใดของใบพิมพ์", () => {
  const q = THREE();
  q[0].lines[1] = { itemId: 2, unitPrice: null, notOffered: true, offeredModel: "รุ่นอื่น" };
  const spec = buildPriceCompareSpec(detail(q, { selectedQuoteId: 3, selectionReason: "ส่งไวสุด", selectedByName: "ผู้ทดสอบ", selectedAt: NOW.toISOString(), locked: true }), { name: null, jobTitle: null }, NOW);
  const all = JSON.stringify(spec);
  for (const g of ["✓", "☑", "★", "▲", "▼", "→", "←", "✔"]) assert.ok(!all.includes(g), `พบ ${g}`);
  assert.ok(!all.includes("italic"));
});

test("ร้านไม่เสนอ/ยังไม่กรอก พิมพ์เป็นข้อความ ไม่ใช่ 0", () => {
  const q = THREE();
  q[0].lines[1] = { itemId: 2, unitPrice: null, notOffered: true, offeredModel: null };
  q[1].lines = [q[1].lines[0]]; // ขาดรายการ 2 = ยังไม่กรอก
  // แถวรายการอาจถูกแบ่งเป็นหลายตารางย่อยตามงบความสูง — รวมทุกตารางก่อนค่อยหาแถวที่ 2
  const rows = tables(buildPriceCompareSpec(detail(q), { name: null, jobTitle: null }, NOW).sections).flatMap((x) => x.rows);
  const monitor = rows.find((r) => cellText(r.no) === "2")!;
  assert.equal(cellText(monitor.v1), "ไม่เสนอ");
  assert.equal(cellText(monitor.v2), "ยังไม่กรอก");
});

test("ฉบับร่าง: ข้อสรุปบอกว่ายังไม่ได้เลือก · เลือกแล้ว: ข้อสรุปมีร้าน อันดับ ยอดสุทธิ เหตุผล และเป็น signatureNote (ติดช่องเซ็น)", () => {
  const draft = buildPriceCompareSpec(detail(THREE()), { name: null, jobTitle: null }, NOW);
  assert.match(draft.signatureNote!, /ฉบับร่าง/);
  assert.match(draft.title, /ฉบับร่าง/); // สถานะร่างอยู่ที่ชื่อเอกสารทุกหน้า (เดิมเป็นแถว "สถานะ" ที่กินที่หน้า 1)

  const signed = buildPriceCompareSpec(detail(THREE(), { selectedQuoteId: 3, selectionReason: "ส่งไวสุด", selectedByName: "ผอ.", selectedAt: NOW.toISOString(), locked: true }), { name: null, jobTitle: null }, NOW);
  assert.match(signed.signatureNote!, /เสนอเลือก ร้าน 3 \(อันดับ 1\) ยอดสุทธิ 68,480\.00 บาท เหตุผล: ส่งไวสุด/);
  const head = tables(signed.sections)[0].columns.find((c) => c.key === "v3")!.label;
  assert.match(head, /\[เสนอเลือก\]/);
});

test("คำเตือน: บัญชีดำ/ไม่ครบ/ร้านเดียว/หมดอายุ ขึ้นเฉพาะที่เกิดขึ้นจริง ไม่มีเมื่อสะอาด", () => {
  const clean = buildPriceCompareSpec(detail(THREE().map((q) => ({ ...q, lines: q.lines }))), { name: null, jobTitle: null }, NOW);
  const warn = (spec: ReturnType<typeof buildPriceCompareSpec>) => spec.sections.find((s) => s.type === "text" && s.heading === "ข้อควรทราบ") as Extract<FormSection, { type: "text" }> | undefined;
  // ราคาที่เคยซื้อมีอยู่ (รายการ 2) จึงมีหมายเหตุเรื่อง VAT ของราคาอ้างอิงเสมอ — ไม่มีคำเตือนอื่น
  assert.equal(warn(clean)!.value, "ราคาที่เคยซื้อไม่ระบุว่ารวม VAT หรือไม่ — ส่วนต่างเทียบกับราคารวม VAT ของแต่ละร้าน");

  const q = THREE();
  q[0] = { ...q[0], blacklisted: true };
  q[1] = { ...q[1], expired: true };
  q[2] = { ...q[2], lines: [q[2].lines[0]] };
  const dirty = warn(buildPriceCompareSpec(detail(q), { name: null, jobTitle: null }, NOW))!.value;
  assert.match(dirty, /บัญชีดำ.*ร้าน 1/);
  assert.match(dirty, /ไม่จัดอันดับ: ร้าน 3/);
  assert.match(dirty, /ยืนราคาหมดอายุแล้ว: ร้าน 2/);
  assert.match(dirty, /เพียงรายเดียว|ไม่จัดอันดับ/);
});

test("6 ร้าน แบ่งเป็น 3+3: ตารางซ้ำคอลัมน์ซ้ายทั้งสองกลุ่ม คอลัมน์ร้านกว้าง 130 · กลุ่มที่สองขึ้นหน้าใหม่", () => {
  const six = [1, 2, 3, 4, 5, 6].map((i) => pcQuote(i, 25000 + i * 100, 4000 + i * 10, 5 + i, 12, 70));
  const spec = buildPriceCompareSpec(detail(six), { name: null, jobTitle: null }, NOW);
  const t = tables(spec.sections);
  assert.equal(t.length, 4); // (รายการ+เงื่อนไข) × 2 กลุ่ม
  assert.deepEqual(t.map((x) => x.columns.filter((c) => c.key.startsWith("v")).length), [3, 3, 3, 3]);
  assert.equal(t[2].pageBreakBefore, true); // ตารางรายการของกลุ่มที่สอง ขึ้นหน้าใหม่
  assert.match(t[0].heading!, /กลุ่มที่ 1\/2/);
  assert.match(t[2].heading!, /กลุ่มที่ 2\/2/);
});

test("estimateLines: นับบรรทัดตามความยาวและ \\n", () => {
  assert.equal(estimateLines("abc", 10), 1);
  assert.equal(estimateLines("a".repeat(25), 10), 3);
  assert.equal(estimateLines("a\nb\nc", 10), 3);
  assert.equal(estimateLines("", 10), 1);
  assert.equal(estimateLines("a".repeat(11) + "\nb", 10), 3);
});

test("packRows: เติมตามงบ กลุ่มแรกใช้ firstBudget กลุ่มถัดไปใช้ nextBudget", () => {
  assert.deepEqual(packRows([40, 40, 40, 40, 40], 100, 100, 0), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(packRows([40, 40, 40, 40, 40], 60, 200, 0), [[0], [1, 2, 3, 4]]);
  assert.deepEqual(packRows([], 100, 100, 50), [[]]);
});

test("packRows: แถวเดียวที่สูงเกินงบก็ต้องลง (กลุ่มมีอย่างน้อย 1 แถว ไม่วนไม่สิ้นสุด)", () => {
  assert.deepEqual(packRows([500], 100, 100, 0), [[0]]);
  assert.deepEqual(packRows([500, 500], 100, 100, 0), [[0], [1]]);
});

test("packRows: ส่วนท้าย (สรุปยอด) ไม่หล่นไปคนเดียว — ถ้ากลุ่มสุดท้ายรับไม่ไหว ดันแถวสุดท้ายไปด้วยกัน", () => {
  // แถว 3 ตัว รวม 90 พอดีงบ 100 แต่ tail 40 ใส่ไม่ได้ → ดันแถวสุดท้ายไปกลุ่มใหม่ ให้ tail ไปกับมัน
  assert.deepEqual(packRows([30, 30, 30], 100, 100, 40), [[0, 1], [2]]);
  // ใส่ tail ได้ → ไม่ดัน
  assert.deepEqual(packRows([30, 30, 30], 140, 100, 40), [[0, 1, 2]]);
  // กลุ่มสุดท้ายมีแถวเดียว ดันต่อไม่ได้ (จะเหลือกลุ่มว่าง) → คงไว้
  assert.deepEqual(packRows([90], 100, 100, 40), [[0]]);
});

function longSheet(n: number, extra: Partial<PriceComparisonDetail> = {}) {
  const items = Array.from({ length: n }, (_, i) => ({ id: i + 1, sortOrder: i, description: `รายการที่ ${i + 1} สินค้าตัวอย่างสำหรับทดสอบการแบ่งหน้า`, quantity: 1, unit: null, refUnitPrice: null, refNote: null }));
  const mkQuote = (qid: number): PcQuote => ({ ...pcQuote(qid, 0, 0, 5, 12, 70), lines: items.map((it) => ({ itemId: it.id, unitPrice: 100 + qid, notOffered: false, offeredModel: null })) });
  const quotes = [mkQuote(1), mkQuote(2), mkQuote(3)];
  const inputs: ItemInput[] = items.map((i) => ({ id: i.id, quantity: 1 }));
  const qi: QuoteInput[] = quotes.map((q) => ({ id: q.id, vendorName: q.vendorName, vatMode: "exclusive", vatRate: 7, discount: 0, otherCharges: 0, netOverride: null, deliveryDays: 5, warrantyMonths: 12, qualityScore: 70, sortOrder: q.sortOrder, lines: q.lines.map((l) => ({ itemId: l.itemId, unitPrice: l.unitPrice, notOffered: false })) }));
  return detail(quotes, { items, result: computeComparison(inputs, qi, DEFAULT_WEIGHTS), ...extra });
}

test("รายการยาว: ตารางรายการแบ่งเป็นตารางย่อยตามความสูงที่ประมาณ — รายการครบทุกแถว สรุปยอดอยู่เฉพาะตารางย่อยสุดท้ายและไม่อยู่คนเดียว", () => {
  for (const n of [1, 2, 4, 8, 12, 25, 30]) {
    const t = tables(buildPriceCompareSpec(longSheet(n), { name: null, jobTitle: null }, NOW).sections).filter((x) => x.columns[0].key === "no");
    const itemRowCount = t.reduce((sum, x) => sum + x.rows.filter((r) => /^\d+$/.test(cellText(r.no))).length, 0);
    assert.equal(itemRowCount, n, `n=${n}: รายการต้องครบ`);
    const withSummary = t.filter((x) => x.emphasisRows);
    assert.equal(withSummary.length, 1, `n=${n}: สรุปยอดอยู่ตารางเดียว`);
    assert.equal(withSummary[0], t[t.length - 1], `n=${n}: และเป็นตารางสุดท้าย`);
    const lastItems = t[t.length - 1].rows.filter((r) => /^\d+$/.test(cellText(r.no))).length;
    assert.ok(lastItems >= 1, `n=${n}: สรุปยอดต้องไม่โดดเดี่ยว (มีรายการอย่างน้อย 1 แถวอยู่ด้วย)`);
    t.forEach((x, i) => assert.equal(!!x.pageBreakBefore, i > 0, `n=${n}: ตารางย่อยที่ ${i + 1} ขึ้นหน้าใหม่เฉพาะตัวที่ 2 เป็นต้นไป`));
    if (t.length > 1) assert.match(t[1].heading!, /\(ต่อ\)/);
  }
});

test("รายการน้อยลงรวมในหน้าเดียว: 2 รายการ ไม่ต้องแบ่งตารางย่อย", () => {
  const t = tables(buildPriceCompareSpec(longSheet(2), { name: null, jobTitle: null }, NOW).sections).filter((x) => x.columns[0].key === "no");
  assert.equal(t.length, 1);
});

test("ทั้งสองตารางเป็นแบบ compact · ข้อมูลใบไม่เกิน 4 แถว (ประหยัดที่หน้า 1)", () => {
  const spec = buildPriceCompareSpec(detail(THREE(), { note: "หมายเหตุทดสอบ" }), { name: null, jobTitle: null }, NOW);
  assert.ok(tables(spec.sections).every((x) => x.compact === true));
  const fields = spec.sections.find((s) => s.type === "fields") as Extract<FormSection, { type: "fields" }>;
  assert.ok(fields.fields.length <= 4);
});

test("หมายเหตุวิธีคำนวณเป็นข้อสั้น ๆ ไม่ยาวจน wrap (เคยถูกตัดท้ายหายใน react-pdf)", () => {
  const spec = buildPriceCompareSpec(detail(THREE()), { name: null, jobTitle: null }, NOW);
  const terms = spec.sections.find((s) => s.type === "terms") as Extract<FormSection, { type: "terms" }>;
  assert.ok(terms.items.length >= 4);
  assert.equal(terms.keepTogether, true);
  assert.equal(terms.pageBreakBefore, true); // อยู่หน้าเดียวกับช่องเซ็น — ต่อท้ายตารางคะแนนแล้วล้นเป็นหน้าที่ไม่มีหัวกระดาษ
  for (const it of terms.items) assert.ok(it.length <= 110, `ข้อยาวเกิน 110 ตัวอักษร (${it.length}): ${it}`);
});
