"use server";

import { revalidatePath } from "next/cache";
import { Prisma, type PriceVatMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { logAudit } from "./audit";
import { thDateKey } from "@/lib/business-hours";
import { purgeMedia } from "@/lib/storage-cleanup";
import { blacklistedVendorNames, getDefaultWeights, loadComparisonCalcInput, loadVendorQuoteHistory } from "@/lib/price-compare-query";
import { DEFAULT_WEIGHTS_SETTING_KEY, type QuoteHistoryLine } from "@/lib/price-compare/price-compare-view.pure";
import { nextCompareNo, thaiYearBE } from "@/lib/price-compare/compare-no";
import {
  MAX_QUOTES, assessSelection, assessWeights, buildScoreSnapshot, firstError, isQuoteExpired,
  validateItemsDraft, validateQuoteDraft, type Weights,
} from "@/lib/price-compare/price-compare.pure";

/**
 * เครื่องมือเปรียบเทียบราคา — server actions (ADR 0022)
 *
 * ทุก export ในไฟล์นี้เป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้ → requireCap ก่อนแตะข้อมูลทุกตัว + logAudit ทุก mutation
 * (entity "price_comparison" / "price_quote" — /logs กรอง prefix `price_*` ได้) · ตรรกะคำนวณ/ตรวจข้อมูลอยู่ที่
 * src/lib/price-compare/price-compare.pure.ts · ไฟล์ "use server" export ได้เฉพาะ async function (type ได้)
 *
 * "ล็อก" = selectedQuoteId ไม่ว่าง (แหล่งความจริงเดียว) — ทุก action ที่แก้ราคา/รายการ/น้ำหนัก/ไฟล์แนบ ต้องผ่าน claimEditable()
 * ซึ่งเป็น compare-and-set (updateMany where selectedQuoteId is null) ใน transaction เดียวกับที่เขียน → ถือล็อกแถวจนจบ
 * ธุรกรรม จึงไม่ชนกับ selectPriceWinner ที่กดพร้อมกัน · ไฟล์แนบอยู่ที่ actions/media.ts (uploadPriceQuoteAttachment)
 */

type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

/** ข้อความที่ตั้งใจให้ผู้ใช้เห็น — ใช้ throw ออกจาก transaction เพื่อ rollback */
class UserError extends Error {}

const dateFromKey = (key: string): Date => new Date(`${key}T00:00:00.000Z`);
const isKey = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));

function revalidatePc(compareNo?: string) {
  revalidatePath("/tools/price-compare");
  if (compareNo) revalidatePath(`/tools/price-compare/${compareNo}`);
}

const errMsg = (e: unknown): string => (e as Error).message || "เกิดข้อผิดพลาด";

/** ถือล็อกแก้ไข: ใบต้องยังอยู่และยังไม่ได้เลือกผู้ชนะ — ไม่ผ่าน = throw (rollback ทั้ง transaction) */
async function claimEditable(tx: Prisma.TransactionClient, id: number): Promise<void> {
  const claimed = await tx.priceComparison.updateMany({
    where: { id, deletedAt: null, selectedQuoteId: null },
    data: { updatedAt: new Date() },
  });
  if (claimed.count > 0) return;
  const row = await tx.priceComparison.findUnique({ where: { id }, select: { deletedAt: true } });
  throw new UserError(!row || row.deletedAt ? "ไม่พบใบเปรียบเทียบนี้" : "เลือกผู้ชนะแล้ว — ยกเลิกการเลือกก่อนจึงแก้ได้");
}

// ── ใบเปรียบเทียบ ──────────────────────────────────────────────────────────────────────────

const NO_NUMBER_ERROR = "ออกเลขที่ใบไม่สำเร็จ (มีคนสร้างพร้อมกันหลายราย) ลองใหม่อีกครั้ง";

/** ออกเลขที่ `QC-{พ.ศ.}-{0001}` แล้วสร้างใบ — เลขชนกับคนที่กดพร้อมกันให้ออกเลขใหม่ (สูงสุด 5 รอบ) ไม่สำเร็จ = null */
async function createWithNextNo(data: Omit<Prisma.PriceComparisonCreateInput, "compareNo">): Promise<{ id: number; compareNo: string } | null> {
  const yearBE = thaiYearBE(new Date());
  for (let attempt = 0; attempt < 5; attempt++) {
    // รวมแถวที่ soft-delete ด้วย (ไม่กรอง deletedAt) — unique constraint จองเลขข้ามแถวที่ลบ และใบที่เซ็นแล้วห้ามออกเลขซ้ำ
    const existing = await prisma.priceComparison.findMany({ where: { compareNo: { startsWith: `QC-${yearBE}-` } }, select: { compareNo: true } });
    const compareNo = nextCompareNo(existing.map((e) => e.compareNo), yearBE);
    try {
      const created = await prisma.priceComparison.create({ data: { ...data, compareNo }, select: { id: true } });
      return { id: created.id, compareNo };
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") continue;
      throw e;
    }
  }
  return null;
}

export async function createPriceComparison(input: { title: string; note?: string | null }): Promise<ActionResult<{ id: number; compareNo: string }>> {
  try {
    const op = await requireCap("pricecompare:create");
    const title = input.title.trim();
    if (!title) return { ok: false, error: "กรอกชื่อเรื่อง" };
    if (title.length > 200) return { ok: false, error: "ชื่อเรื่องยาวเกิน 200 ตัวอักษร" };

    const w = await getDefaultWeights();
    const created = await createWithNextNo({
      title, note: input.note?.trim() || null, createdByEmail: op.email,
      weightPrice: w.price, weightDelivery: w.delivery, weightWarranty: w.warranty, weightQuality: w.quality,
    });
    if (!created) return { ok: false, error: NO_NUMBER_ERROR };
    await logAudit({ entity: "price_comparison", entityId: created.id, entityRef: created.compareNo, action: "create", byEmail: op.email, summary: `สร้างใบเปรียบเทียบราคา: ${title}` });
    revalidatePc(created.compareNo);
    return { ok: true, ...created };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

/**
 * คัดลอกใบเป็นใบใหม่ (เลขที่ใหม่ สถานะร่าง) — คัดลอกรายการและน้ำหนักคะแนนเสมอ
 * withVendors = พาร้านมาด้วยเฉพาะชื่อร้าน แบบ VAT อัตรา VAT และเงื่อนไขชำระเงิน · ราคา ไฟล์แนบ เลขที่/วันที่ใบเสนอราคา
 * วันยืนราคา คะแนนคุณภาพ ผู้ชนะและเหตุผล ไม่ถูกคัดลอก (ราคาเก่าที่ติดมาจะถูกเข้าใจว่าเป็นราคาปัจจุบัน)
 * คัดลอกได้ทั้งจากใบร่างและใบที่เลือกผู้ชนะแล้ว — ใบต้นทางไม่ถูกแตะ จึงไม่ต้องถือล็อก
 */
export async function copyPriceComparison(sourceId: number, input: { title: string; withVendors: boolean }): Promise<ActionResult<{ id: number; compareNo: string }>> {
  try {
    const op = await requireCap("pricecompare:create");
    const title = input.title.trim();
    if (!title) return { ok: false, error: "กรอกชื่อเรื่อง" };
    if (title.length > 200) return { ok: false, error: "ชื่อเรื่องยาวเกิน 200 ตัวอักษร" };
    const src = await prisma.priceComparison.findFirst({
      where: { id: sourceId, deletedAt: null },
      include: { items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }, quotes: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
    });
    if (!src) return { ok: false, error: "ไม่พบใบต้นทาง (อาจถูกลบไปแล้ว)" };

    const created = await createWithNextNo({
      title, note: src.note, createdByEmail: op.email,
      weightPrice: src.weightPrice, weightDelivery: src.weightDelivery, weightWarranty: src.weightWarranty, weightQuality: src.weightQuality,
      items: {
        create: src.items.map((it, i) => ({
          sortOrder: i, description: it.description, quantity: it.quantity, unit: it.unit, refUnitPrice: it.refUnitPrice, refNote: it.refNote,
        })),
      },
      quotes: input.withVendors
        ? { create: src.quotes.map((q, i) => ({ sortOrder: i, vendorName: q.vendorName, vatMode: q.vatMode, vatRate: q.vatRate, paymentTerms: q.paymentTerms })) }
        : undefined,
    });
    if (!created) return { ok: false, error: NO_NUMBER_ERROR };
    await logAudit({
      entity: "price_comparison", entityId: created.id, entityRef: created.compareNo, action: "create", byEmail: op.email,
      summary: `คัดลอกจาก ${src.compareNo}: ${title} (รายการ ${src.items.length}${input.withVendors ? ` · ร้าน ${src.quotes.length} ไม่พาราคา` : ""})`,
    });
    revalidatePc(created.compareNo);
    return { ok: true, ...created };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function updatePriceComparisonHeader(id: number, input: { title: string; note?: string | null }): Promise<ActionResult> {
  try {
    const op = await requireCap("pricecompare:update");
    const title = input.title.trim();
    if (!title) return { ok: false, error: "กรอกชื่อเรื่อง" };
    if (title.length > 200) return { ok: false, error: "ชื่อเรื่องยาวเกิน 200 ตัวอักษร" };
    const compareNo = await prisma.$transaction(async (tx) => {
      await claimEditable(tx, id);
      const c = await tx.priceComparison.update({ where: { id }, data: { title, note: input.note?.trim() || null }, select: { compareNo: true } });
      return c.compareNo;
    });
    await logAudit({ entity: "price_comparison", entityId: id, entityRef: compareNo, action: "update", byEmail: op.email, summary: `แก้ไขหัวใบ: ${title}` });
    revalidatePc(compareNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function deletePriceComparison(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("pricecompare:delete");
    const c = await prisma.priceComparison.findUnique({ where: { id }, select: { compareNo: true, deletedAt: true } });
    if (!c || c.deletedAt) return { ok: false, error: "ไม่พบใบเปรียบเทียบนี้" };
    await prisma.priceComparison.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "price_comparison", entityId: id, entityRef: c.compareNo, action: "delete", byEmail: op.email, summary: "ลบใบเปรียบเทียบราคา (กู้คืนได้จากถังขยะ)" });
    revalidatePc(c.compareNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

// ── รายการที่จะซื้อ ─────────────────────────────────────────────────────────────────────────

export type PriceItemInput = {
  /** มี id = แก้รายการเดิม (ราคาที่ร้านเสนอไว้คงอยู่) · ไม่มี = รายการใหม่ */
  id?: number | null;
  description: string;
  quantity: number;
  unit?: string | null;
  refUnitPrice?: number | null;
  refNote?: string | null;
};

/**
 * บันทึกรายการทั้งชุด — upsert ตาม id เสมอ (ห้าม deleteMany+createMany: cascade จะลบราคาที่ทุกร้านเสนอไว้ทั้งหมด)
 * รายการเดิมที่ไม่อยู่ในชุดที่ส่งมา = ผู้ใช้ลบเอง → ลบพร้อมราคาของรายการนั้น · ลำดับ = sortOrder ตามลำดับที่ส่งมา
 */
export async function savePriceComparisonItems(comparisonId: number, items: PriceItemInput[]): Promise<ActionResult> {
  try {
    const op = await requireCap("pricecompare:update");
    const errors = validateItemsDraft(items.map((i) => ({ description: i.description, quantity: i.quantity, refUnitPrice: i.refUnitPrice ?? null })));
    const err = firstError(errors);
    if (err) return { ok: false, error: err };

    const result = await prisma.$transaction(async (tx) => {
      await claimEditable(tx, comparisonId);
      const existing = await tx.priceComparisonItem.findMany({ where: { comparisonId }, select: { id: true } });
      const existingIds = new Set(existing.map((e) => e.id));
      const keep = new Set<number>();
      for (const it of items) {
        if (it.id != null) {
          if (!existingIds.has(it.id)) throw new UserError("ไม่พบรายการที่แก้ไข (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่");
          keep.add(it.id);
        }
      }
      const toDelete = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
      if (toDelete.length > 0) await tx.priceComparisonItem.deleteMany({ where: { comparisonId, id: { in: toDelete } } });
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const data = {
          sortOrder: i, description: it.description.trim().slice(0, 300), quantity: dec(it.quantity),
          unit: it.unit?.trim().slice(0, 30) || null,
          refUnitPrice: it.refUnitPrice != null ? dec(it.refUnitPrice) : null,
          refNote: it.refNote?.trim().slice(0, 300) || null,
        };
        if (it.id != null) await tx.priceComparisonItem.update({ where: { id: it.id }, data });
        else await tx.priceComparisonItem.create({ data: { ...data, comparisonId } });
      }
      const c = await tx.priceComparison.findUniqueOrThrow({ where: { id: comparisonId }, select: { compareNo: true } });
      return { compareNo: c.compareNo, removed: toDelete.length };
    });
    await logAudit({
      entity: "price_comparison", entityId: comparisonId, entityRef: result.compareNo, action: "update", byEmail: op.email,
      summary: `บันทึกรายการ ${items.length} รายการ${result.removed ? ` (ลบ ${result.removed} รายการพร้อมราคาที่ร้านเสนอไว้)` : ""}`,
    });
    revalidatePc(result.compareNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

// ── ใบเสนอราคา ──────────────────────────────────────────────────────────────────────────────

export type PriceQuoteInput = {
  vendorName: string;
  quoteNo?: string | null;
  quoteDateKey?: string | null;
  vatMode: PriceVatMode;
  vatRate: number;
  discount: number;
  otherCharges: number;
  netOverride: number | null;
  deliveryDays: number | null;
  warrantyMonths: number | null;
  paymentTerms?: string | null;
  validUntilKey?: string | null;
  qualityScore: number | null;
  note?: string | null;
  lines: { itemId: number; unitPrice: number | null; notOffered: boolean; offeredModel?: string | null }[];
};

export async function savePriceQuote(comparisonId: number, input: PriceQuoteInput, quoteId?: number | null): Promise<ActionResult<{ id: number }>> {
  try {
    const op = await requireCap("pricecompare:update");
    const err = firstError(validateQuoteDraft(input));
    if (err) return { ok: false, error: err };
    if (input.quoteDateKey && !isKey(input.quoteDateKey)) return { ok: false, error: "วันที่ใบเสนอราคาไม่ถูกต้อง" };
    if (input.validUntilKey && !isKey(input.validUntilKey)) return { ok: false, error: "วันยืนราคาไม่ถูกต้อง" };

    const result = await prisma.$transaction(async (tx) => {
      await claimEditable(tx, comparisonId);
      const comparison = await tx.priceComparison.findUniqueOrThrow({
        where: { id: comparisonId },
        select: { compareNo: true, items: { select: { id: true } }, quotes: { select: { id: true, sortOrder: true } } },
      });
      const itemIds = new Set(comparison.items.map((i) => i.id));
      for (const l of input.lines) {
        if (!itemIds.has(l.itemId)) throw new UserError("มีรายการที่ไม่อยู่ในใบนี้ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่");
      }
      const data = {
        vendorName: input.vendorName.trim().slice(0, 200),
        quoteNo: input.quoteNo?.trim().slice(0, 60) || null,
        quoteDate: isKey(input.quoteDateKey) ? dateFromKey(input.quoteDateKey) : null,
        vatMode: input.vatMode,
        vatRate: dec(input.vatRate),
        discount: dec(input.discount),
        otherCharges: dec(input.otherCharges),
        netOverride: input.netOverride != null ? dec(input.netOverride) : null,
        deliveryDays: input.deliveryDays,
        warrantyMonths: input.warrantyMonths,
        paymentTerms: input.paymentTerms?.trim().slice(0, 200) || null,
        validUntil: isKey(input.validUntilKey) ? dateFromKey(input.validUntilKey) : null,
        qualityScore: input.qualityScore,
        note: input.note?.trim() || null,
      };

      let id: number;
      if (quoteId == null) {
        if (comparison.quotes.length >= MAX_QUOTES) throw new UserError(`เพิ่มใบเสนอราคาได้ไม่เกิน ${MAX_QUOTES} ร้านต่อใบ`);
        const max = comparison.quotes.reduce((m, q) => Math.max(m, q.sortOrder), -1);
        id = (await tx.priceQuote.create({ data: { ...data, comparisonId, sortOrder: max + 1 }, select: { id: true } })).id;
      } else {
        if (!comparison.quotes.some((q) => q.id === quoteId)) throw new UserError("ไม่พบใบเสนอราคานี้ในใบเปรียบเทียบนี้");
        await tx.priceQuote.update({ where: { id: quoteId }, data });
        id = quoteId;
      }

      // บรรทัดราคา: มีอะไรให้เก็บ (ราคา/ไม่เสนอ/รุ่นที่เสนอ) = upsert · ไม่มีอะไรเลย = ลบแถว (กลับเป็น "ยังไม่กรอก")
      for (const l of input.lines) {
        const offeredModel = l.offeredModel?.trim().slice(0, 200) || null;
        const unitPrice = l.notOffered ? null : l.unitPrice;
        if (unitPrice == null && !l.notOffered && !offeredModel) {
          await tx.priceQuoteLine.deleteMany({ where: { quoteId: id, itemId: l.itemId } });
          continue;
        }
        const lineData = { unitPrice: unitPrice != null ? dec(unitPrice) : null, notOffered: l.notOffered, offeredModel };
        await tx.priceQuoteLine.upsert({
          where: { quoteId_itemId: { quoteId: id, itemId: l.itemId } },
          create: { quoteId: id, itemId: l.itemId, ...lineData },
          update: lineData,
        });
      }
      return { id, compareNo: comparison.compareNo };
    });
    await logAudit({
      entity: "price_quote", entityId: result.id, entityRef: result.compareNo, action: quoteId == null ? "create" : "update", byEmail: op.email,
      summary: `${quoteId == null ? "เพิ่ม" : "แก้ไข"}ใบเสนอราคา: ${input.vendorName.trim()}`,
    });
    revalidatePc(result.compareNo);
    return { ok: true, id: result.id };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function deletePriceQuote(quoteId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("pricecompare:update");
    const q = await prisma.priceQuote.findUnique({
      where: { id: quoteId },
      select: { comparisonId: true, vendorName: true, attachments: { select: { filePath: true } }, comparison: { select: { compareNo: true } } },
    });
    if (!q) return { ok: false, error: "ไม่พบใบเสนอราคานี้" };
    await prisma.$transaction(async (tx) => {
      await claimEditable(tx, q.comparisonId);
      await tx.priceQuote.delete({ where: { id: quoteId } }); // cascade ลบบรรทัดราคา + แถวไฟล์แนบ
    });
    await purgeMedia(q.attachments.map((a) => a.filePath)); // best-effort หลัง DB สำเร็จ — cascade ลบแค่แถว ไม่ลบไฟล์จริง
    await logAudit({ entity: "price_quote", entityId: quoteId, entityRef: q.comparison.compareNo, action: "delete", byEmail: op.email, summary: `ลบใบเสนอราคา: ${q.vendorName}` });
    revalidatePc(q.comparison.compareNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

// ── น้ำหนักคะแนน ────────────────────────────────────────────────────────────────────────────

/**
 * ปรับน้ำหนักของใบนี้ · asDefault = ใช้ชุดเดียวกันเป็นค่าเริ่มต้นของใบที่สร้างหลังจากนี้ด้วย (ผู้ดูแลระบบเท่านั้น)
 * ค่าเริ่มต้นเก็บใน AppSetting · ใบที่มีอยู่แล้วไม่เปลี่ยน
 */
export async function setPriceWeights(comparisonId: number, weights: Weights, asDefault = false): Promise<ActionResult> {
  try {
    const op = await requireCap("pricecompare:update");
    if (asDefault) await requireAdmin();
    const err = assessWeights(weights);
    if (err) return { ok: false, error: err };
    const result = await prisma.$transaction(async (tx) => {
      await claimEditable(tx, comparisonId);
      const before = await tx.priceComparison.findUniqueOrThrow({ where: { id: comparisonId }, select: { compareNo: true, weightPrice: true, weightDelivery: true, weightWarranty: true, weightQuality: true } });
      await tx.priceComparison.update({
        where: { id: comparisonId },
        data: { weightPrice: weights.price, weightDelivery: weights.delivery, weightWarranty: weights.warranty, weightQuality: weights.quality },
      });
      return before;
    });
    await logAudit({
      entity: "price_comparison", entityId: comparisonId, entityRef: result.compareNo, action: "update", byEmail: op.email,
      summary: `ปรับน้ำหนักคะแนน ราคา/ส่งมอบ/รับประกัน/คุณภาพ ${result.weightPrice}/${result.weightDelivery}/${result.weightWarranty}/${result.weightQuality} → ${weights.price}/${weights.delivery}/${weights.warranty}/${weights.quality}`,
    });
    if (asDefault) {
      const before = await getDefaultWeights();
      const value = JSON.stringify(weights);
      await prisma.appSetting.upsert({ where: { key: DEFAULT_WEIGHTS_SETTING_KEY }, create: { key: DEFAULT_WEIGHTS_SETTING_KEY, value }, update: { value } });
      await logAudit({
        entity: "price_comparison", entityId: comparisonId, entityRef: result.compareNo, action: "update", byEmail: op.email,
        summary: `ตั้งน้ำหนักคะแนนเริ่มต้นของใบใหม่ ${before.price}/${before.delivery}/${before.warranty}/${before.quality} → ${weights.price}/${weights.delivery}/${weights.warranty}/${weights.quality}`,
      });
    }
    revalidatePc(result.compareNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

// ── เลือกผู้ชนะ ─────────────────────────────────────────────────────────────────────────────

/**
 * เลือกใบเสนอราคาที่ชนะ = ล็อกใบ · ถือล็อกก่อน (compare-and-set) แล้วโหลด+คำนวณ+ตรวจเงื่อนไขในธุรกรรมเดียวกัน
 * จึงไม่มีทางที่ราคาถูกแก้ระหว่างที่ตัดสินใจ — ตรวจไม่ผ่านจะ throw → rollback คืนสถานะไม่ล็อก
 * แช่คะแนน/อันดับ ณ ตอนนี้ลง scoreSnapshot (ใบที่เซ็นแล้วต้องไม่เปลี่ยนตามสูตรที่แก้ภายหลัง)
 */
export async function selectPriceWinner(comparisonId: number, quoteId: number, reason?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("pricecompare:update");
    const info = await prisma.$transaction(async (tx) => {
      const claimed = await tx.priceComparison.updateMany({
        where: { id: comparisonId, deletedAt: null, selectedQuoteId: null },
        data: { selectedQuoteId: quoteId, selectionReason: reason?.trim() || null, selectedByEmail: op.email, selectedAt: new Date() },
      });
      if (claimed.count === 0) throw new UserError("ใบนี้เพิ่งถูกเลือกผู้ชนะหรือถูกลบโดยอีกคน — รีเฟรชหน้าแล้วลองใหม่");

      const base = await loadComparisonCalcInput(tx, comparisonId);
      if (!base) throw new UserError("ไม่พบใบเปรียบเทียบนี้");
      const row = base.comparison.quotes.find((q) => q.id === quoteId);
      const result = base.result.quotes.find((q) => q.quoteId === quoteId);
      if (!row || !result) throw new UserError("ไม่พบใบเสนอราคานี้ในใบเปรียบเทียบนี้");

      const black = await blacklistedVendorNames(tx, [row.vendorName]);
      const todayKey = thDateKey(new Date());
      const expired = isQuoteExpired(row.validUntil ? row.validUntil.toISOString().slice(0, 10) : null, todayKey);
      const assessed = assessSelection({ result, reason, blacklisted: black.has(row.vendorName), expired });
      if (assessed.error) throw new UserError(assessed.error);

      await tx.priceComparison.update({
        where: { id: comparisonId },
        data: { scoreSnapshot: buildScoreSnapshot(base.result, base.weights) as unknown as Prisma.InputJsonValue },
      });
      return { compareNo: base.comparison.compareNo, vendorName: row.vendorName, rank: result.rank, reasons: assessed.reasons };
    });
    await logAudit({
      entity: "price_comparison", entityId: comparisonId, entityRef: info.compareNo, action: "update", byEmail: op.email,
      summary: `เลือกผู้ชนะ: ${info.vendorName} (${info.rank != null ? `อันดับ ${info.rank}` : "ไม่มีอันดับ"})${info.reasons.length ? ` · ${info.reasons.join(", ")}` : ""}${reason?.trim() ? ` · เหตุผล: ${reason.trim()}` : ""}`,
    });
    revalidatePc(info.compareNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function unselectPriceWinner(comparisonId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("pricecompare:update");
    const before = await prisma.priceComparison.findFirst({
      where: { id: comparisonId, deletedAt: null, selectedQuoteId: { not: null } },
      select: { compareNo: true, selectionReason: true, quotes: { select: { id: true, vendorName: true } }, selectedQuoteId: true },
    });
    if (!before) return { ok: false, error: "ใบนี้ยังไม่ได้เลือกผู้ชนะ หรือถูกยกเลิกการเลือกไปแล้ว" };
    const claimed = await prisma.priceComparison.updateMany({
      where: { id: comparisonId, deletedAt: null, selectedQuoteId: { not: null } },
      data: { selectedQuoteId: null, selectionReason: null, selectedByEmail: null, selectedAt: null, scoreSnapshot: Prisma.DbNull },
    });
    if (claimed.count === 0) return { ok: false, error: "สถานะใบนี้เพิ่งถูกเปลี่ยนโดยอีกคน — รีเฟรชหน้าแล้วลองใหม่" };
    const vendor = before.quotes.find((q) => q.id === before.selectedQuoteId)?.vendorName ?? "-";
    await logAudit({
      entity: "price_comparison", entityId: comparisonId, entityRef: before.compareNo, action: "update", byEmail: op.email,
      summary: `ยกเลิกการเลือกผู้ชนะ: ${vendor}${before.selectionReason ? ` (เหตุผลเดิม: ${before.selectionReason})` : ""}`,
    });
    revalidatePc(before.compareNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

// ── ประวัติราคาของร้าน ──────────────────────────────────────────────────────────────────────

/** บรรทัดราคาที่ร้านนี้เคยเสนอในใบเปรียบเทียบอื่น — ใช้แสดงใต้ช่องราคาและในหน้าต่างประวัติของร้าน (อ่านอย่างเดียว) */
export async function getPriceVendorHistory(vendorName: string, exceptComparisonId: number | null): Promise<QuoteHistoryLine[]> {
  await requireCap("pricecompare:view");
  if (typeof vendorName !== "string" || vendorName.length > 200) return [];
  return loadVendorQuoteHistory(vendorName, Number.isInteger(exceptComparisonId) ? exceptComparisonId : null);
}

// ── ราคาที่เคยซื้อ ───────────────────────────────────────────────────────────────────────────

export type RefPriceHit = {
  source: "stock" | "asset";
  /** ชื่อที่แสดงในตัวเลือก */
  label: string;
  unitPrice: number;
  unit: string | null;
  dateKey: string | null;
  vendorName: string | null;
  /** ข้อความสำเร็จรูปไว้ใส่ช่องหมายเหตุของรายการ — แก้ต่อได้ */
  refNote: string;
};

const thaiDate = (d: Date): string =>
  d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });

/**
 * ค้น "ราคาที่เคยซื้อ" จากประวัติจริง 2 แหล่ง คืนสูงสุด 20 รายการ (ล่าสุดก่อน):
 * - คลัง: StockTransaction ประเภท receive ที่มี unitPrice (ล่าสุดต่อรายการคลัง)
 * - ทะเบียนอุปกรณ์: Asset.purchasePrice (ล่าสุดต่อยี่ห้อ+รุ่น) — Asset ไม่มี deletedAt (ลบแล้วหายจากตารางจริง)
 * ราคาจากสองแหล่งไม่ระบุว่ารวม VAT หรือไม่ — ผู้ใช้ต้องเลือกแล้วตรวจ/แก้เองก่อนใช้ (ใบพิมพ์มีหมายเหตุกำกับ)
 */
export async function searchReferencePrices(query: string): Promise<RefPriceHit[]> {
  await requireCap("pricecompare:view");
  const q = query.trim();
  if (q.length < 2) return [];
  const contains = { contains: q, mode: "insensitive" as const };

  const [stockRows, assetRows] = await Promise.all([
    prisma.stockTransaction.findMany({
      where: {
        txnType: "receive", unitPrice: { not: null },
        stockItem: { OR: [{ name: contains }, { brand: contains }, { model: contains }, { sku: contains }] },
      },
      orderBy: [{ txnDate: "desc" }, { id: "desc" }],
      take: 40,
      select: {
        unitPrice: true, txnDate: true, stockItemId: true, vendor: { select: { name: true } },
        stockItem: { select: { name: true, brand: true, model: true, unit: true } },
      },
    }),
    prisma.asset.findMany({
      where: { purchasePrice: { not: null }, OR: [{ brand: contains }, { series: contains }, { deviceName: contains }] },
      orderBy: [{ dateAdded: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      take: 40,
      select: { assetId: true, purchasePrice: true, dateAdded: true, brand: true, series: true, deviceName: true, vendor: { select: { name: true } } },
    }),
  ]);

  const hits: { hit: RefPriceHit; sortKey: string }[] = [];
  const seenStock = new Set<number>();
  for (const r of stockRows) {
    if (seenStock.has(r.stockItemId)) continue; // ล่าสุดต่อรายการคลัง
    seenStock.add(r.stockItemId);
    const si = r.stockItem;
    const label = [si.name, si.brand, si.model].filter(Boolean).join(" · ");
    const date = r.txnDate.toISOString().slice(0, 10);
    hits.push({
      hit: {
        source: "stock", label, unitPrice: Number(r.unitPrice), unit: si.unit, dateKey: date, vendorName: r.vendor?.name ?? null,
        refNote: `คลัง: ${label} · ${thaiDate(r.txnDate)}${r.vendor?.name ? ` · ร้าน ${r.vendor.name}` : ""}`,
      },
      sortKey: date,
    });
  }
  const seenAsset = new Set<string>();
  for (const a of assetRows) {
    const key = `${a.brand ?? ""}|${a.series ?? ""}|${a.deviceName ?? ""}`.toLowerCase();
    if (seenAsset.has(key)) continue; // ล่าสุดต่อยี่ห้อ+รุ่น
    seenAsset.add(key);
    const label = [a.deviceName, a.brand, a.series].filter(Boolean).join(" · ") || a.assetId;
    const date = a.dateAdded ? a.dateAdded.toISOString().slice(0, 10) : null;
    hits.push({
      hit: {
        source: "asset", label, unitPrice: Number(a.purchasePrice), unit: null, dateKey: date, vendorName: a.vendor?.name ?? null,
        refNote: `ทะเบียนอุปกรณ์ ${a.assetId}: ${label}${a.dateAdded ? ` · ${thaiDate(a.dateAdded)}` : ""}${a.vendor?.name ? ` · ร้าน ${a.vendor.name}` : ""}`,
      },
      sortKey: date ?? "",
    });
  }
  return hits
    .sort((x, y) => y.sortKey.localeCompare(x.sortKey))
    .slice(0, 20)
    .map((x) => x.hit);
}
