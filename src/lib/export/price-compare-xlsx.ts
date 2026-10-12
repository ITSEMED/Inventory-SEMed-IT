import { VAT_MODE_LABEL, type QuoteResult } from "@/lib/price-compare/price-compare.pure";
import { CRITERIA } from "@/lib/price-compare/price-compare-view.pure";
import type { PriceComparisonDetail } from "@/lib/price-compare-query";
import type { XlsxAoaSheet } from "./xlsx";

type Cell = string | number | null;

/** แถวหัวตาราง (0-based) — ต่อจากหัวแผ่น 4 บรรทัดและบรรทัดว่าง 1 บรรทัด */
const HEADER_ROW = 5;

/**
 * ตารางเทียบราคาเป็นแผ่นงานเดียว หน้าตาเดียวกับตารางบนจอ (แถว = รายการ/ยอด/เงื่อนไข/คะแนน · คอลัมน์ = ร้าน)
 * ตัวเลขเป็นตัวเลขจริง (รวม/กรองต่อใน Excel ได้) · ค่าทั้งหมดมาจาก data.result ตัวเดียวกับหน้าจอและใบพิมพ์ ไม่คำนวณซ้ำ
 * ใบที่ยังไม่เลือกผู้ชนะมีคำว่า "ฉบับร่าง" ที่หัวแผ่น เหมือน PDF
 */
export function buildPriceCompareXlsx(data: PriceComparisonDetail, fmtDate: (key: string) => string): XlsxAoaSheet {
  const { items, quotes, result, weights } = data;
  const rOf = (id: number): QuoteResult | undefined => result.quotes.find((r) => r.quoteId === id);
  const lead = (label: string): Cell[] => [label, null, null, null];
  const perQuote = (label: string, f: (r: QuoteResult | undefined, i: number) => Cell): Cell[] => [...lead(label), ...quotes.map((q, i) => f(rOf(q.id), i))];
  const group = (label: string): Cell[] => [label];

  const winner = quotes.find((q) => q.id === data.selectedQuoteId);
  const rows: Cell[][] = [
    [`ใบเปรียบเทียบราคา ${data.compareNo}${data.locked ? "" : " (ฉบับร่าง)"}`],
    [data.title],
    [`น้ำหนักคะแนน: ${CRITERIA.map((c) => `${c.label} ${weights[c.key]}%`).join(" · ")}`],
    [winner ? `ผู้ชนะ: ${winner.vendorName}${data.selectionReason ? ` · เหตุผล: ${data.selectionReason}` : ""}` : "ยังไม่ได้เลือกผู้ชนะ"],
    [],
    ["รายการ", "จำนวน", "หน่วย", "ราคาที่เคยซื้อ", ...quotes.map((q) => q.vendorName)],
    group("ราคาต่อหน่วย"),
  ];

  items.forEach((it, i) => {
    rows.push([
      `${i + 1}. ${it.description}`, it.quantity, it.unit, it.refUnitPrice,
      ...quotes.map((q): Cell => {
        const l = rOf(q.id)?.lines.find((x) => x.itemId === it.id);
        return l?.state === "priced" ? l.unitPrice : l?.state === "notOffered" ? "ไม่เสนอ" : "ยังไม่กรอก";
      }),
    ]);
    const models = quotes.map((q) => q.lines.find((x) => x.itemId === it.id)?.offeredModel ?? null);
    if (models.some(Boolean)) rows.push([...lead("   ยี่ห้อ/รุ่นที่ร้านเสนอ"), ...models]);
  });

  rows.push(
    group("สรุปยอด"),
    perQuote("ยอดรวมรายการ", (r) => (r?.rankable ? r.money.subtotal : null)),
    perQuote("ส่วนลด", (r) => r?.money.discount ?? null),
    perQuote("ค่าใช้จ่ายอื่น (ค่าส่ง/ติดตั้ง)", (r) => r?.money.otherCharges ?? null),
    perQuote("VAT", (r, i) => (quotes[i].vatMode === "none" ? "ไม่จด VAT" : r?.rankable ? r.money.vat : null)),
    perQuote("ยอดสุทธิ (รวม VAT)", (r) => (r?.rankable ? r.money.net : r?.invalidReason ?? "ยังไม่ครบ จึงไม่รวมยอด")),
    group("เงื่อนไข"),
    perQuote("ระยะส่งมอบ (วัน)", (_, i) => quotes[i].deliveryDays),
    perQuote("รับประกัน (เดือน)", (_, i) => quotes[i].warrantyMonths),
    perQuote("เงื่อนไขชำระเงิน", (_, i) => quotes[i].paymentTerms),
    perQuote("แบบ VAT ของใบเสนอราคา", (_, i) => `${VAT_MODE_LABEL[quotes[i].vatMode]}${quotes[i].vatMode === "none" ? "" : ` (${quotes[i].vatRate}%)`}`),
    perQuote("เลขที่ใบเสนอราคา", (_, i) => quotes[i].quoteNo),
    perQuote("วันที่ใบเสนอราคา", (_, i) => (quotes[i].quoteDateKey ? fmtDate(quotes[i].quoteDateKey as string) : null)),
    perQuote("ยืนราคาถึง", (_, i) => (quotes[i].validUntilKey ? `${fmtDate(quotes[i].validUntilKey as string)}${quotes[i].expired ? " (หมดอายุ)" : ""}` : null)),
    group("คะแนน (0–100 ต่อเกณฑ์ × น้ำหนัก)"),
    ...CRITERIA.map((c) => perQuote(`${c.label} (${weights[c.key]}%)`, (r) => (r?.scores ? round1(r.scores[c.key]) : null))),
    perQuote("คะแนนรวม", (r) => (r?.total != null ? round1(r.total) : null)),
    perQuote("อันดับ", (r) => r?.rank ?? "ไม่จัดอันดับ"),
    [],
    ["จัดอันดับจากคะแนนรวมถ่วงน้ำหนัก ราคาใช้ยอดสุทธิรวม VAT ร้านที่เสนอไม่ครบทุกรายการไม่ถูกจัดอันดับ ราคาที่เคยซื้อไม่ระบุว่ารวม VAT หรือไม่"],
  );

  return { name: data.compareNo, rows, widths: [44, 10, 10, 16, ...quotes.map(() => 24)], headerFillRows: [HEADER_ROW] };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;
