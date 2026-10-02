import type { FormSection, FormSignature, FormSpec, FormTableCell, FormTableColumn, FormTableRow } from "./form-document";
import { VAT_MODE_LABEL, formatMoney2, formatQty, formatScore, type QuoteResult } from "@/lib/price-compare/price-compare.pure";
import type { PcQuote, PriceComparisonDetail } from "@/lib/price-compare-query";
import { formatDate } from "@/lib/utils";

/**
 * ใบเปรียบเทียบราคา (A4 แนวนอน) — เอกสารแนบผู้บริหารเพื่อเลือกร้าน · บริสุทธิ์ (ไม่มี IO)
 * หน้า /tools/price-compare/[compareNo]/print ส่งข้อมูลจาก loadPriceComparison เข้ามา
 *
 * โครงเอกสาร — 3 หน้าเป็นปกติ (หน้าเดียวใส่ไม่พอ: วัดจาก PDF จริง ตารางเงื่อนไข+คะแนน ~340pt, หมายเหตุ ~135pt, ข้อสรุป+ช่องเซ็น ~160pt
 * ขณะที่พื้นที่ใช้งานต่อหน้า ~437pt) จึงกำหนดจุดขึ้นหน้าเองทุกจุด ไม่ปล่อยให้ตัวเรนเดอร์ตัดเอง:
 *   หน้า 1  ข้อมูลใบ → คำเตือน (เฉพาะที่มี) → ตาราง "รายการและราคา" (ชิดขวา) + แถวสรุปยอดท้ายตาราง
 *   หน้า 2  ตาราง "เงื่อนไขและคะแนน" (กึ่งกลาง)
 *   หน้า 3  หมายเหตุวิธีคำนวณ → ข้อสรุป+ช่องเซ็น (ข้อสรุปเป็น signatureNote จึงติดไปกับช่องเซ็นเสมอ)
 * ⚠️ ห้ามให้หน้าใดล้น: FormDocument นับ "หน้า x/y" และวางหัวกระดาษตามหน้าที่กำหนดในนี้ ไม่ใช่หน้าจริง — ถ้าเนื้อหาล้น
 *    จะได้หน้าจริงเกินมาหนึ่งหน้าที่ไม่มีหัวกระดาษและเลขหน้าผิด (เคยเกิด: หมายเหตุ+ช่องเซ็นล้นจากหน้าตารางคะแนน เป็นหน้า 4 ของ "x/3")
 *    หมายเหตุจึงต้องขึ้นหน้าใหม่ไปอยู่กับช่องเซ็นเสมอ
 * ทั้งสองตารางเป็นแบบ compact (แถวเตี้ยลง) และแบ่งแถวรายการด้วย packRows() จากความสูงที่ประมาณไว้ — ตรวจแล้วกับ PDF จริง
 * ว่าแถวสรุปยอดไม่หล่นไปหน้าถัดไปคนเดียว และ "อันดับ" ไม่ถูกตัดออกจากตารางคะแนน
 * ⚠️ หมายเหตุวิธีคำนวณต้องเป็นข้อสั้น ๆ ข้อละบรรทัดเดียว — ข้อความยาวที่ต้อง wrap ในกล่อง terms เคยถูกตัดท้ายหาย
 *    ("(0–100)" เหลือ "(0–1") และตัดคำไทยกลางคำ ("สูงส|ุด") ในตัวเรนเดอร์ react-pdf
 *
 * ⚠️ ห้ามใช้ ☑/✓/★/ลูกศร (ฟอนต์ Sarabun ไม่มีกลีฟ) — ต่ำสุด = ตัวหนา + "(ต่ำสุด)", ร้านที่เลือก = "[เสนอเลือก]"
 * ⚠️ ไม่มี fontStyle italic · ไม่เสนอ/ยังไม่กรอก ต้องพิมพ์เป็นข้อความ ไม่ใช่ 0
 * ⚠️ ตารางสองตารางต้องมีคอลัมน์ร้านกว้างเท่ากันและเป็นคอลัมน์ท้ายสุด — คอลัมน์ซ้ายสุดเป็น flex จึงดูดส่วนที่เหลือเอง
 *    คอลัมน์ร้านของทั้งสองตารางเลยเรียงตรงกันพอดี
 */

export const PRICE_COMPARE_ACCENT = "#0E5A6B";
/** ร้านต่อหนึ่งตาราง — มากกว่านี้แบ่งเป็นตารางที่สองซ้ำคอลัมน์ซ้าย (6→3+3, 7→4+3) */
export const MAX_VENDORS_PER_TABLE = 4;
// ── ประมาณความสูง (pt) เพื่อแบ่งหน้า — ค่าจากการวัด PDF จริง (A4 แนวนอน 595pt) แล้วเผื่อเล็กน้อย ──
const PAGE_BODY = 430; // พื้นที่ใช้งานต่อหน้าหลังหัวกระดาษและก่อนท้ายกระดาษ
const LINE_H = 13.5; // 9.5pt × 1.4 (compact) — วัดจริงแถว 2 บรรทัด = 35pt
const ROW_PAD = 8; // padding บน-ล่างของแถว compact + เส้นคั่น
const SECTION_HEAD = 22;
const SECTION_GAP = 13; // ระยะห่างใต้แต่ละ section (วัดจาก PDF จริง) — เคยไม่นับ ทำให้ประมาณต่ำไป ~30pt ต่อหน้า
const FIELD_ROW = 28;
const BLANK = " "; // "" จะถูกแปลงเป็น "-" โดยตัวเรนเดอร์ — ใช้ช่องว่างแทนเมื่อตั้งใจเว้นว่าง

/** ความกว้างคอลัมน์ร้านเป็น pt ตามจำนวนร้านในตารางนั้น — 92 คือขั้นต่ำที่ยังใส่ "1,234,567.00" ได้ */
export function vendorColWidth(count: number): number {
  return count <= 3 ? 130 : count === 4 ? 110 : 92;
}

/** แบ่งเป็นกลุ่มขนาดใกล้เคียงกัน ไม่เกิน max ต่อกลุ่ม (6 ร้าน max 4 → 3+3 ไม่ใช่ 4+2) */
export function chunkBalanced<T>(arr: T[], max: number): T[][] {
  if (arr.length === 0) return [];
  const parts = Math.ceil(arr.length / max);
  const size = Math.ceil(arr.length / parts);
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

const cellText = (c: FormTableCell | undefined): string => (typeof c === "string" ? c : c && "text" in c ? c.text : c && "badge" in c ? c.badge.label : "");

/** จำนวนบรรทัดที่ข้อความจะกิน เมื่อบรรทัดหนึ่งจุได้ ~charsPerLine ตัวอักษร (นับ \n เป็นขึ้นบรรทัดใหม่) */
export function estimateLines(text: string, charsPerLine: number): number {
  return text.split("\n").reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / Math.max(1, charsPerLine))), 0);
}

/**
 * แบ่งแถว (ตามความสูงที่ประมาณ) เป็นกลุ่มต่อหน้า: กลุ่มแรกใช้ firstBudget กลุ่มถัดไปใช้ nextBudget ·
 * tail = ความสูงส่วนท้ายที่ต้องไปกับกลุ่มสุดท้าย (แถวสรุปยอด) — ถ้ากลุ่มสุดท้ายรับ tail ไม่ไหว ดันแถวสุดท้ายของกลุ่มนั้นไปกลุ่มใหม่
 * เพื่อให้ส่วนท้ายไม่หล่นไปอยู่หน้าถัดไปคนเดียว · กลุ่มมีอย่างน้อย 1 แถวเสมอ (แถวเดียวที่สูงเกินงบก็ต้องลงอยู่ดี)
 */
export function packRows(heights: number[], firstBudget: number, nextBudget: number, tail: number): number[][] {
  const groups: number[][] = [[]];
  let used = 0;
  let budget = firstBudget;
  heights.forEach((h, i) => {
    const cur = groups[groups.length - 1];
    if (cur.length > 0 && used + h > budget) {
      groups.push([]);
      used = 0;
      budget = nextBudget;
    }
    groups[groups.length - 1].push(i);
    used += h;
  });
  const last = groups[groups.length - 1];
  if (last.length > 1 && used + tail > budget) {
    const moved = last.pop() as number;
    groups.push([moved]);
  }
  return groups;
}

const dateOfKey = (k: string | null): string => (k ? formatDate(new Date(`${k}T00:00:00.000Z`)) : "-");

export function buildPriceCompareSpec(
  d: PriceComparisonDetail,
  preparedBy: { name: string | null; jobTitle: string | null },
  printedAt: Date,
): FormSpec {
  const rOf = (q: PcQuote): QuoteResult | undefined => d.result.quotes.find((r) => r.quoteId === q.id);
  const selected = d.quotes.find((q) => q.id === d.selectedQuoteId);
  const selectedResult = selected ? rOf(selected) : undefined;
  const { weights } = d;

  // ── ข้อมูลใบ ──
  const sections: FormSection[] = [
    {
      type: "fields",
      heading: "ข้อมูลการเปรียบเทียบ",
      fields: [
        { label: "เรื่อง", value: d.title },
        ...(d.note ? [{ label: "หมายเหตุ", value: d.note }] : []),
        {
          label: "ข้อมูลการเปรียบเทียบ",
          value: `${d.items.length} รายการ · ${d.quotes.length} ร้าน · น้ำหนักคะแนน ราคา ${weights.price}% / ส่งมอบ ${weights.delivery}% / รับประกัน ${weights.warranty}% / คุณภาพ ${weights.quality}%`,
        },
      ],
    },
  ];

  // ── คำเตือน (เฉพาะที่มี) ──
  const warnings: string[] = [];
  const blacklisted = d.quotes.filter((q) => q.blacklisted).map((q) => q.vendorName);
  if (blacklisted.length > 0) warnings.push(`ร้านที่อยู่ในบัญชีดำของทะเบียนผู้ขาย: ${blacklisted.join(", ")}`);
  const notRanked = d.quotes.filter((q) => rOf(q)?.rank == null).map((q) => q.vendorName);
  if (notRanked.length > 0) warnings.push(`ใบเสนอราคาไม่ครบหรือยอดไม่ถูกต้อง จึงไม่จัดอันดับ: ${notRanked.join(", ")}`);
  if (d.result.rankedCount === 1) warnings.push("มีผู้เสนอราคาที่เข้าเกณฑ์จัดอันดับเพียงรายเดียว");
  const expired = d.quotes.filter((q) => q.expired).map((q) => q.vendorName);
  if (expired.length > 0) warnings.push(`ยืนราคาหมดอายุแล้ว: ${expired.join(", ")}`);
  if (d.items.some((i) => i.refUnitPrice != null)) warnings.push("ราคาที่เคยซื้อไม่ระบุว่ารวม VAT หรือไม่ — ส่วนต่างเทียบกับราคารวม VAT ของแต่ละร้าน");
  if (warnings.length > 0) sections.push({ type: "text", heading: "ข้อควรทราบ", value: warnings.join("\n"), minHeight: 0, emphasis: true });
  // ความสูงที่หน้า 1 ถูกกินไปก่อนถึงตารางรายการ (ข้อมูลใบ + คำเตือน) — ใช้คำนวณว่ารายการลงหน้า 1 ได้กี่แถว
  const fieldsSec = sections[0] as Extract<FormSection, { type: "fields" }>;
  const page1Head =
    SECTION_HEAD + fieldsSec.fields.reduce((h, f) => h + FIELD_ROW * Math.max(1, Math.ceil(((f.value ?? "").length + f.label.length) / 130)), 0) + SECTION_GAP +
    (warnings.length > 0 ? SECTION_HEAD + 18 + warnings.reduce((h, wn) => h + 16 * estimateLines(wn, 120), 0) + SECTION_GAP : 0);

  // ── ตาราง (แบ่งตามกลุ่มร้าน) ──
  const groups = chunkBalanced(d.quotes, MAX_VENDORS_PER_TABLE);
  groups.forEach((group, gi) => {
    const w = vendorColWidth(group.length);
    const headerOf = (q: PcQuote): string => {
      const r = rOf(q);
      const rank = r?.rank != null ? `อันดับ ${r.rank}` : "ไม่จัดอันดับ";
      return [q.vendorName, `${rank}${q.id === d.selectedQuoteId ? " [เสนอเลือก]" : ""}${q.blacklisted ? " (บัญชีดำ)" : ""}`].join("\n");
    };
    const vendorCols = (align: "right" | "center"): FormTableColumn[] => group.map((q) => ({ key: `v${q.id}`, label: headerOf(q), width: w, align }));
    const vk = (q: PcQuote) => `v${q.id}`;

    // 1) รายการและราคา — รายการยาวแบ่งเป็นตารางย่อย (ส่วนหัวตารางไม่ซ้ำเองข้ามหน้า) สรุปยอดอยู่ท้ายตารางย่อยสุดท้าย
    const itemRows: FormTableRow[] = d.items.map((it, i) => {
      const row: FormTableRow = {
        no: String(i + 1),
        item: it.description,
        qty: `${formatQty(it.quantity)}${it.unit ? ` ${it.unit}` : ""}`,
        ref: it.refUnitPrice != null ? formatMoney2(it.refUnitPrice) : "-",
      };
      for (const q of group) {
        const l = rOf(q)?.lines.find((x) => x.itemId === it.id);
        const model = q.lines.find((x) => x.itemId === it.id)?.offeredModel;
        let cell: FormTableCell;
        if (l?.state === "priced") {
          // "(ต่ำสุด)" ต่อท้ายราคาในบรรทัดเดียวกัน — แยกบรรทัดแล้วทุกแถวสูงขึ้นหนึ่งบรรทัด (ทุกแถวมีร้านที่ถูกสุดเสมอ) รายการเลยล้นหน้าเร็ว
          const lines = [
            `${formatMoney2(l.unitPrice)}${l.cheapest ? " (ต่ำสุด)" : ""}`,
            `รวม ${formatMoney2(l.lineTotal)}`,
            ...(l.refDeltaPct != null ? [`${l.refDeltaPct >= 0 ? "+" : ""}${l.refDeltaPct.toFixed(1)}% จากราคาเดิม`] : []),
            ...(model ? [`รุ่น: ${model}`] : []),
          ];
          cell = l.cheapest ? { text: lines.join("\n"), bold: true } : lines.join("\n");
        } else if (l?.state === "notOffered") cell = "ไม่เสนอ";
        else cell = "ยังไม่กรอก";
        row[vk(q)] = cell;
      }
      return row;
    });

    const blankFixed = { no: BLANK, qty: BLANK, ref: BLANK };
    const sumRow = (label: string, f: (q: PcQuote, r: QuoteResult | undefined) => string): FormTableRow => {
      const row: FormTableRow = { ...blankFixed, item: label };
      for (const q of group) row[vk(q)] = f(q, rOf(q));
      return row;
    };
    const summaryRows: FormTableRow[] = [
      sumRow("ส่วนลด", (_q, r) => (r && r.money.discount > 0 ? `-${formatMoney2(r.money.discount)}` : "-")),
      sumRow("ค่าใช้จ่ายอื่น (ค่าส่ง/ติดตั้ง)", (_q, r) => (r && r.money.otherCharges > 0 ? formatMoney2(r.money.otherCharges) : "-")),
      sumRow("VAT", (q, r) => (q.vatMode === "none" ? "ไม่จด VAT" : `${r ? formatMoney2(r.money.vat) : "-"}\n${q.vatMode === "inclusive" ? `รวมในราคาแล้ว (${q.vatRate}%)` : `เพิ่ม ${q.vatRate}%`}`)),
      sumRow("ยอดสุทธิ (รวม VAT)", (_q, r) => (r?.rankable ? `${formatMoney2(r.money.net)}${r.money.overridden ? "\n(ตามใบเสนอราคา)" : ""}` : "ไม่ครบ")),
    ];

    // ความสูงโดยประมาณของแต่ละแถวรายการ: บรรทัดมากสุดระหว่างชื่อรายการ (wrap ตามความกว้างคอลัมน์ที่เหลือ) กับเซลล์ราคาของร้าน
    const descChars = Math.max(14, Math.floor((762 - (24 + 56 + 76 + group.length * w) - 12) / 4.9));
    // ตัวอักษรต่อบรรทัดในคอลัมน์ร้าน (กว้าง w หัก padding 12) — ข้อความยาวอย่าง "รุ่น: …" จะ wrap ต้องนับเป็นหลายบรรทัด
    const vendorChars = Math.max(10, Math.floor((w - 12) / 4.9));
    const rowHeights = itemRows.map((row) => {
      const lines = Math.max(estimateLines(cellText(row.item), descChars), ...group.map((q) => estimateLines(cellText(row[vk(q)]), vendorChars)));
      return lines * LINE_H + ROW_PAD;
    });
    const headerH = Math.max(...group.map((q) => estimateLines(headerOf(q), 22))) * 12 + 9;
    const chrome = SECTION_HEAD + headerH;
    const summaryH = summaryRows.reduce((h, r) => h + Math.max(...group.map((q) => estimateLines(cellText(r[vk(q)]), vendorChars))) * LINE_H + ROW_PAD, 0);
    const firstBudget = PAGE_BODY - chrome - (gi === 0 ? page1Head : 0);
    const itemChunks = packRows(rowHeights, firstBudget, PAGE_BODY - chrome, summaryH).map((idx) => idx.map((i) => itemRows[i]));
    const cols1: FormTableColumn[] = [
      { key: "no", label: "ข้อ", width: 24, align: "center" },
      { key: "item", label: "รายการ" },
      { key: "qty", label: "จำนวน", width: 56, align: "center" },
      { key: "ref", label: "ราคาที่เคยซื้อ", width: 76, align: "right" },
      ...vendorCols("right"),
    ];
    itemChunks.forEach((rows, ci) => {
      const last = ci === itemChunks.length - 1;
      sections.push({
        type: "table",
        compact: true,
        heading: ci === 0 ? `รายการและราคาต่อหน่วย${groups.length > 1 ? ` (ร้านกลุ่มที่ ${gi + 1}/${groups.length})` : ""}` : "รายการและราคาต่อหน่วย (ต่อ)",
        columns: cols1,
        rows: last ? [...rows, ...summaryRows] : rows,
        emphasisRows: last ? [rows.length + summaryRows.length - 1] : undefined,
        pageBreakBefore: ci > 0 || (gi > 0 && ci === 0),
      });
    });

    // 2) เงื่อนไขและคะแนน — ขึ้นหน้าใหม่เสมอ ความกว้างคอลัมน์ร้านเท่าตารางแรก
    const lbl = (label: string, f: (q: PcQuote, r: QuoteResult | undefined) => string): FormTableRow => {
      const row: FormTableRow = { label };
      for (const q of group) row[vk(q)] = f(q, rOf(q));
      return row;
    };
    const score = (label: string, k: "price" | "delivery" | "warranty" | "quality", wt: number) =>
      lbl(`${label} (${wt}%)`, (_q, r) => (r?.scores ? formatScore(r.scores[k]) : "-"));
    const rows2: FormTableRow[] = [
      lbl("ระยะส่งมอบ", (q) => (q.deliveryDays != null ? `${q.deliveryDays} วัน` : "ไม่ระบุ")),
      lbl("รับประกัน", (q) => (q.warrantyMonths != null ? `${q.warrantyMonths} เดือน` : "ไม่ระบุ")),
      // ตัดข้อความยาว — ตารางนี้ต้องลงหน้าเดียว (ล้นแล้วได้หน้าไม่มีหัวกระดาษ) ข้อความเต็มดูได้ในระบบ/ใบเสนอราคาที่แนบ
      lbl("เงื่อนไขชำระเงิน", (q) => (q.paymentTerms ? (q.paymentTerms.length > 60 ? `${q.paymentTerms.slice(0, 57)}...` : q.paymentTerms) : "ไม่ระบุ")),
      lbl("แบบ VAT ของใบเสนอราคา", (q) => VAT_MODE_LABEL[q.vatMode]),
      lbl("ยืนราคาถึง", (q) => (q.validUntilKey ? `${dateOfKey(q.validUntilKey)}${q.expired ? "\n(หมดอายุ)" : ""}` : "ไม่ระบุ")),
      lbl("เอกสารใบเสนอราคาที่แนบ", (q) => (q.attachments.length > 0 ? `แนบ ${q.attachments.length} ไฟล์` : "ไม่ได้แนบ")),
      score("คะแนนราคา", "price", weights.price),
      score("คะแนนส่งมอบ", "delivery", weights.delivery),
      score("คะแนนรับประกัน", "warranty", weights.warranty),
      score("คะแนนคุณภาพ", "quality", weights.quality),
      lbl("คะแนนรวม", (_q, r) => (r?.total != null ? formatScore(r.total) : "-")),
      lbl("อันดับ", (q, r) => `${r?.rank != null ? `อันดับ ${r.rank}` : "ไม่จัดอันดับ"}${q.id === d.selectedQuoteId ? "\n[เสนอเลือก]" : ""}`),
    ];
    sections.push({
      type: "table",
      compact: true,
      heading: `เงื่อนไขและคะแนน${groups.length > 1 ? ` (ร้านกลุ่มที่ ${gi + 1}/${groups.length})` : ""}`,
      columns: [{ key: "label", label: "เกณฑ์ / เงื่อนไข" }, ...vendorCols("center")],
      rows: rows2,
      emphasisRows: [rows2.length - 2, rows2.length - 1],
      pageBreakBefore: true,
    });
  });

  sections.push({
    type: "terms",
    pageBreakBefore: true, // ไปอยู่หน้าเดียวกับข้อสรุป+ช่องเซ็นเสมอ (ดูคำเตือนเรื่องหน้าล้นที่หัวไฟล์)
    keepTogether: true, // กล่องสั้น 5 ข้อ — ฉีกข้ามหน้าแล้วอ่านยาก (เจอจริงตอนตรวจ PDF) ให้ยกไปทั้งกล่องถ้าไม่พอ
    heading: "หมายเหตุวิธีคำนวณ",
    // ข้อละบรรทัดเดียว (ดูเหตุผลที่หัวไฟล์) — ห้ามรวมหลายสูตรไว้ในข้อเดียวจนต้อง wrap
    items: [
      `คะแนนรวม = ราคา × ${weights.price}% + ส่งมอบ × ${weights.delivery}% + รับประกัน × ${weights.warranty}% + คุณภาพ × ${weights.quality}% (แต่ละเกณฑ์เต็ม 100)`,
      "คะแนนราคา = ยอดสุทธิรวม VAT ต่ำสุด ÷ ยอดสุทธิของร้านนั้น × 100",
      "คะแนนส่งมอบ = (วันที่เร็วสุด + 1) ÷ (วันของร้านนั้น + 1) × 100",
      "คะแนนรับประกัน = เดือนของร้านนั้น ÷ เดือนสูงสุด × 100 · คะแนนคุณภาพ = ที่ผู้จัดทำให้ 0 ถึง 100",
      "ราคาแบบยังไม่รวม VAT ถูกบวก VAT ก่อนเทียบ · จัดอันดับเฉพาะร้านที่เสนอครบ · ผู้พิจารณาเป็นผู้เลือกร้านเอง",
    ],
  });

  // ── ข้อสรุป (ติดไปกับช่องเซ็นเสมอ) ──
  const rankText = selectedResult?.rank != null ? `อันดับ ${selectedResult.rank}` : "ไม่มีอันดับ";
  const signatureNote = selected
    ? `สรุปผลการพิจารณา: เสนอเลือก ${selected.vendorName} (${rankText})${selectedResult?.rankable ? ` ยอดสุทธิ ${formatMoney2(selectedResult.money.net)} บาท` : ""}${d.selectionReason ? ` เหตุผล: ${d.selectionReason}` : ""}`
    : "ฉบับร่าง: ยังไม่ได้เลือกร้านที่ชนะ — เมื่อเลือกผู้ชนะในระบบแล้วจึงพิมพ์ฉบับสรุปเพื่อลงนาม";

  const signatures: FormSignature[] = [
    { role: "ผู้จัดทำ", mode: "blank", nameValue: preparedBy.name ?? undefined, lines: [{ label: "ตำแหน่ง", value: preparedBy.jobTitle ?? undefined }] },
    { role: "ผู้ตรวจสอบ", mode: "blank", lines: [{ label: "ตำแหน่ง" }] },
    { role: "ผู้อนุมัติ", mode: "blank", lines: [{ label: "ตำแหน่ง" }] },
  ];

  return {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: selected ? "ใบเปรียบเทียบราคา" : "ใบเปรียบเทียบราคา (ฉบับร่าง)",
    formCode: d.compareNo,
    date: formatDate(printedAt),
    logo: true,
    accent: PRICE_COMPARE_ACCENT,
    orientation: "landscape",
    sections,
    signatures,
    signatureNote,
    footer: `${d.compareNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed Nexus`,
  };
}
