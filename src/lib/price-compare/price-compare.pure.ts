import { VAT_PERCENT } from "@/lib/software/annual-cost";

/**
 * เครื่องมือเปรียบเทียบราคา — ตรรกะคำนวณล้วน (ไม่มี IO/React/Prisma) ใช้ร่วมกันทั้งหน้าจอ ไดอะล็อก และใบพิมพ์ PDF
 * เพื่อให้ตัวเลขบนจอกับบนกระดาษที่เซ็นแล้วเป็นตัวเดียวกันเสมอ — ห้ามคำนวณซ้ำที่อื่น
 *
 * กติกา (ตกลงกับผู้ใช้ + ตรวจกับภาพตัวอย่างแล้ว ดู price-compare.pure.test.ts):
 * - เงินคิดเป็น "สตางค์จำนวนเต็ม" ปัด VAT ครั้งเดียวท้ายสุด (กันเศษลอยตัว)
 * - ยอดสุทธิ = (ยอดรวมรายการ − ส่วนลด + ค่าใช้จ่ายอื่น) แล้วตามแบบ VAT:
 *     exclusive → × (1+อัตรา) · inclusive → ยอดเดิม (แถว VAT คิดย้อน) · none → ยอดเดิม (ร้านไม่จด VAT)
 *   จัดอันดับจาก "ยอดสุทธิที่จ่ายจริงรวม VAT" (สมมติฐานตาม ADR 0022: องค์กรไม่ขอคืนภาษีซื้อ)
 * - ร้านที่เสนอไม่ครบ/ยังกรอกไม่ครบ ไม่ถูกนำไปคิดค่าต่ำสุด/สูงสุดของเกณฑ์ใด และไม่ถูกจัดอันดับ
 *   ("ยังไม่กรอก" กับ "ร้านไม่เสนอ" คนละความหมาย — notOffered แยกจาก unitPrice = null)
 */

export type VatMode = "exclusive" | "inclusive" | "none";

export const MAX_ITEMS = 30;
export const MAX_QUOTES = 8;
/** อัตรา VAT ตั้งต้นของใบเสนอราคาใหม่ (%) — มาจากค่าเดียวของระบบ (software/annual-cost.ts) · แต่ละใบเก็บอัตราของตัวเอง */
export const DEFAULT_VAT_RATE = VAT_PERCENT;

export type Weights = { price: number; delivery: number; warranty: number; quality: number };
export const DEFAULT_WEIGHTS: Weights = { price: 50, delivery: 15, warranty: 15, quality: 20 };

export type ItemInput = { id: number; quantity: number; refUnitPrice?: number | null };
export type LineInput = { itemId: number; unitPrice: number | null; notOffered: boolean };
export type QuoteInput = {
  id: number;
  vendorName: string;
  vatMode: VatMode;
  vatRate: number;
  discount: number;
  otherCharges: number;
  netOverride: number | null;
  deliveryDays: number | null;
  warrantyMonths: number | null;
  qualityScore: number | null;
  sortOrder: number;
  lines: LineInput[];
};

export type LineState = "priced" | "notOffered" | "missing";
export type Completeness = "complete" | "notOffered" | "missing";

export type LineResult = {
  itemId: number;
  state: LineState;
  unitPrice: number | null;
  /** ราคาต่อหน่วยรวม VAT (ฐานเดียวกันทุกร้าน — ใช้เทียบ "ถูกสุด" และส่วนต่างจากราคาที่เคยซื้อ) */
  normalizedUnitPrice: number | null;
  lineTotal: number | null;
  cheapest: boolean;
  /** (ราคารวม VAT − ราคาที่เคยซื้อ) / ราคาที่เคยซื้อ × 100 — ไม่มีราคาอ้างอิง = null */
  refDeltaPct: number | null;
};

export type Money = {
  subtotal: number;
  discount: number;
  otherCharges: number;
  /** ยอดก่อน VAT/ยอดที่ใช้คิด VAT = subtotal − discount + otherCharges */
  base: number;
  vat: number;
  net: number;
  /** ยอดสุทธิที่ระบบคิดเอง (ก่อนถูก netOverride ทับ) */
  netComputed: number;
  overridden: boolean;
};

export type Scores = { price: number; delivery: number; warranty: number; quality: number };

export type QuoteResult = {
  quoteId: number;
  vendorName: string;
  vatMode: VatMode;
  vatRate: number;
  lines: LineResult[];
  completeness: Completeness;
  missingCount: number;
  notOfferedCount: number;
  invalidReason: string | null;
  money: Money;
  /** ครบทุกรายการ + ยอดถูกต้อง = เข้าสู่การจัดอันดับ */
  rankable: boolean;
  rank: number | null;
  scores: Scores | null;
  total: number | null;
  /** เตือนสั้น ๆ ต่อร้าน เช่น "ไม่ระบุระยะส่งมอบ" */
  flags: string[];
  /** อันดับ 1 แต่เป็นผู้เสนอราคารายเดียวที่เข้าเกณฑ์ */
  soleQuote: boolean;
};

export type ComparisonResult = {
  quotes: QuoteResult[];
  rankedCount: number;
};

const toSatang = (baht: number): number => Math.round(baht * 100);
const fromSatang = (s: number): number => s / 100;

/** ราคาต่อหน่วยรวม VAT เป็นสตางค์ — exclusive บวก VAT, inclusive/none คงเดิม */
function normalizedUnitSatang(unitPrice: number, vatMode: VatMode, vatRate: number): number {
  const s = unitPrice * 100;
  return vatMode === "exclusive" ? s * (1 + vatRate / 100) : s;
}

export function computeMoney(
  subtotalSatang: number,
  q: Pick<QuoteInput, "vatMode" | "vatRate" | "discount" | "otherCharges" | "netOverride">,
): { money: Money; invalidReason: string | null } {
  const discount = toSatang(q.discount);
  const otherCharges = toSatang(q.otherCharges);
  const base = subtotalSatang - discount + otherCharges;
  let vat = 0;
  let netComputed = base;
  if (q.vatMode === "exclusive") {
    vat = Math.round((base * q.vatRate) / 100);
    netComputed = base + vat;
  } else if (q.vatMode === "inclusive") {
    vat = Math.round((base * q.vatRate) / (100 + q.vatRate));
  }
  const overridden = q.netOverride != null && q.netOverride > 0;
  const net = overridden ? toSatang(q.netOverride as number) : netComputed;

  let invalidReason: string | null = null;
  if (discount > subtotalSatang) invalidReason = "ส่วนลดมากกว่ายอดรวมรายการ";
  else if (base <= 0) invalidReason = "ยอดสุทธิต้องมากกว่า 0";

  return {
    money: {
      subtotal: fromSatang(subtotalSatang), discount: fromSatang(discount), otherCharges: fromSatang(otherCharges),
      base: fromSatang(base), vat: fromSatang(vat), net: fromSatang(net), netComputed: fromSatang(netComputed), overridden,
    },
    invalidReason,
  };
}

/** น้ำหนักต้องเป็นจำนวนเต็ม 0–100 และรวมกัน 100 พอดี — คืนข้อความ error หรือ null (ผ่าน) */
export function assessWeights(w: Weights): string | null {
  const vals = [w.price, w.delivery, w.warranty, w.quality];
  if (vals.some((v) => !Number.isInteger(v) || v < 0 || v > 100)) return "น้ำหนักแต่ละเกณฑ์ต้องเป็นจำนวนเต็ม 0–100";
  const sum = vals.reduce((a, b) => a + b, 0);
  if (sum !== 100) return `น้ำหนักรวมต้องเป็น 100 (ตอนนี้ ${sum})`;
  return null;
}

/** เกณฑ์แบบสัมพัทธ์ (ส่งมอบ/รับประกัน): ทุกร้านค่าเท่ากัน (รวมว่างหมด) = ไม่มีใครต่างจากใคร ให้ 100 เท่ากัน */
function allEqual(values: (number | null)[]): boolean {
  return values.every((v) => v === values[0]);
}

export function computeComparison(items: ItemInput[], quotes: QuoteInput[], weights: Weights): ComparisonResult {
  // ── 1) แต่ละร้าน: สถานะรายบรรทัด ยอดเงิน ความครบ ────────────────────────────────────────────
  const partial = quotes.map((q) => {
    const lineByItem = new Map(q.lines.map((l) => [l.itemId, l]));
    let subtotal = 0;
    let missingCount = 0;
    let notOfferedCount = 0;
    const lines: LineResult[] = items.map((it) => {
      const l = lineByItem.get(it.id);
      let state: LineState = "missing";
      if (l?.notOffered) state = "notOffered";
      else if (l && l.unitPrice != null) state = "priced";
      if (state === "missing") missingCount++;
      if (state === "notOffered") notOfferedCount++;
      const unitPrice = state === "priced" ? (l!.unitPrice as number) : null;
      const lineSatang = unitPrice != null ? Math.round(unitPrice * 100 * it.quantity) : null;
      if (lineSatang != null) subtotal += lineSatang;
      const norm = unitPrice != null ? normalizedUnitSatang(unitPrice, q.vatMode, q.vatRate) : null;
      const ref = it.refUnitPrice ?? null;
      return {
        itemId: it.id, state, unitPrice,
        normalizedUnitPrice: norm != null ? norm / 100 : null,
        lineTotal: lineSatang != null ? fromSatang(lineSatang) : null,
        cheapest: false,
        refDeltaPct: norm != null && ref != null && ref > 0 ? ((norm / 100 - ref) / ref) * 100 : null,
      };
    });
    const completeness: Completeness = missingCount > 0 ? "missing" : notOfferedCount > 0 ? "notOffered" : "complete";
    const { money, invalidReason } = computeMoney(subtotal, q);
    // ร้านที่ยังไม่ครบ ยอดที่คำนวณได้เป็นแค่ยอดบางส่วน — ไม่ตัดสินว่า "ไม่ถูกต้อง" (ยังกรอกไม่เสร็จ)
    const invalid = completeness === "complete" ? invalidReason : null;
    const rankable = completeness === "complete" && invalid == null && money.net > 0;
    return { q, lines, completeness, missingCount, notOfferedCount, money, invalidReason: invalid, rankable };
  });

  // ── 2) "ถูกสุดต่อรายการ" — เทียบบนราคารวม VAT เท่ากันทุกร้าน และต้องมีอย่างน้อย 2 ร้านที่เสนอราคา ─────
  for (const it of items) {
    const priced = partial.flatMap((p) => {
      const l = p.lines.find((x) => x.itemId === it.id);
      return l && l.normalizedUnitPrice != null ? [{ line: l, v: toSatang(l.normalizedUnitPrice) }] : [];
    });
    if (priced.length < 2) continue;
    const min = Math.min(...priced.map((x) => x.v));
    for (const x of priced) if (x.v === min) x.line.cheapest = true;
  }

  // ── 3) คะแนนรายเกณฑ์ — คิดเฉพาะร้านที่เข้าเกณฑ์จัดอันดับ ────────────────────────────────────────
  const ranked = partial.filter((p) => p.rankable);
  const minNet = ranked.length ? Math.min(...ranked.map((p) => p.money.net)) : 0;
  const deliveries = ranked.map((p) => p.q.deliveryDays);
  const warranties = ranked.map((p) => p.q.warrantyMonths);
  const deliveryAllEqual = allEqual(deliveries);
  const warrantyAllEqual = allEqual(warranties);
  const minDays = Math.min(...deliveries.filter((d): d is number => d != null));
  const maxMonths = Math.max(...warranties.filter((m): m is number => m != null));

  const scored = partial.map((p) => {
    if (!p.rankable) return { ...p, scores: null as Scores | null, total: null as number | null, flags: [] as string[] };
    const flags: string[] = [];
    const price = (minNet / p.money.net) * 100;

    let delivery = 100;
    if (!deliveryAllEqual) {
      if (p.q.deliveryDays == null) { delivery = 0; flags.push("ไม่ระบุระยะส่งมอบ"); }
      else delivery = ((minDays + 1) / (p.q.deliveryDays + 1)) * 100;
    }

    let warranty = 100;
    if (!warrantyAllEqual && Number.isFinite(maxMonths) && maxMonths > 0) {
      if (p.q.warrantyMonths == null) { warranty = 0; flags.push("ไม่ระบุรับประกัน"); }
      else warranty = (p.q.warrantyMonths / maxMonths) * 100;
    }

    // คุณภาพกรอกเอง (สัมบูรณ์ 0–100) — ว่าง = 0 และเตือนเมื่อมีน้ำหนัก
    const quality = p.q.qualityScore ?? 0;
    if (p.q.qualityScore == null && weights.quality > 0) flags.push("ยังไม่ให้คะแนนคุณภาพ");

    const scores: Scores = { price, delivery, warranty, quality };
    const total =
      (price * weights.price + delivery * weights.delivery + warranty * weights.warranty + quality * weights.quality) / 100;
    return { ...p, scores, total, flags };
  });

  // ── 4) จัดอันดับจากคะแนนรวมไม่ปัด · เสมอ → ยอดสุทธิต่ำกว่า → ลำดับที่กรอก ───────────────────────────
  const order = scored
    .filter((s) => s.total != null)
    .sort((a, b) => b.total! - a.total! || a.money.net - b.money.net || a.q.sortOrder - b.q.sortOrder || a.q.id - b.q.id);
  const rankOf = new Map(order.map((s, i) => [s.q.id, i + 1]));

  return {
    rankedCount: order.length,
    quotes: scored.map((s) => ({
      quoteId: s.q.id, vendorName: s.q.vendorName, vatMode: s.q.vatMode, vatRate: s.q.vatRate,
      lines: s.lines, completeness: s.completeness, missingCount: s.missingCount, notOfferedCount: s.notOfferedCount,
      invalidReason: s.invalidReason, money: s.money, rankable: s.rankable,
      rank: rankOf.get(s.q.id) ?? null, scores: s.scores, total: s.total, flags: s.flags,
      soleQuote: order.length === 1 && rankOf.get(s.q.id) === 1,
    })),
  };
}

/** วันยืนราคาหมดแล้วหรือยัง — เทียบด้วย yyyy-mm-dd (ไม่เรียก Date.now ที่นี่ ผู้เรียกส่ง todayKey เข้ามา) */
export function isQuoteExpired(validUntilKey: string | null, todayKey: string): boolean {
  return !!validUntilKey && validUntilKey < todayKey;
}

export type SelectionAssessment = { error: string | null; reasons: string[]; reasonRequired: boolean };

/**
 * ตัดสินว่าเลือกร้านนี้เป็นผู้ชนะได้ไหม และต้องกรอกเหตุผลไหม
 * บังคับเหตุผลเมื่อ: ไม่ใช่อันดับ 1 · ร้านเสนอไม่ครบ/ยอดไม่ถูกต้อง (ไม่มีอันดับ) · ร้านติดบัญชีดำ · ยืนราคาหมดอายุแล้ว
 */
export function assessSelection(input: {
  result: QuoteResult | undefined;
  reason: string | null | undefined;
  blacklisted: boolean;
  expired: boolean;
}): SelectionAssessment {
  const { result } = input;
  if (!result) return { error: "ไม่พบใบเสนอราคานี้", reasons: [], reasonRequired: false };
  const reasons: string[] = [];
  if (result.rank == null) reasons.push(result.invalidReason ?? "ใบเสนอราคายังไม่ครบ จึงไม่มีอันดับ");
  else if (result.rank !== 1) reasons.push(`ไม่ใช่อันดับ 1 (อันดับ ${result.rank})`);
  if (input.blacklisted) reasons.push("ร้านนี้อยู่ในบัญชีดำของทะเบียนผู้ขาย");
  if (input.expired) reasons.push("วันยืนราคาของใบเสนอราคานี้หมดอายุแล้ว");
  const reasonRequired = reasons.length > 0;
  if (reasonRequired && !input.reason?.trim()) {
    return { error: `ต้องระบุเหตุผลที่เลือกร้านนี้ (${reasons.join(" · ")})`, reasons, reasonRequired };
  }
  return { error: null, reasons, reasonRequired };
}

export type ScoreSnapshotRow = {
  quoteId: number; vendorName: string; net: number; total: number | null; rank: number | null; scores: Scores | null;
};

/** แช่คะแนน/อันดับ ณ ตอนเลือกผู้ชนะ — ใบที่เซ็นแล้วต้องไม่เปลี่ยนตามสูตรที่แก้ภายหลัง */
export function buildScoreSnapshot(result: ComparisonResult, weights: Weights): { weights: Weights; rows: ScoreSnapshotRow[] } {
  return {
    weights,
    rows: result.quotes.map((q) => ({
      quoteId: q.quoteId, vendorName: q.vendorName, net: q.money.net, total: q.total, rank: q.rank, scores: q.scores,
    })),
  };
}

/**
 * ใบที่ล็อกแล้ว (เลือกผู้ชนะแล้ว) แสดง "คะแนน/อันดับ ณ ตอนเลือก" จาก scoreSnapshot แทนค่าที่คำนวณสด — ใบที่เซ็นแล้วต้องไม่เปลี่ยน
 * ตามสูตรที่แก้ภายหลัง · ยอดเงิน/สถานะความครบยังมาจากข้อมูลจริง (ล็อกแล้วแก้ไม่ได้ จึงตรงกับตอนเลือกอยู่แล้ว)
 * รับ snapshot เป็น unknown (มาจากคอลัมน์ JSON) — รูปแบบไม่ถูกต้อง = คืนค่าคำนวณสดเดิมไม่แตะ
 */
export function applySnapshot(result: ComparisonResult, snapshot: unknown): ComparisonResult {
  const rows = (snapshot as { rows?: unknown } | null)?.rows;
  if (!Array.isArray(rows)) return result;
  const byId = new Map<number, ScoreSnapshotRow>();
  for (const r of rows) {
    const x = r as Partial<ScoreSnapshotRow> | null;
    if (x && typeof x.quoteId === "number") byId.set(x.quoteId, x as ScoreSnapshotRow);
  }
  if (byId.size === 0) return result;
  return {
    ...result,
    quotes: result.quotes.map((q) => {
      const snap = byId.get(q.quoteId);
      if (!snap) return q;
      return { ...q, rank: snap.rank ?? null, total: snap.total ?? null, scores: snap.scores ?? null };
    }),
  };
}

/** เงินทศนิยม 2 ตำแหน่งคงที่ (formatCurrency เดิมให้ 0 ตำแหน่ง ใช้กับตารางเทียบราคาไม่ได้ — ฿65,270 ข้าง ฿66,104.6) */
export function formatMoney2(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "-";
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** คะแนน 1 ตำแหน่งทศนิยม (แสดงผลเท่านั้น — จัดอันดับใช้ค่าไม่ปัด) */
export function formatScore(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "-";
  return n.toFixed(1);
}

export function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
}

export const VAT_MODE_LABEL: Record<VatMode, string> = {
  exclusive: "ราคายังไม่รวม VAT",
  inclusive: "ราคารวม VAT แล้ว",
  none: "ร้านไม่จด VAT",
};

// ── ตรวจข้อมูลฟอร์ม (ใช้ซ้ำทั้งไดอะล็อกฝั่งผู้ใช้และ server action — คืน error รายช่องให้ขึ้นใต้ช่องที่ผิดตรงจุด) ────────────

/** คอลัมน์เงินเป็น Decimal(12,2) */
export const MAX_MONEY = 9_999_999_999.99;

const isMoney = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n >= 0 && n <= MAX_MONEY;
const isIntIn = (n: number | null | undefined, min: number, max: number): boolean =>
  n != null && Number.isInteger(n) && n >= min && n <= max;

export type ItemDraftRow = { description: string; quantity: number | null; refUnitPrice: number | null };

/** key ของ error: "items" (จำนวนรายการ) · `desc-${i}` · `qty-${i}` · `ref-${i}` โดย i = ลำดับแถว (เริ่ม 0) */
export function validateItemsDraft(rows: ItemDraftRow[]): Record<string, string> {
  const errors: Record<string, string> = {};
  if (rows.length === 0) errors.items = "ต้องมีอย่างน้อย 1 รายการ";
  if (rows.length > MAX_ITEMS) errors.items = `เพิ่มได้ไม่เกิน ${MAX_ITEMS} รายการต่อใบ`;
  rows.forEach((r, i) => {
    if (!r.description.trim()) errors[`desc-${i}`] = "กรอกชื่อรายการ";
    else if (r.description.trim().length > 300) errors[`desc-${i}`] = "ชื่อรายการยาวเกิน 300 ตัวอักษร";
    if (r.quantity == null || !Number.isFinite(r.quantity) || r.quantity <= 0 || r.quantity > 99_999_999) errors[`qty-${i}`] = "จำนวนต้องมากกว่า 0";
    if (r.refUnitPrice != null && !isMoney(r.refUnitPrice)) errors[`ref-${i}`] = "ราคาที่เคยซื้อไม่ถูกต้อง";
  });
  return errors;
}

export type QuoteDraft = {
  vendorName: string;
  vatRate: number;
  discount: number;
  otherCharges: number;
  netOverride: number | null;
  deliveryDays: number | null;
  warrantyMonths: number | null;
  qualityScore: number | null;
  lines: { itemId: number; unitPrice: number | null; notOffered: boolean }[];
};

/** key ของ error: vendorName · vatRate · discount · otherCharges · netOverride · deliveryDays · warrantyMonths · qualityScore · `price-${itemId}` */
export function validateQuoteDraft(d: QuoteDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!d.vendorName.trim()) errors.vendorName = "กรอกชื่อร้าน";
  else if (d.vendorName.trim().length > 200) errors.vendorName = "ชื่อร้านยาวเกิน 200 ตัวอักษร";
  if (!(Number.isFinite(d.vatRate) && d.vatRate >= 0 && d.vatRate <= 100)) errors.vatRate = "อัตรา VAT ต้องอยู่ระหว่าง 0–100";
  if (!isMoney(d.discount)) errors.discount = "ส่วนลดต้องเป็นตัวเลขตั้งแต่ 0";
  if (!isMoney(d.otherCharges)) errors.otherCharges = "ค่าใช้จ่ายอื่นต้องเป็นตัวเลขตั้งแต่ 0";
  if (d.netOverride != null && !(isMoney(d.netOverride) && d.netOverride > 0)) errors.netOverride = "ยอดสุทธิตามใบเสนอราคาต้องมากกว่า 0";
  if (d.deliveryDays != null && !isIntIn(d.deliveryDays, 0, 3650)) errors.deliveryDays = "ระยะส่งมอบต้องเป็นจำนวนวันเต็ม 0–3,650";
  if (d.warrantyMonths != null && !isIntIn(d.warrantyMonths, 0, 600)) errors.warrantyMonths = "รับประกันต้องเป็นจำนวนเดือนเต็ม 0–600";
  if (d.qualityScore != null && !isIntIn(d.qualityScore, 0, 100)) errors.qualityScore = "คะแนนคุณภาพต้องเป็นจำนวนเต็ม 0–100";
  for (const l of d.lines) {
    if (l.notOffered) continue;
    if (l.unitPrice != null && !isMoney(l.unitPrice)) errors[`price-${l.itemId}`] = "ราคาต่อหน่วยไม่ถูกต้อง";
  }
  return errors;
}

/** error ตัวแรกของแผนที่ error (ลำดับตามที่ตรวจ) — server ใช้คืนเป็นข้อความเดียว */
export function firstError(errors: Record<string, string>): string | null {
  const k = Object.keys(errors)[0];
  return k ? errors[k] : null;
}
