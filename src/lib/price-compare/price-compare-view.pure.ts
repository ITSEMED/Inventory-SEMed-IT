/**
 * ตรรกะของหน้าจอเปรียบเทียบราคาที่ไม่ผูกกับ React/Prisma — ทดสอบได้ตรง ๆ
 * (สูตรเงิน/คะแนน/อันดับอยู่ที่ price-compare.pure.ts ไฟล์นี้แค่จัดรูปผลลัพธ์นั้นให้หน้าจอ)
 */
import { normalizeVendorName } from "@/lib/vendor-name";
import type { ComparisonResult, QuoteResult, Scores, VatMode, Weights } from "./price-compare.pure";

export const CRITERIA: { key: keyof Weights; label: string }[] = [
  { key: "price", label: "ราคา" },
  { key: "delivery", label: "ส่งมอบ" },
  { key: "warranty", label: "รับประกัน" },
  { key: "quality", label: "คุณภาพ" },
];

/** คีย์ของ AppSetting ที่เก็บน้ำหนักคะแนนเริ่มต้นของใบใหม่ (JSON ของ Weights) */
export const DEFAULT_WEIGHTS_SETTING_KEY = "price_compare_default_weights";

// ── ขั้นของใบ ──────────────────────────────────────────────────────────────────────────────

/** 1 รายการที่จะซื้อ → 2 ใบเสนอราคา → 3 เลือกผู้ชนะ → 4 พิมพ์แนบผู้บริหาร */
export type SheetStep = 1 | 2 | 3 | 4;

export function sheetStep(s: { itemCount: number; rankedCount: number; locked: boolean }): SheetStep {
  if (s.locked) return 4;
  if (s.itemCount === 0) return 1;
  if (s.rankedCount === 0) return 2;
  return 3;
}

// ── การ์ดร้าน ──────────────────────────────────────────────────────────────────────────────

/** เรียงตามอันดับ ร้านที่ไม่ถูกจัดอันดับอยู่ท้าย ตามลำดับที่กรอก */
export function byRank(quotes: QuoteResult[]): QuoteResult[] {
  return quotes
    .map((q, i) => ({ q, i }))
    .sort((a, b) => (a.q.rank ?? Number.MAX_SAFE_INTEGER) - (b.q.rank ?? Number.MAX_SAFE_INTEGER) || a.i - b.i)
    .map((x) => x.q);
}

/** คะแนนรวมแยกเป็นส่วนของแต่ละเกณฑ์ (คะแนนเกณฑ์ × น้ำหนัก ÷ 100) — ผลรวมเท่ากับคะแนนรวม */
export function scoreParts(scores: Scores, weights: Weights): { key: keyof Weights; label: string; points: number }[] {
  return CRITERIA.map((c) => ({ key: c.key, label: c.label, points: (scores[c.key] * weights[c.key]) / 100 }));
}

/** ยอดสุทธิต่ำสุดของร้านที่ถูกจัดอันดับ — ไม่มีร้านที่จัดอันดับได้ = null */
export function cheapestNet(result: ComparisonResult): number | null {
  const nets = result.quotes.filter((q) => q.rankable).map((q) => q.money.net);
  return nets.length ? Math.min(...nets) : null;
}

// ── ช่วงราคา (หน้ารายการ) ──────────────────────────────────────────────────────────────────

export type PriceLadder = {
  min: number;
  max: number;
  /** (สูงสุด − ต่ำสุด) ÷ ต่ำสุด × 100 */
  spreadPct: number;
  /** ตำแหน่ง 0–100 บนเส้น ซ้ายสุดคือถูกสุด */
  points: { vendorName: string; net: number; pos: number; highlight: boolean }[];
};

/**
 * จุดบนเส้นของร้านที่มียอดครบ — ต้องมีอย่างน้อย 2 ร้านจึงมีช่วงให้เทียบ
 * จุดเน้น = ร้านที่ถูกเลือก ถ้ายังไม่เลือกคือร้านอันดับ 1
 */
export function priceLadder(result: ComparisonResult, selectedQuoteId: number | null): PriceLadder | null {
  const ok = result.quotes.filter((q) => q.rankable);
  if (ok.length < 2) return null;
  const nets = ok.map((q) => q.money.net);
  const min = Math.min(...nets), max = Math.max(...nets);
  const span = max - min;
  const hasSelected = selectedQuoteId != null && ok.some((q) => q.quoteId === selectedQuoteId);
  return {
    min, max,
    spreadPct: min > 0 ? (span / min) * 100 : 0,
    points: ok.map((q) => ({
      vendorName: q.vendorName, net: q.money.net,
      pos: span > 0 ? ((q.money.net - min) / span) * 100 : 0,
      highlight: hasSelected ? q.quoteId === selectedQuoteId : q.rank === 1,
    })),
  };
}

// ── รายการแนะนำชื่อร้าน ────────────────────────────────────────────────────────────────────

/** เรียงแบบเดียวกันทุกเครื่อง (ไม่ขึ้นกับ ICU ของ runtime): ตัวพิมพ์ไม่มีผล อังกฤษก่อนไทย เหมือนลำดับของทะเบียนผู้ขาย */
const byName = (a: string, b: string): number => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; };

export type VendorSuggestion = {
  name: string;
  /** register = อยู่ในทะเบียนผู้ขาย · past = เคยพิมพ์ไว้ในใบเปรียบเทียบอื่น (ไม่อยู่ในทะเบียน) */
  source: "register" | "past";
  blacklisted: boolean;
};

/**
 * รวมชื่อจากทะเบียนผู้ขายกับชื่อที่เคยพิมพ์ในใบเสนอราคา — ชื่อที่ตรงกับทะเบียนหลัง normalize ไม่ขึ้นซ้ำ
 * ชื่อร้านยังเป็นข้อความอิสระ (ADR 0022) รายการนี้แค่ช่วยพิมพ์ ไม่ได้ผูกร้านกับทะเบียน
 */
export function buildVendorSuggestions(register: { name: string; status: string }[], pastNames: string[]): VendorSuggestion[] {
  const seen = new Set<string>();
  const out: VendorSuggestion[] = [];
  for (const v of [...register].sort((a, b) => byName(a.name, b.name))) {
    const key = normalizeVendorName(v.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ name: v.name, source: "register", blacklisted: v.status === "blacklist" });
  }
  for (const raw of [...pastNames].sort(byName)) {
    const name = raw.trim();
    const key = normalizeVendorName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, source: "past", blacklisted: false });
  }
  return out;
}

export function filterVendorSuggestions(list: VendorSuggestion[], query: string): VendorSuggestion[] {
  const key = normalizeVendorName(query.trim());
  return key ? list.filter((s) => normalizeVendorName(s.name).includes(key)) : list;
}

export function findVendorSuggestion(list: VendorSuggestion[], name: string): VendorSuggestion | undefined {
  const key = normalizeVendorName(name.trim());
  return key ? list.find((s) => normalizeVendorName(s.name) === key) : undefined;
}

// ── ประวัติราคาของร้าน ─────────────────────────────────────────────────────────────────────

export type QuoteHistoryLine = {
  description: string;
  unit: string | null;
  unitPrice: number;
  vatMode: VatMode;
  compareNo: string;
  /** วันที่ใบเสนอราคา ถ้าไม่ได้กรอกใช้วันที่สร้างใบเปรียบเทียบ (yyyy-mm-dd) */
  dateKey: string;
};

/** ชื่อรายการเป็นข้อความอิสระ — ถือว่าเป็นของชิ้นเดียวกันเมื่อตรงกันหลังตัดช่องว่างซ้ำและตัวพิมพ์เท่านั้น (ไม่เดาแบบคล้ายกัน) */
export function normalizeItemName(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/** บรรทัดล่าสุดที่ชื่อรายการตรงกัน (lines ต้องเรียงใหม่ไปเก่ามาแล้ว) */
export function latestHistoryFor(lines: QuoteHistoryLine[], description: string): QuoteHistoryLine | undefined {
  const key = normalizeItemName(description);
  return key ? lines.find((l) => normalizeItemName(l.description) === key) : undefined;
}

export function filterHistory(lines: QuoteHistoryLine[], query: string): QuoteHistoryLine[] {
  const key = normalizeItemName(query);
  return key ? lines.filter((l) => normalizeItemName(l.description).includes(key)) : lines;
}
