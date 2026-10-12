import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { thDateKey } from "@/lib/business-hours";
import { getSignedUrls } from "@/lib/media";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { matchVendorByName, normalizeVendorName } from "@/lib/vendor-name";
import {
  DEFAULT_WEIGHTS, applySnapshot, assessWeights, computeComparison, isQuoteExpired,
  type ComparisonResult, type ItemInput, type QuoteInput, type VatMode, type Weights,
} from "@/lib/price-compare/price-compare.pure";
import {
  DEFAULT_WEIGHTS_SETTING_KEY, buildVendorSuggestions, priceLadder,
  type PriceLadder, type QuoteHistoryLine, type VendorSuggestion,
} from "@/lib/price-compare/price-compare-view.pure";

/**
 * ตัวโหลดข้อมูลเครื่องมือเปรียบเทียบราคา — ไม่ใช่ไฟล์ "use server" (ไม่เปิดเป็น RPC) และไม่ครอบ unstable_cache โดยตั้งใจ
 * (ข้อมูลไม่กี่สิบแถว + "ยืนราคาหมดอายุ" ต้องคิดจากวันนี้ ณ ตอนเรนเดอร์เสมอ) · หน้าเรียก requireCap เองก่อน
 * ทุก Decimal → number และวันที่ → string ก่อนส่งให้ client component · ค่าคำนวณมาจาก computeComparison ตัวเดียวกับใบพิมพ์
 */

type Db = PrismaClient | Prisma.TransactionClient;

const keyOfDate = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
const num = (d: { toString(): string } | null | undefined): number | null => (d == null ? null : Number(d));

export type PcItem = {
  id: number; sortOrder: number; description: string; quantity: number; unit: string | null;
  refUnitPrice: number | null; refNote: string | null;
};
export type PcLine = { itemId: number; unitPrice: number | null; notOffered: boolean; offeredModel: string | null };
export type PcAttachment = { id: number; fileName: string | null; contentType: string | null; url: string | null };
export type PcQuote = {
  id: number; vendorName: string; quoteNo: string | null; quoteDateKey: string | null;
  vatMode: VatMode; vatRate: number; discount: number; otherCharges: number; netOverride: number | null;
  deliveryDays: number | null; warrantyMonths: number | null; paymentTerms: string | null; validUntilKey: string | null;
  qualityScore: number | null; note: string | null; sortOrder: number;
  lines: PcLine[]; attachments: PcAttachment[];
  /** ชื่อตรงกับร้านในทะเบียนผู้ขายที่สถานะ "บัญชีดำ" (จับคู่ชื่อแบบตรงเป๊ะหลัง normalize เท่านั้น) */
  blacklisted: boolean;
  expired: boolean;
};

export type PriceComparisonDetail = {
  id: number; compareNo: string; title: string; note: string | null;
  weights: Weights;
  selectedQuoteId: number | null; selectionReason: string | null; selectedByName: string | null; selectedAt: string | null;
  createdByName: string | null; createdAt: string;
  items: PcItem[]; quotes: PcQuote[];
  result: ComparisonResult;
  /** ล็อกอยู่ = เลือกผู้ชนะแล้ว (แหล่งความจริงเดียวคือ selectedQuoteId) */
  locked: boolean;
  todayKey: string;
};

const weightsOf = (c: { weightPrice: number; weightDelivery: number; weightWarranty: number; weightQuality: number }): Weights => ({
  price: c.weightPrice, delivery: c.weightDelivery, warranty: c.weightWarranty, quality: c.weightQuality,
});

type Dec = { toString(): string };
type CalcRow = {
  items: { id: number; quantity: Dec; refUnitPrice: Dec | null }[];
  quotes: {
    id: number; vendorName: string; vatMode: VatMode; vatRate: Dec; discount: Dec; otherCharges: Dec; netOverride: Dec | null;
    deliveryDays: number | null; warrantyMonths: number | null; qualityScore: number | null; sortOrder: number;
    lines: { itemId: number; unitPrice: Dec | null; notOffered: boolean }[];
  }[];
};

/** แถวจากฐานข้อมูล → ข้อมูลเข้าของ computeComparison (ที่เดียว ใช้ทั้งหน้าใบและหน้ารายการ) */
function toCalcInput(c: CalcRow): { items: ItemInput[]; quotes: QuoteInput[] } {
  return {
    items: c.items.map((i) => ({ id: i.id, quantity: Number(i.quantity), refUnitPrice: num(i.refUnitPrice) })),
    quotes: c.quotes.map((q) => ({
      id: q.id, vendorName: q.vendorName, vatMode: q.vatMode, vatRate: Number(q.vatRate), discount: Number(q.discount),
      otherCharges: Number(q.otherCharges), netOverride: num(q.netOverride), deliveryDays: q.deliveryDays,
      warrantyMonths: q.warrantyMonths, qualityScore: q.qualityScore, sortOrder: q.sortOrder,
      lines: q.lines.map((l) => ({ itemId: l.itemId, unitPrice: num(l.unitPrice), notOffered: l.notOffered })),
    })),
  };
}

/** ข้อมูลดิบสำหรับ computeComparison — ใช้ได้ทั้งนอกและในธุรกรรม (action เลือกผู้ชนะคำนวณใน transaction ที่ถือล็อกแถวแล้ว) */
export async function loadComparisonCalcInput(db: Db, id: number) {
  const c = await db.priceComparison.findFirst({
    where: { id, deletedAt: null },
    include: {
      items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      quotes: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { lines: true } },
    },
  });
  if (!c) return null;
  const { items, quotes } = toCalcInput(c);
  const weights = weightsOf(c);
  return { comparison: c, items, quotes, weights, result: computeComparison(items, quotes, weights) };
}

/** จับคู่ชื่อร้านที่พิมพ์กับทะเบียนผู้ขาย แล้วบอกว่าติดบัญชีดำไหม (ชื่อกำกวม/ไม่เจอ = ไม่ติด) */
export async function blacklistedVendorNames(db: Db, names: string[]): Promise<Set<string>> {
  const vendors = await db.vendor.findMany({ select: { id: true, name: true, status: true } });
  const statusById = new Map(vendors.map((v) => [v.id, v.status]));
  const out = new Set<string>();
  for (const n of names) {
    const hit = matchVendorByName(n, vendors);
    if (hit && statusById.get(hit.id) === "blacklist") out.add(n);
  }
  return out;
}

export async function loadPriceComparison(compareNo: string): Promise<PriceComparisonDetail | null> {
  const head = await prisma.priceComparison.findFirst({ where: { compareNo, deletedAt: null }, select: { id: true } });
  if (!head) return null;
  const base = await loadComparisonCalcInput(prisma, head.id);
  if (!base) return null;
  const { comparison: c, weights } = base;
  // ใบที่ล็อกแล้วใช้คะแนน/อันดับที่แช่ไว้ตอนเลือก (ไม่เปลี่ยนตามสูตรที่แก้ภายหลัง) · ใบร่างคำนวณสดเสมอ
  const result = c.selectedQuoteId != null ? applySnapshot(base.result, c.scoreSnapshot) : base.result;

  const todayKey = thDateKey(new Date());
  const [attachments, blacklisted] = await Promise.all([
    prisma.priceQuoteAttachment.findMany({ where: { quote: { comparisonId: c.id } }, orderBy: { id: "asc" } }),
    blacklistedVendorNames(prisma, c.quotes.map((q) => q.vendorName)),
  ]);
  // เซ็น URL ไฟล์แนบครั้งเดียวแบบ batch (นอก cache เสมอ — โทเคนมีอายุจำกัด)
  const urls = await getSignedUrls(attachments.map((a) => a.filePath));
  const names = await getNameMap([c.createdByEmail, c.selectedByEmail]);

  const quotes: PcQuote[] = c.quotes.map((q) => ({
    id: q.id, vendorName: q.vendorName, quoteNo: q.quoteNo, quoteDateKey: keyOfDate(q.quoteDate),
    vatMode: q.vatMode, vatRate: Number(q.vatRate), discount: Number(q.discount), otherCharges: Number(q.otherCharges),
    netOverride: num(q.netOverride), deliveryDays: q.deliveryDays, warrantyMonths: q.warrantyMonths,
    paymentTerms: q.paymentTerms, validUntilKey: keyOfDate(q.validUntil), qualityScore: q.qualityScore, note: q.note,
    sortOrder: q.sortOrder,
    lines: q.lines.map((l) => ({ itemId: l.itemId, unitPrice: num(l.unitPrice), notOffered: l.notOffered, offeredModel: l.offeredModel })),
    attachments: attachments.filter((a) => a.quoteId === q.id).map((a) => ({
      id: a.id, fileName: a.fileName, contentType: a.contentType, url: urls[a.filePath] ?? null,
    })),
    blacklisted: blacklisted.has(q.vendorName),
    expired: isQuoteExpired(keyOfDate(q.validUntil), todayKey),
  }));

  return {
    id: c.id, compareNo: c.compareNo, title: c.title, note: c.note, weights,
    selectedQuoteId: c.selectedQuoteId, selectionReason: c.selectionReason,
    selectedByName: c.selectedByEmail ? resolveName(names, c.selectedByEmail) ?? c.selectedByEmail : null,
    selectedAt: c.selectedAt?.toISOString() ?? null,
    createdByName: c.createdByEmail ? resolveName(names, c.createdByEmail) ?? c.createdByEmail : null,
    createdAt: c.createdAt.toISOString(),
    items: c.items.map((i) => ({
      id: i.id, sortOrder: i.sortOrder, description: i.description, quantity: Number(i.quantity), unit: i.unit,
      refUnitPrice: num(i.refUnitPrice), refNote: i.refNote,
    })),
    quotes, result, locked: c.selectedQuoteId != null, todayKey,
  };
}

export type PcListItem = {
  id: number; compareNo: string; title: string; itemCount: number; quoteCount: number;
  status: "draft" | "selected"; selectedVendor: string | null; selectedNet: number | null;
  createdByName: string | null; createdAt: string;
  /** ชื่อร้านที่เข้าร่วมเทียบ ตามลำดับที่กรอก */
  vendors: string[];
  /** ช่วงยอดสุทธิของร้านที่มียอดครบ (คำนวณสด) — น้อยกว่า 2 ร้าน = null */
  ladder: PriceLadder | null;
  /** จำนวนร้านที่มียอดครบและถูกจัดอันดับ */
  rankedCount: number;
};

/** รายการใบทั้งหมด — ยอดสุทธิของใบที่เลือกแล้วอ่านจาก scoreSnapshot (ใบร่างยังไม่มียอดที่ยึดถือ แสดง "—") */
export async function listPriceComparisons(): Promise<PcListItem[]> {
  const rows = await prisma.priceComparison.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 500,
    include: {
      items: { select: { id: true, quantity: true, refUnitPrice: true } },
      quotes: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { lines: { select: { itemId: true, unitPrice: true, notOffered: true } } } },
    },
  });
  const names = await getNameMap(rows.map((r) => r.createdByEmail));
  return rows.map((r) => {
    const selected = r.selectedQuoteId != null ? r.quotes.find((q) => q.id === r.selectedQuoteId) : undefined;
    const snap = r.scoreSnapshot as { rows?: { quoteId: number; net: number }[] } | null;
    const net = selected ? snap?.rows?.find((x) => x.quoteId === selected.id)?.net ?? null : null;
    const calc = toCalcInput(r);
    const result = computeComparison(calc.items, calc.quotes, weightsOf(r));
    return {
      id: r.id, compareNo: r.compareNo, title: r.title, itemCount: r.items.length, quoteCount: r.quotes.length,
      vendors: r.quotes.map((q) => q.vendorName), ladder: priceLadder(result, r.selectedQuoteId), rankedCount: result.rankedCount,
      status: selected ? "selected" : "draft",
      selectedVendor: selected?.vendorName ?? null, selectedNet: net,
      createdByName: r.createdByEmail ? resolveName(names, r.createdByEmail) ?? r.createdByEmail : null,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

/** น้ำหนักคะแนนเริ่มต้นของใบใหม่ — ผู้ดูแลตั้งจากหน้าต่างน้ำหนักคะแนน (AppSetting) ไม่มีหรือค่าเสีย = 50/15/15/20 */
export async function getDefaultWeights(db: Db = prisma): Promise<Weights> {
  const row = await db.appSetting.findUnique({ where: { key: DEFAULT_WEIGHTS_SETTING_KEY }, select: { value: true } });
  if (!row?.value) return DEFAULT_WEIGHTS;
  try {
    const v = JSON.parse(row.value) as Partial<Weights>;
    const w: Weights = { price: Number(v.price), delivery: Number(v.delivery), warranty: Number(v.warranty), quality: Number(v.quality) };
    return assessWeights(w) ? DEFAULT_WEIGHTS : w;
  } catch {
    return DEFAULT_WEIGHTS;
  }
}

/** รายการแนะนำของช่อง "ชื่อร้าน": ทะเบียนผู้ขาย + ชื่อที่เคยพิมพ์ในใบที่ยังไม่ถูกลบ (ชื่อร้านยังเป็นข้อความอิสระ ADR 0022) */
export async function loadVendorSuggestions(): Promise<VendorSuggestion[]> {
  const [register, past] = await Promise.all([
    prisma.vendor.findMany({ select: { name: true, status: true } }),
    prisma.priceQuote.findMany({ where: { comparison: { deletedAt: null } }, select: { vendorName: true }, distinct: ["vendorName"] }),
  ]);
  return buildVendorSuggestions(register, past.map((p) => p.vendorName));
}

/**
 * ทุกบรรทัดราคาที่ร้านนี้เคยเสนอในใบเปรียบเทียบอื่น (ไม่นับใบในถังขยะและใบที่กำลังเปิด) เรียงใหม่ไปเก่า
 * จับคู่ร้านด้วยชื่อที่ normalize แล้วตรงกันเท่านั้น — กรองใน JS เพราะ normalize ทำใน SQL ไม่ได้ และข้อมูลมีไม่กี่ร้อยแถว
 */
export async function loadVendorQuoteHistory(vendorName: string, exceptComparisonId: number | null): Promise<QuoteHistoryLine[]> {
  const key = normalizeVendorName(vendorName.trim());
  if (!key) return [];
  const quotes = await prisma.priceQuote.findMany({
    where: { comparison: { deletedAt: null, ...(exceptComparisonId != null ? { id: { not: exceptComparisonId } } : {}) } },
    select: {
      vendorName: true, vatMode: true, quoteDate: true,
      comparison: { select: { compareNo: true, createdAt: true } },
      lines: { where: { unitPrice: { not: null }, notOffered: false }, select: { unitPrice: true, item: { select: { description: true, unit: true, sortOrder: true } } } },
    },
    orderBy: { id: "desc" },
    take: 2000,
  });
  const out: QuoteHistoryLine[] = [];
  for (const q of quotes) {
    if (normalizeVendorName(q.vendorName) !== key) continue;
    const dateKey = keyOfDate(q.quoteDate) ?? thDateKey(q.comparison.createdAt);
    for (const l of [...q.lines].sort((a, b) => a.item.sortOrder - b.item.sortOrder)) {
      out.push({ description: l.item.description, unit: l.item.unit, unitPrice: Number(l.unitPrice), vatMode: q.vatMode, compareNo: q.comparison.compareNo, dateKey });
    }
  }
  return out.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.compareNo.localeCompare(a.compareNo));
}
