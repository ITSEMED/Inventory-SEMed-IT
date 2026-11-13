"use server";

import { findOrCreateVendorId } from "@/lib/vendor-resolve";
import { revalidatePath, updateTag } from "next/cache";
import { Prisma, type StockIssueType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { computeNextAssetId } from "@/lib/asset-id";
import { parseDateInput, thTodayDate } from "@/lib/utils";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { compressImage } from "@/lib/image-upload";
import { cancelIssueInTx } from "@/lib/stock/cancel-issue";
import { OPEN_TICKET_WHERE, repairTicketPartsBlockReason } from "@/lib/repair-status";
import { oldAssetDispositionBlockReason } from "@/lib/stock/replace-old-asset.pure";
import { normalizeIssueSerials } from "@/lib/stock-serials";

type ActionResult = { ok: boolean; error?: string };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]; // ไม่รับ SVG — เป็นเอกสารที่มีสคริปต์ฝังได้
const MB = 1024 * 1024;

function revalidateStock(id?: number) {
  revalidatePath("/stock");
  revalidatePath("/movements");
  if (id) revalidatePath(`/stock/${id}`);
  // /stock ครอบ Prisma query หนักด้วย unstable_cache (PAGE_CACHE_TAGS.stock) — revalidatePath
  // อย่างเดียวไม่พอ (invalidate แค่ Router/Full Route Cache ไม่แตะ Data Cache ของ unstable_cache) ต้อง
  // updateTag คู่กันเสมอ ไม่งั้นตัวเลขคงคลังจะค้างจนกว่า TTL หมดอายุ (60 วิ) แม้กด revalidatePath แล้ว
  updateTag(PAGE_CACHE_TAGS.stock);
  // /procurement โชว์คงเหลือของแต่ละรายการ + คอลัมน์ "รอของเข้า" คำนวณจากรายการที่รอของ —
  // สต็อกขยับเมื่อไรต้องล้าง cache ของหน้านั้นด้วย ไม่งั้นค้างได้ถึง 20 วิ (แก้ 2569-09-23)
  updateTag(PAGE_CACHE_TAGS.procurement);
}

/** ตัดสต็อกแบบ atomic — เดิมอ่าน onHand มาคำนวณใน JS แล้วเขียนค่าสัมบูรณ์กลับ (read-then-write) ซึ่งไม่ atomic
 * สองรายการเบิกพร้อมกันตอนของเหลือ 1 ชิ้น อ่านเจอ 1 ทั้งคู่ ผ่านเช็ค >=0 ทั้งคู่ แล้วเขียนทับกัน — ของออกจริง 2
 * แต่ ledger/ยอดคงเหลือนับแค่ 1 (oversell แบบไม่มีร่องรอย) แก้ด้วย UPDATE...WHERE on_hand >= qty ในคำสั่งเดียว
 * (row lock ของ Postgres รับประกันว่า WHERE เช็คกับค่าล่าสุดจริง ไม่ใช่ค่าที่อ่านค้างไว้ตอนต้น) คืน onHand ใหม่
 * จาก RETURNING ตรงๆ ไม่พึ่งค่าที่คำนวณเดาไว้ล่วงหน้า เพราะรายการอื่นอาจแทรกระหว่างอ่าน-เขียนได้เหมือนกัน */
async function atomicDecrementOnHand(tx: Prisma.TransactionClient, stockItemId: number, quantity: number): Promise<number | null> {
  const rows = await tx.$queryRaw<{ on_hand: number }[]>(
    Prisma.sql`UPDATE stock_items SET on_hand = on_hand - ${quantity} WHERE id = ${stockItemId} AND on_hand >= ${quantity} RETURNING on_hand`
  );
  return rows[0]?.on_hand ?? null;
}

/** เรียกทุกจุดที่เขียน brand/unit/location ของ StockItem กัน Combobox ในฟอร์มเพิ่ม/แก้ไม่เห็นค่าล่าสุด */
function revalidateStockLookups() {
  updateTag(LOOKUP_TAGS.stockBrands);
  updateTag(LOOKUP_TAGS.stockUnits);
  updateTag(LOOKUP_TAGS.stockLocations);
}


// ─── Create / update item ─────────────────────────────────────────────────────
export async function createStockItem(input: {
  name: string;
  brand?: string | null;
  model?: string | null;
  variantLabel?: string | null;
  barcode?: string | null;
  sku?: string | null;
  categoryId?: number | null;
  groupId?: number | null;
  unit?: string;
  reorderLevel?: number;
  location?: string | null;
  unitPrice?: number | null;
  initialQty?: number;
  canConvertToAsset?: boolean;
}): Promise<ActionResult & { id?: number }> {
  try {
    if (!input.name?.trim()) return { ok: false, error: "ต้องระบุชื่อรายการ" };
    if (input.unit != null && /^\d+$/.test(input.unit.trim())) return { ok: false, error: "หน่วยนับต้องไม่ใช่ตัวเลขล้วน" };
    if (input.canConvertToAsset && !input.categoryId) return { ok: false, error: "ต้องระบุหมวดในทะเบียนอุปกรณ์ เพราะเปิด \"ออกเลขครุภัณฑ์\" ไว้" };
    const { email } = await requireCap("stock:create");

    // กันสร้างรายการซ้ำ (ชื่อ+ยี่ห้อ+รุ่น+ตัวเลือกตรงกันหมด) — เดิมไม่เช็คเลย ของชิ้นเดียวกันแยกเป็น 2 แถวได้
    // ทำให้จำนวนคงเหลือ "ดูเหมือน" น้อยกว่าจริงต่อแถว จนแจ้งเตือนของใกล้หมดผิดพลาด (นับแยกกันคนละแถว)
    // เทียบแบบไม่สนตัวพิมพ์ — ยี่ห้อ/รุ่น/ตัวเลือก (สี) ต่างกันจริงถือเป็นคนละรายการ ไม่บล็อก (เช่น USB-RJ45
    // สีดำกับสีขาว SKU คนละตัว เป็นของจริงคนละชิ้นที่ต้องนับสต็อกแยกกัน — variantLabel มีไว้กันเคสนี้)
    const norm = (v: string | null | undefined) => (v?.trim().toLowerCase() || null);
    const candidates = await prisma.stockItem.findMany({
      where: { name: { equals: input.name.trim(), mode: "insensitive" } },
      select: { id: true, name: true, brand: true, model: true, variantLabel: true },
    });
    const dup = candidates.find((c) =>
      norm(c.brand) === norm(input.brand) && norm(c.model) === norm(input.model) && norm(c.variantLabel) === norm(input.variantLabel)
    );
    if (dup) {
      const variant = dup.variantLabel ? ` · ${dup.variantLabel}` : "";
      return { ok: false, error: `มีรายการ "${dup.name}"${dup.brand ? ` (${dup.brand}${dup.model ? ` ${dup.model}` : ""}${variant})` : variant} อยู่แล้ว — เพิ่มจำนวนที่รายการเดิมแทน` };
    }

    // ผู้เรียกที่ไม่ได้เลือกกลุ่มเอง (คำขอเบิก/จัดซื้อสร้างรายการใหม่) → เข้ากลุ่มที่ชื่อตรงกับหมวดทรัพย์สิน ถ้ามี
    let groupId = input.groupId ?? null;
    if (input.groupId === undefined && input.categoryId) {
      const cat = await prisma.assetCategory.findUnique({ where: { id: input.categoryId }, select: { nameTh: true } });
      if (cat) groupId = (await prisma.stockGroup.findFirst({ where: { name: cat.nameTh }, select: { id: true } }))?.id ?? null;
    }

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.stockItem.create({
        data: {
          name: input.name.trim(),
          brand: input.brand || null,
          model: input.model || null,
          variantLabel: input.variantLabel || null,
          barcode: input.barcode || null,
          sku: input.sku || null,
          categoryId: input.categoryId ?? null,
          groupId,
          unit: input.unit || "ชิ้น",
          reorderLevel: input.reorderLevel ?? 0,
          location: input.location || null,
          unitPrice: input.unitPrice ?? null,
          onHand: input.initialQty && input.initialQty > 0 ? input.initialQty : 0,
          canConvertToAsset: input.canConvertToAsset ?? false,
        },
      });
      if (input.initialQty && input.initialQty > 0) {
        await tx.stockTransaction.create({
          data: {
            stockItemId: created.id,
            txnType: "receive",
            quantity: input.initialQty,
            balanceAfter: input.initialQty,
            performedByEmail: email,
            txnDate: thTodayDate(),
            note: "ยอดยกมาเริ่มต้น",
          },
        });
      }
      return created;
    });
    await logAudit({
      entity: "stock_item", entityId: item.id, entityRef: item.name, action: "create", byEmail: email,
      summary: `เพิ่มรายการคลัง ${item.name}${item.onHand > 0 ? ` (ยอดยกมา ${item.onHand} ${item.unit})` : ""}`,
    });
    revalidateStock();
    revalidateStockLookups();
    return { ok: true, id: item.id };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "รหัสบาร์โค้ดหรือ SKU นี้ถูกใช้กับรายการอื่นแล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateStockItem(input: {
  id: number;
  data: { name?: string; brand?: string | null; model?: string | null; variantLabel?: string | null; barcode?: string | null; sku?: string | null; categoryId?: number | null; groupId?: number | null; unit?: string; reorderLevel?: number; location?: string | null; unitPrice?: number | null; isActive?: boolean; canConvertToAsset?: boolean };
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:update");
    if (input.data.name !== undefined && !input.data.name.trim()) return { ok: false, error: "ต้องระบุชื่อรายการ" };
    if (input.data.unit != null && /^\d+$/.test(input.data.unit.trim())) return { ok: false, error: "หน่วยนับต้องไม่ใช่ตัวเลขล้วน" };
    if (input.data.canConvertToAsset && !input.data.categoryId) return { ok: false, error: "ต้องระบุหมวดในทะเบียนอุปกรณ์ เพราะเปิด \"ออกเลขครุภัณฑ์\" ไว้" };
    const updated = await prisma.stockItem.update({ where: { id: input.id }, data: input.data });
    await logAudit({ entity: "stock_item", entityId: input.id, entityRef: updated.name, action: "update", byEmail: email, summary: `แก้ไขรายการคลัง ${updated.name}` });
    revalidateStock(input.id);
    revalidateStockLookups();
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "รหัสบาร์โค้ดหรือ SKU นี้ถูกใช้กับรายการอื่นแล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

/** ปิดใช้งานรายการ (soft delete) — หายจากลิสต์หลักที่กรอง isActive: true แต่ประวัติยังอยู่ครบ */
export async function deactivateStockItem(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:update");
    const res = await updateStockItem({ id, data: { isActive: false } });
    if (!res.ok) return res;
    const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true } });
    await logAudit({ entity: "stock_item", entityId: id, entityRef: item?.name ?? `#${id}`, action: "update", byEmail: email, summary: `ปิดใช้งานรายการคลัง ${item?.name ?? ""}` });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ลบถาวร — ลบประวัติ StockTransaction ตามไปด้วย (onDelete: Cascade) กู้คืนไม่ได้
 *  ProcurementRequestItem/AlertNotification/StockCountLine ไม่มี onDelete clause (= Restrict) จึงบล็อกด้วย P2003 ถ้ายังถูกอ้างถึง */
export async function deleteStockItemPermanently(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:delete");
    const item = await prisma.stockItem.findUnique({ where: { id }, select: { name: true, imageUrl: true } });
    if (!item) return { ok: false, error: "ไม่พบรายการนี้" };
    await prisma.stockItem.delete({ where: { id } });
    // ลบรูปใน Storage ตามไปด้วยหลังลบแถวสำเร็จ (เดิมไฟล์ค้างเป็นขยะ — เจอตอนทดสอบ 2569-11-12) · ลบไม่ได้ไม่ทำให้การลบล้ม
    if (item.imageUrl) await createAdminClient().storage.from(MEDIA_BUCKET).remove([item.imageUrl]).catch(() => {});
    await logAudit({ entity: "stock_item", entityId: id, entityRef: item.name, action: "delete", byEmail: email, summary: `ลบรายการคลังถาวร ${item.name}` });
    revalidateStock(id);
    revalidateStockLookups();
    return { ok: true };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") {
      return { ok: false, error: "ลบถาวรไม่ได้ เพราะยังมีการอ้างอิงอยู่ (คำขอเบิก/การแจ้งเตือน/ประวัติรอบนับสต็อก) — กรุณาใช้ “ปิดใช้งาน” แทน" };
    }
    return { ok: false, error: (e as Error).message };
  }
}

/** ยกเลิกรายการเบิก (undo) — คืนยอดเข้าสต็อกและลงบรรทัด "ยกเลิก" ในสมุด ไม่ลบแถวเดิม (ดู cancelIssueInTx)
 *  ชื่อฟังก์ชันคงไว้ตามเดิมเพราะมีผู้เรียกหลายจุด
 *  รองรับเฉพาะ txnType = "issue" เพราะเป็นจุดเดียวที่มีปุ่มยกเลิก
 *  ชนิดอื่นต้องย้อนผลข้างเคียงคนละแบบ (receive คืนราคาซื้อ, adjust ไม่มีค่าเดิมให้ย้อน) จึงปฏิเสธไว้ก่อน */
export async function deleteStockTransaction(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:delete");
    const txn = await prisma.stockTransaction.findUnique({
      where: { id },
      select: { id: true, txnType: true, quantity: true, stockItemId: true, createdAssetId: true, stockItem: { select: { name: true, unit: true } } },
    });
    if (!txn) return { ok: false, error: "ไม่พบรายการนี้" };
    if (txn.txnType === "issue_cancelled") return { ok: false, error: "รายการนี้ถูกยกเลิกไปแล้ว" };
    if (txn.txnType !== "issue") return { ok: false, error: "ยกเลิกได้เฉพาะรายการเบิกเท่านั้น (รับเข้า/คืน/ปรับยอด ต้องแก้ด้วยการปรับยอดแทน)" };
    // เบิกแล้วกลายเป็น Asset จริง — ยกเลิกรายการเบิกเฉย ๆ จะเหลือ Asset ลอยที่ไม่มีที่มา
    if (txn.createdAssetId) return { ok: false, error: "รายการนี้สร้างอุปกรณ์ (Asset) ไปแล้ว — ต้องปลดระวางอุปกรณ์นั้นก่อน จึงจะยกเลิกรายการเบิกได้" };

    const balance = await prisma.$transaction((tx) => cancelIssueInTx(tx, txn, email));
    if (balance == null) return { ok: false, error: "รายการนี้ถูกยกเลิกไปแล้ว" };
    await syncLowStockAlert(txn.stockItemId);
    await logAudit({
      entity: "stock_txn", entityId: txn.id, entityRef: txn.stockItem?.name ?? `#${txn.stockItemId}`,
      action: "update", byEmail: email,
      summary: `ยกเลิกรายการเบิก ${txn.stockItem?.name ?? ""} ${txn.quantity} ${txn.stockItem?.unit ?? ""} (คืนยอดเข้าสต็อก)`,
    });
    revalidateStock(txn.stockItemId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── รูปอุปกรณ์ (Supabase Storage) ────────────────────────────────────────────
/** อัปโหลดรูปอุปกรณ์ในคลัง — เก็บ path ใน imageUrl (แพตเทิร์นเดียวกับ uploadSoftwareLogo) */
export async function uploadStockItemImage(id: number, formData: FormData): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:create");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/SVG)" };
    if (file.size > 2 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 2MB" };

    const { buffer, contentType } = await compressImage(file);
    const ext = contentType === "image/webp" ? "webp" : (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `stock/${id}/image-${Date.now()}.${ext}`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType, upsert: true,
    });
    if (error) throw new Error(error.message);

    const prev = await prisma.stockItem.findUnique({ where: { id }, select: { imageUrl: true, name: true } });
    if (prev?.imageUrl && prev.imageUrl !== path) await admin.storage.from(MEDIA_BUCKET).remove([prev.imageUrl]).catch(() => {});
    await prisma.stockItem.update({ where: { id }, data: { imageUrl: path } });
    await logAudit({ entity: "stock_item", entityId: id, entityRef: prev?.name ?? `#${id}`, action: "update", byEmail: email, summary: `${prev?.imageUrl ? "เปลี่ยนรูป" : "ใส่รูป"}รายการคลัง ${prev?.name ?? ""}` });
    revalidateStock(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeStockItemImage(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("stock:update");
    const prev = await prisma.stockItem.findUnique({ where: { id }, select: { imageUrl: true, name: true } });
    if (prev?.imageUrl) {
      const admin = createAdminClient();
      await admin.storage.from(MEDIA_BUCKET).remove([prev.imageUrl]).catch(() => {});
    }
    await prisma.stockItem.update({ where: { id }, data: { imageUrl: null } });
    await logAudit({ entity: "stock_item", entityId: id, entityRef: prev?.name ?? `#${id}`, action: "update", byEmail: email, summary: `ลบรูปรายการคลัง ${prev?.name ?? ""}` });
    revalidateStock(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── รับเข้า / เบิก / คืน / ปรับยอด ─────────────────────────────────────────────
export async function receiveStock(input: {
  stockItemId: number; quantity: number; documentNo?: string | null; note?: string | null; vendorName?: string | null;
  /** ราคา/หน่วยของครั้งนี้ — ผูกกับ "ครั้งที่ซื้อ" (เก็บประวัติราคา+ร้านต่อรอบ) และอัปเดต StockItem.unitPrice เป็นราคาล่าสุดให้อัตโนมัติ */
  unitPrice?: number | null;
  /** วันหมดประกันของล็อตที่รับเข้าครั้งนี้ — ไม่บังคับ ผูกกับ "ครั้งที่ซื้อ" เหมือน unitPrice และอัปเดต
   *  StockItem.warrantyEnd เป็นค่าล่าสุดให้อัตโนมัติ ใช้เติมค่าเริ่มต้นตอนเบิกออก (แปลงเป็น Asset / เข้าใบซ่อม) */
  warrantyEnd?: string | null;
  /** รายการในคำขอเบิกที่ทำให้เกิดการรับเข้านี้ — ไม่บังคับ (รับเข้าทั่วไปไม่ผูกคำขอ) */
  procurementRequestItemId?: number | null;
}): Promise<ActionResult & { waitingRequests?: WaitingRequest[] }> {
  const vendorId = await findOrCreateVendorId(prisma, input.vendorName);
  const res = await moveStock({
    stockItemId: input.stockItemId, quantity: input.quantity,
    documentNo: input.documentNo, note: input.note, vendorId,
    txnType: "receive", delta: Math.abs(input.quantity),
    unitPrice: input.unitPrice ?? null,
    warrantyEnd: input.warrantyEnd ?? null,
    procurementRequestItemId: input.procurementRequestItemId ?? null,
  });
  // รับเข้าจากหน้าคำขอเอง (ผูก procurementRequestItemId) ไม่ต้องเตือน — คนกดอยู่ที่ใบนั้นอยู่แล้ว
  if (!res.ok || input.procurementRequestItemId) return res;
  return { ...res, waitingRequests: await findWaitingRequests(input.stockItemId) };
}

export type WaitingRequest = { requestNo: string; itemId: number; itemDescription: string; qty: number; reporterName: string };

/**
 * คำขอเบิกที่รอของชิ้นนี้อยู่ ("รอของเข้า") — ใช้เตือนทันทีหลังรับของเข้าคลัง ให้ IT ไปจ่ายต่อ
 * ผูกได้ทั้ง stockItemId (เลือกจากคลังตอนขอ) และ createdStockItemId (สร้างรายการคลังใหม่ตอนรับเข้า)
 * ช่องทางอื่นที่สต็อกเพิ่ม (คืนของ/ปรับยอด/สร้างรายการใหม่) มีหมวดแจ้งเตือน procurementStockArrived รองรับอยู่
 */
async function findWaitingRequests(stockItemId: number): Promise<WaitingRequest[]> {
  const items = await prisma.procurementRequestItem.findMany({
    where: {
      status: "awaiting_stock",
      OR: [{ stockItemId }, { createdStockItemId: stockItemId }],
      request: { deletedAt: null, status: { notIn: ["issued", "rejected", "cancelled"] } },
    },
    select: { id: true, itemDescription: true, quantity: true, issuedQty: true, request: { select: { requestNo: true, reporterName: true } } },
    orderBy: { id: "asc" },
    take: 20,
  });
  return items.map((i) => ({
    requestNo: i.request.requestNo, itemId: i.id, itemDescription: i.itemDescription,
    qty: Math.max(0, i.quantity - i.issuedQty), reporterName: i.request.reporterName,
  }));
}

/** คำขอเบิกที่รอของชิ้นนี้อยู่ — หน้าต่างรับเข้าเรียกตอนเปิด เพื่อบอกก่อนกดว่ารับแล้วมีใบไหนรอจ่าย (หลังรับเข้ายังมีข้อความเตือนเหมือนเดิม) */
export async function getWaitingRequests(stockItemId: number): Promise<WaitingRequest[]> {
  await requireCap("stock:view");
  if (!Number.isInteger(stockItemId) || stockItemId <= 0) return [];
  return findWaitingRequests(stockItemId);
}

export async function returnStock(input: {
  stockItemId: number; quantity: number; employeeId?: number | null; note?: string | null;
}): Promise<ActionResult> {
  return moveStock({ ...input, txnType: "return", delta: Math.abs(input.quantity) });
}

export async function issueStock(input: {
  stockItemId: number; quantity: number; employeeId?: number | null; recipientName?: string | null; departmentId?: number | null;
  documentNo?: string | null; txnDate?: string | null; note?: string | null;
  /** ผูกการเบิกนี้กับใบซ่อม — ไม่บังคับ (การเบิกทั่วไปไม่ต้องผูก) */
  repairTicketId?: number | null;
  /** วันหมดประกันของอะไหล่ล็อตนี้ (เฉพาะตอนเบิกเข้าใบซ่อม) — ไม่บังคับ */
  partWarrantyEnd?: string | null;
  /** รายการในคำขอเบิกที่ทำให้เกิดการเบิกนี้ — ไม่บังคับ */
  procurementRequestItemId?: number | null;
  /** ค่าตั้งต้น "internal" — ต้องเขียนลงไปจริง ไม่ปล่อย null เพราะแถวที่ issueType เป็น null
   *  จะถูกรายงานเหมารวมว่า "ใช้ในองค์กร" อยู่ดี (ทุก filter เขียนเป็น !== "customer")
   *  แต่ query ที่กรองที่ระดับ DB ตีความ null ไม่เหมือนกัน — เขียนให้ชัดปลอดภัยกว่า */
  issueType?: StockIssueType | null;
  /** S/N รายชิ้นที่จ่าย — ไม่บังคับ (src/lib/stock-serials.ts) */
  serialNos?: string[] | null;
}): Promise<ActionResult> {
  return moveStock({ ...input, issueType: input.issueType ?? "internal", txnType: "issue", delta: -Math.abs(input.quantity) });
}

/**
 * ซื้ออะไหล่มาใช้กับใบซ่อมใบเดียว (buy-to-order) — รับเข้าคลังแล้วเบิกออกให้ใบนั้นในคราวเดียว
 *
 * ทำไมต้องผ่านคลังทั้งที่ของไม่ได้ตั้งใจสต็อก: "ร้านที่ซื้อ" · ราคา · ประกันอะไหล่ เก็บอยู่ที่
 * StockTransaction เท่านั้น ถ้าข้ามคลังไปพิมพ์ตัวเลขลงค่าซ่อมตรง ๆ สามอย่างนี้จะไม่ถูกบันทึกที่ไหนเลย
 * และเคลมประกันอะไหล่ทีหลังไม่ได้ (ดู CONTEXT.md "อะไหล่ซื้อเฉพาะงาน" + docs/adr/0017)
 *
 * รับเข้า+เบิกออกอยู่ใน $transaction เดียว และ **ไม่เรียก moveStock ซ้ำสองรอบ** เพราะสองรอบนั้นเป็นคนละ
 * ธุรกรรม — ถ้ารอบเบิกพัง ของจะค้างเป็นยอดคงเหลือที่ไม่มีใครตั้งใจให้มี ผลรวมต่อ onHand ของที่นี่เป็น
 * ศูนย์พอดี (+qty แล้ว -qty) แต่ยังบวก/ลบแบบ atomic ทีละขั้นเพื่อให้ balanceAfter ในสมุดตรงกับยอดจริง
 * เมื่อมีรายการอื่นของสินค้าเดียวกันแทรกพร้อมกัน
 */
export async function purchasePartForRepair(input: {
  repairTicketId: number;
  name: string;
  brand?: string | null;
  model?: string | null;
  unit?: string | null;
  quantity: number;
  vendorName: string;
  unitPrice: number;
  /** วันหมดประกันของอะไหล่ล็อตนี้ — ไม่บังคับ */
  partWarrantyEnd?: string | null;
  note?: string | null;
}): Promise<ActionResult & { stockItemId?: number }> {
  try {
    const { email } = await requireCap("stock:update");
    const name = input.name?.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่ออะไหล่" };
    if (!input.vendorName?.trim()) return { ok: false, error: "ต้องระบุร้านที่ซื้อ" };
    if (!Number.isFinite(input.quantity) || input.quantity <= 0) return { ok: false, error: "จำนวนต้องมากกว่า 0" };
    if (!Number.isFinite(input.unitPrice) || input.unitPrice < 0) return { ok: false, error: "ต้องระบุราคาต่อหน่วย" };
    const unit = input.unit?.trim() || "ชิ้น";
    if (/^\d+$/.test(unit)) return { ok: false, error: "หน่วยนับต้องไม่ใช่ตัวเลขล้วน" };

    const ticket = await prisma.repairTicket.findUnique({
      where: { id: input.repairTicketId },
      select: { id: true, ticketNo: true, status: true, deletedAt: true },
    });
    const blocked = repairTicketPartsBlockReason(ticket);
    if (blocked || !ticket) return { ok: false, error: blocked ?? "ไม่พบใบซ่อมนี้" };

    const vendorId = await findOrCreateVendorId(prisma, input.vendorName);
    // หมวด "อะไหล่" (16) — ของที่ซื้อมาเปลี่ยนชิ้นส่วนอยู่หมวดนี้เสมอ จะได้โผล่ในตัวเลือกอะไหล่ของใบซ่อม
    // ใบอื่นด้วยถ้าเหลือของ (ดู SPARE_PARTS_CATEGORY_CODE ใน actions/lookups.ts)
    const spareCategory = await prisma.assetCategory.findFirst({ where: { code: "16" }, select: { id: true, nameTh: true } });
    // รายการใหม่เข้ากลุ่มคลังที่ชื่อตรงกับหมวดอะไหล่ (กลุ่มเริ่มต้นตั้งจากชื่อหมวด) — ถ้าแอดมินเปลี่ยนชื่อ/ลบไปแล้ว ปล่อยว่างให้จัดกลุ่มเอง
    const spareGroup = spareCategory ? await prisma.stockGroup.findFirst({ where: { name: spareCategory.nameTh }, select: { id: true } }) : null;

    // ใช้กติกากันของซ้ำชุดเดียวกับ createStockItem (ชื่อ+ยี่ห้อ+รุ่น ไม่สนตัวพิมพ์) — ซื้อของรุ่นเดิมซ้ำ
    // ครั้งที่สองต้องไปต่อที่รายการเดิม ไม่ใช่สร้างแถวใหม่ทุกครั้งจนคลังบวม
    const norm = (v: string | null | undefined) => (v?.trim().toLowerCase() || null);
    const candidates = await prisma.stockItem.findMany({
      where: { name: { equals: name, mode: "insensitive" } },
      select: { id: true, brand: true, model: true, variantLabel: true },
    });
    const existing = candidates.find(
      (c) => norm(c.brand) === norm(input.brand) && norm(c.model) === norm(input.model) && norm(c.variantLabel) === null,
    );

    const stockItemId = await prisma.$transaction(async (tx) => {
      const item = existing
        ? await tx.stockItem.findUniqueOrThrow({ where: { id: existing.id } })
        : await tx.stockItem.create({
            data: {
              name, brand: input.brand?.trim() || null, model: input.model?.trim() || null,
              categoryId: spareCategory?.id ?? null, groupId: spareGroup?.id ?? null, unit, onHand: 0, reorderLevel: 0,
              unitPrice: input.unitPrice,
            },
          });

      // บวกแล้วลบแบบ atomic ทีละคำสั่ง (ไม่ใช้ item.onHand ที่อ่านไว้) — ถ้ามีรายการอื่นแทรก ยอดคงเหลือ
      // ในสมุด (balanceAfter) ต้องเป็นยอดจริงหลังแต่ละขั้น ไม่ใช่ค่าที่เดาจากการอ่านตอนต้น
      const afterReceive = (await tx.stockItem.update({
        where: { id: item.id }, data: { onHand: { increment: input.quantity } }, select: { onHand: true },
      })).onHand;
      const afterIssue = await atomicDecrementOnHand(tx, item.id, input.quantity);
      if (afterIssue == null) throw new Error("ตัดยอดอะไหล่ไม่สำเร็จ — กรุณาลองใหม่");
      const today = thTodayDate();
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id, txnType: "receive", quantity: input.quantity, balanceAfter: afterReceive,
          performedByEmail: email, vendorId, unitPrice: input.unitPrice, txnDate: today,
          warrantyEnd: parseDateInput(input.partWarrantyEnd ?? null),
          note: `ซื้อเพื่อใช้กับใบซ่อม ${ticket.ticketNo}`,
        },
      });
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id, txnType: "issue", quantity: input.quantity, balanceAfter: afterIssue, txnDate: today,
          performedByEmail: email, unitPrice: input.unitPrice, issueType: "internal",
          repairTicketId: ticket.id, partWarrantyEnd: parseDateInput(input.partWarrantyEnd ?? null),
          note: input.note?.trim() || null,
        },
      });
      // ยอดคงเหลือกลับมาเท่าเดิม (รับเข้าแล้วเบิกออกทันที) — อัปเดตเฉพาะราคา/ประกันล่าสุดของสินค้า
      await tx.stockItem.update({
        where: { id: item.id },
        data: {
          unitPrice: input.unitPrice,
          ...(input.partWarrantyEnd ? { warrantyEnd: parseDateInput(input.partWarrantyEnd) } : {}),
        },
      });
      return item.id;
    });

    await logAudit({
      entity: "stock_item", entityId: stockItemId, entityRef: name, action: "update", byEmail: email,
      summary: `ซื้ออะไหล่ ${name} ${input.quantity} ${unit} จาก ${input.vendorName.trim()} ใช้กับใบซ่อม ${ticket.ticketNo}`,
    });
    revalidateStock(stockItemId);
    revalidateStockLookups();
    revalidatePath(`/repairs/${ticket.ticketNo}`);
    updateTag("dashboard-alerts");
    return { ok: true, stockItemId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── เบิกของที่ "canConvertToAsset" (เช่น แฟลชไดร์ฟ) — 2 เส้นทางตามปลายทาง ─────────

/**
 * เบิกให้ลูกค้า — ของสิ้นเปลืองจริง ออกจากบริษัทถาวร ไม่มี Asset ID
 * เก็บ recipientOrg + dataCategory ไว้เป็น log การเปิดเผยข้อมูล (PDPA)
 */
export async function issueStockToCustomer(input: {
  stockItemId: number;
  quantity: number;
  recipientOrg: string;
  dataCategory?: string | null;
  employeeId?: number | null; // ผู้ดำเนินการส่งมอบภายใน
  departmentId?: number | null; // แผนกของผู้ดำเนินการ
  approvedById?: number | null; // ผู้อนุมัติ (FK employee — ถ้ามี)
  approverName?: string | null; // ผู้อนุมัติ (รายชื่อประจำ)
  documentNo?: string | null;
  txnDate?: string | null;
  note?: string | null;
  /** รายการในคำขอเบิกที่ทำให้เกิดการส่งมอบนี้ — ไม่บังคับ */
  procurementRequestItemId?: number | null;
  /** S/N รายชิ้นที่ส่งมอบ — ไม่บังคับ (src/lib/stock-serials.ts) */
  serialNos?: string[] | null;
}): Promise<ActionResult> {
  try {
    if (!input.quantity || input.quantity <= 0) return { ok: false, error: "จำนวนต้องมากกว่า 0" };
    if (!input.recipientOrg?.trim()) return { ok: false, error: "ต้องระบุชื่อบริษัท/ลูกค้าที่รับ" };
    const sn = normalizeIssueSerials(input.serialNos, input.quantity);
    if (!sn.ok) return { ok: false, error: sn.error };
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("stock:create");
    const moved = await prisma.$transaction(async (tx) => {
      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      const newOnHand = await atomicDecrementOnHand(tx, item.id, input.quantity);
      if (newOnHand == null) throw new Error(`ยอดคงเหลือไม่พอ (มี ${item.onHand} ${item.unit})`);
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: "issue",
          quantity: input.quantity,
          balanceAfter: newOnHand,
          employeeId: input.employeeId ?? null,
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          txnDate: input.txnDate ? parseDateInput(input.txnDate) ?? thTodayDate() : thTodayDate(),
          note: input.note ?? null,
          departmentId: input.departmentId ?? null,
          issueType: "customer",
          // ราคา ณ วันที่ส่งมอบ — ดูเหตุผลที่ issueStockToInternal ด้านล่าง (ต้องเขียนทั้งสองทาง
          // ไม่งั้นยอดรวมในใบคำขอเบิกจะคิดจากราคาคลังวันนี้แล้วเปลี่ยนค่าเองย้อนหลัง)
          unitPrice: item.unitPrice,
          recipientOrg: input.recipientOrg.trim(),
          dataCategory: input.dataCategory || null,
          approvedBy: input.approvedById ?? null,
          approverName: input.approverName?.trim() || null,
          procurementRequestItemId: input.procurementRequestItemId ?? null,
          serialNos: sn.serials,
        },
      });
      return { name: item.name, unit: item.unit, onHand: newOnHand };
    });
    await syncLowStockAlert(input.stockItemId);
    await logAudit({
      entity: "stock_item", entityId: input.stockItemId, entityRef: moved.name, action: "update", byEmail: email,
      summary: `ส่งมอบให้ลูกค้า ${moved.name} ${input.quantity} ${moved.unit} → ${input.recipientOrg.trim()} (คงเหลือ ${moved.onHand})${sn.serials.length ? ` · S/N ${sn.serials.join(", ")}` : ""}`,
    });
    revalidateStock(input.stockItemId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * เบิกใช้ในองค์กร — แปลงเป็น Asset จริง (auto-gen asset_id ต่อจากเลขเดิมในหมวด 04)
 * ยังอยู่ในบริษัท ใช้ซ้ำ/คืน/ยืมต่อได้ ต้องมี lifecycle เหมือนอุปกรณ์อื่น
 */
export async function issueStockToInternal(input: {
  stockItemId: number;
  employeeId: number;
  departmentId?: number | null;
  siteId?: number | null;
  approvedById?: number | null; // ผู้อนุมัติ (FK employee) — 2569-09-16 เดิมมีแต่ approverName (ข้อความอิสระ)
  approverName?: string | null;
  documentNo?: string | null;
  txnDate?: string | null;
  note?: string | null;
  serialNo?: string | null;                                   // SN ของชิ้นเดียว (กรณีไม่ใช่ชุด)
  vendorName?: string | null;                                 // ร้านที่ซื้อ (ระดับใบเบิก → ทุก Asset)
  warrantyEnd?: string | null;                                // วันหมดประกัน (ระดับใบเบิก → ทุก Asset)
  // ชุด (เช่น คีย์บอร์ด+เมาส์) — 1 หน่วยสต็อก → หลาย Asset แต่ละตัวมี SN/เลขประกันของตัวเอง ผูกกันเป็นชุด
  pieces?: { label?: string | null; serialNo?: string | null; warrantyAdvice?: string | null }[];
  // รับคืนของเก่า พร้อมเบิกของใหม่ → ตั้งของเก่าเป็นชำรุด/สูญหายอัตโนมัติ
  returnedOldAssetId?: number | null;
  returnedOldNote?: string | null;
  returnedOldDisposition?: "retired" | "lost";                // default "retired" (เสีย); "lost" = หาย
  /** รายการในคำขอเบิกที่ทำให้เกิดการเบิกนี้ — ไม่บังคับ */
  procurementRequestItemId?: number | null;
}): Promise<ActionResult & { createdAssetId?: string }> {
  try {
    if (!input.employeeId) return { ok: false, error: "ต้องระบุผู้เบิก" };
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("stock:create");
    const vendorId = await findOrCreateVendorId(prisma, input.vendorName);
    const warrantyEndDate = input.warrantyEnd ? parseDateInput(input.warrantyEnd) : null;

    // ถ้าไม่ส่ง pieces → 1 ชิ้น (พฤติกรรมเดิม) โดยรับ serialNo เดี่ยวได้
    const pieceList = input.pieces && input.pieces.length > 0
      ? input.pieces
      : [{ label: null, serialNo: input.serialNo ?? null }];
    const when = input.txnDate ? parseDateInput(input.txnDate) ?? thTodayDate() : thTodayDate();

    let oldDone: { id: number; assetId: string; disposition: "retired" | "lost" } | null = null;
    const firstAssetId = await prisma.$transaction(async (tx) => {
      // ตรวจของเก่าก่อนทำอะไร — กติกาเดียวกับปลดระวาง/แจ้งสูญหายที่หน้าอุปกรณ์ (ดู replace-old-asset.pure.ts)
      const disposition = input.returnedOldDisposition ?? "retired";
      const old = input.returnedOldAssetId
        ? await tx.asset.findUnique({
            where: { id: input.returnedOldAssetId },
            include: {
              computerSpecs: { select: { assetId: true } },
              repairTickets: { where: OPEN_TICKET_WHERE, select: { id: true }, take: 1 },
            },
          })
        : null;
      if (old) {
        const blocked = oldAssetDispositionBlockReason({
          assetId: old.assetId, status: old.status,
          isComputer: old.computerSpecs != null, hasOpenRepairTicket: old.repairTickets.length > 0,
        }, disposition);
        if (blocked) throw new Error(blocked);
      }

      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      // 1 หน่วยสต็อก (เช่น 1 กล่องชุด) → หัก onHand เพียง 1 ไม่ว่าจะได้ Asset กี่ชิ้น
      const newOnHand = await atomicDecrementOnHand(tx, item.id, 1);
      if (newOnHand == null) throw new Error(`ยอดคงเหลือไม่พอ (มี ${item.onHand} ${item.unit})`);

      // ใช้หมวดของรายการคลัง ถ้ามี ไม่งั้น default เป็นอุปกรณ์เสริม (04)
      const category = item.categoryId
        ? await tx.assetCategory.findUnique({ where: { id: item.categoryId } })
        : await tx.assetCategory.findUnique({ where: { code: "04" } });
      if (!category) throw new Error("ไม่พบหมวดอุปกรณ์สำหรับสร้าง Asset");

      // prefix = category code ตัด 0 นำหน้า (04 → "4") + คง zero-pad
      const prefix = String(parseInt(category.code, 10));
      const existing = await tx.asset.findMany({ where: { categoryId: category.id }, select: { assetId: true } });
      const existingIds = existing.map((a) => a.assetId);

      const baseName = [item.brand, item.model].filter(Boolean).join(" ") || item.name;
      const isSet = pieceList.length > 1;
      const created: { id: number; assetId: string }[] = [];

      for (let i = 0; i < pieceList.length; i++) {
        const piece = pieceList[i];
        // asset_id ถัดไปแบบ incremental (นับรวมตัวที่เพิ่งสร้างในลูปนี้) กันเลขชน
        const assetId = computeNextAssetId(prefix, existingIds);
        existingIds.push(assetId);

        const asset = await tx.asset.create({
          data: {
            assetId,
            categoryId: category.id,
            itemType: piece.label?.trim() || item.name,      // ป้ายชิ้น (เช่น "คีย์บอร์ด"/"เมาส์") ถ้ามี
            deviceName: baseName,
            brand: item.brand,
            series: item.model,
            serialNo: piece.serialNo?.trim() || null,
            vendorId,
            warrantyEnd: warrantyEndDate,
            warrantyAdvice: piece.warrantyAdvice?.trim() || null,
            departmentId: input.departmentId ?? null,
            siteId: input.siteId ?? item.siteId ?? null,
            assignedTo: input.employeeId,
            assignedDate: when,
            dateAdded: when,
            purchasePrice: item.unitPrice,
            status: "active",
            acquisitionSource: "from_stock", // แปลงจากวัสดุสิ้นเปลือง
            remark: `แปลงจากคลังวัสดุสิ้นเปลือง (${item.name})${isSet ? ` · ชุด ${i + 1}/${pieceList.length}` : ""}`,
          },
        });
        created.push({ id: asset.id, assetId: asset.assetId });
        if (category.code === "05") await tx.assetUpsDetail.create({ data: { assetId: asset.id } });
        // คอมพิวเตอร์ต้องมีแถว spec เสมอ เหมือนเครื่องที่สร้างจากหน้าอุปกรณ์
        // ไม่ใช่แค่เรื่องความครบของข้อมูล: `retireAsset` ใช้ `computerSpecs != null` เป็นตัวตัดสินว่า
        // ต้องบังคับกรอกแบบฟอร์มล้างข้อมูล (PDPA) ก่อนปลดระวางไหม — คอมที่เกิดจากคลังแล้วไม่มีแถวนี้
        // จะหลุดด่านนั้นไปทั้งดุ้น
        if (category.code === "01") await tx.assetComputerSpec.create({ data: { assetId: asset.id } });

        await tx.assetMovement.create({
          data: {
            assetId: asset.id,
            movementType: "receive",
            movementDate: when,
            performedByEmail: email,
            notes: "เพิ่มอุปกรณ์เข้าระบบ (แปลงจากคลังวัสดุสิ้นเปลือง)",
          },
        });
        await tx.assetMovement.create({
          data: {
            assetId: asset.id,
            movementType: "assign",
            toEmployeeId: input.employeeId,
            toDepartmentId: input.departmentId ?? null,
            movementDate: when,
            performedByEmail: email,
            documentNo: input.documentNo ?? null,
            notes: input.note ?? "เบิกใช้ในองค์กร",
          },
        });
      }

      // ชุด: ผูกชิ้นถัด ๆ เข้ากับชิ้นแรก (parentAssetId) — ทำหลังสร้างครบ กันเลขชน/รอบอ้างอิง
      if (created.length > 1) {
        for (let i = 1; i < created.length; i++) {
          await tx.asset.update({ where: { id: created[i].id }, data: { parentAssetId: created[0].id } });
        }
      }

      // 1 stock txn ต่อการเบิก 1 หน่วย ผูกกับ Asset ตัวแรก
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: "issue",
          quantity: 1,
          balanceAfter: newOnHand,
          employeeId: input.employeeId,
          departmentId: input.departmentId ?? null,
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          txnDate: when,
          note: input.note ?? null,
          issueType: "internal",
          // ราคา ณ วินาทีที่ของออกจากคลัง — ติดไปกับรายการนี้ตลอดไป ไม่ใช่อ่านราคาปัจจุบันตอนแสดงผล
          // (แบบแผนเดียวกับ moveStock ที่ทำไว้แล้วตั้งแต่ 2569-08-29 ด้วยเหตุผลเดียวกัน: ราคาเป็น
          // สมบัติของล็อตที่ซื้อ ไม่ใช่ของตัวสินค้า ใบที่ปิดไปแล้วต้องไม่เปลี่ยนยอดเองเมื่อราคาคลังขยับ)
          unitPrice: item.unitPrice,
          createdAssetId: created[0]?.id ?? null,
          siteId: input.siteId ?? null,
          approvedBy: input.approvedById ?? null,
          approverName: input.approverName?.trim() || null,
          procurementRequestItemId: input.procurementRequestItemId ?? null,
        },
      });

      // รับคืนของเก่า → ตั้งเป็นชำรุด (retired) หรือ สูญหาย (lost) ตาม disposition
      if (old) {
        const word = disposition === "lost" ? "สูญหาย" : "เสีย";
        await tx.assetMovement.create({
          data: {
            assetId: old.id,
            movementType: disposition === "lost" ? "lost" : "retire",
            fromEmployeeId: old.assignedTo,
            fromDepartmentId: old.departmentId,
            fromLocation: old.location,
            movementDate: when,
            performedByEmail: email,
            documentNo: input.documentNo ?? null,
            notes: `ของเก่า (${word}) พร้อมเบิกของใหม่ ${created[0].assetId}${input.returnedOldNote ? ` · ${input.returnedOldNote}` : ""}`,
          },
        });
        await tx.asset.update({ where: { id: old.id }, data: { status: disposition, assignedTo: null, assignedDate: null } });
        oldDone = { id: old.id, assetId: old.assetId, disposition };
      }

      return created[0].assetId;
    });

    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
    revalidatePath(`/assets/item/${firstAssetId}`);
    revalidatePath("/defects");
    // ทางนี้สร้าง Asset จริงเหมือนหน้า "เพิ่มอุปกรณ์" จึงต้องลง audit เหมือนกัน
    // ไม่งั้นอุปกรณ์ที่เกิดจากคลังจะไม่มีร่องรอยว่าใครเป็นคนสร้างและเมื่อไหร่
    await logAudit({ entity: "asset", entityRef: firstAssetId, action: "create", byEmail: email, summary: "เพิ่มอุปกรณ์ใหม่ (แปลงจากคลังวัสดุสิ้นเปลือง)" });
    // ของเก่าเปลี่ยนสถานะก็ต้องมีร่องรอยของตัวเอง (เดิมไม่มี audit ของเครื่องเก่าเลย)
    const od = oldDone as { id: number; assetId: string; disposition: "retired" | "lost" } | null;
    if (od) {
      await logAudit({
        entity: "asset", entityId: od.id, entityRef: od.assetId, action: "update", byEmail: email,
        summary: `${od.disposition === "lost" ? "แจ้งสูญหาย" : "ปลดระวาง"} (ของเก่า เบิกของใหม่ ${firstAssetId} ทดแทน)`,
      });
    }
    // ทางนี้สร้าง Asset ใหม่ (และอาจเปลี่ยนสถานะของเก่า) — ล้างแคชหน้ารายการอุปกรณ์ด้วย
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true, createdAssetId: firstAssetId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ปรับยอดคงเหลือ — ส่งได้ 2 แบบ: `newOnHand` (ตั้งยอดสัมบูรณ์ จากปุ่มปรับยอด) หรือ `delta` (บวก/ลบส่วนต่าง
 *  จากรอบนับสต็อก) คืน id ของธุรกรรมให้ผู้เรียกผูกกลับได้ (เช่น stock-count.ts) ไม่ต้อง query ซ้ำ
 *  ทั้งสองแบบเขียนแบบ atomic: เดิมอ่าน onHand แล้วเขียนค่าสัมบูรณ์กลับ ถ้ามีรายการเบิกแทรกระหว่างนั้น
 *  ยอดเบิกจะหายไปเงียบ ๆ (lost update ใต้ READ COMMITTED) */
export async function adjustStock(input: {
  stockItemId: number; newOnHand?: number; delta?: number; note?: string | null;
}): Promise<ActionResult & { transactionId?: number }> {
  try {
    const byDelta = input.delta != null;
    if (byDelta ? !Number.isInteger(input.delta) : !Number.isInteger(input.newOnHand)) return { ok: false, error: "จำนวนต้องเป็นเลขจำนวนเต็ม" };
    if (!byDelta && (input.newOnHand as number) < 0) return { ok: false, error: "ยอดคงเหลือต้องไม่ติดลบ" };
    const { email } = await requireCap("stock:update");
    const adjusted = await prisma.$transaction(async (tx) => {
      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      let before: number;
      let after: number;
      if (byDelta) {
        // บวก/ลบส่วนต่างในคำสั่งเดียว — WHERE กันติดลบเช็คกับค่าล่าสุดจริง (row lock) ไม่ใช่ค่าที่อ่านไว้
        const rows = await tx.$queryRaw<{ on_hand: number }[]>(
          Prisma.sql`UPDATE stock_items SET on_hand = on_hand + ${input.delta} WHERE id = ${item.id} AND on_hand + ${input.delta} >= 0 RETURNING on_hand`
        );
        if (!rows[0]) throw new Error(`ปรับยอดแล้วจะติดลบ (คงเหลือตอนนี้ ${item.onHand} ${item.unit}) — กรุณานับใหม่`);
        after = rows[0].on_hand;
        before = after - (input.delta as number);
      } else {
        // ตั้งยอดสัมบูรณ์: เขียนแบบมีเงื่อนไขว่ายอดยังเท่าที่อ่านไว้ (optimistic lock) ถ้ามีรายการอื่นแทรก
        // อ่านใหม่แล้วลองอีกครั้ง — ใน READ COMMITTED การอ่านรอบถัดไปเห็นค่าที่ commit แล้ว
        before = item.onHand;
        let done = false;
        for (let attempt = 0; attempt < 3 && !done; attempt++) {
          if (attempt > 0) before = (await tx.stockItem.findUniqueOrThrow({ where: { id: item.id }, select: { onHand: true } })).onHand;
          const r = await tx.stockItem.updateMany({ where: { id: item.id, onHand: before }, data: { onHand: input.newOnHand } });
          done = r.count === 1;
        }
        if (!done) throw new Error("มีรายการเคลื่อนไหวของสินค้านี้พร้อมกัน — กรุณาลองใหม่อีกครั้ง");
        after = input.newOnHand as number;
      }
      const delta = after - before;
      const txn = await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: "adjust",
          quantity: Math.abs(delta),
          balanceAfter: after,
          performedByEmail: email,
          txnDate: thTodayDate(),
          note: input.note ?? `ปรับยอด (${delta >= 0 ? "+" : ""}${delta})`,
        },
      });
      return { transactionId: txn.id, name: item.name, unit: item.unit, before, after };
    });
    const { transactionId } = adjusted;
    await syncLowStockAlert(input.stockItemId);
    await logAudit({
      entity: "stock_item", entityId: input.stockItemId, entityRef: adjusted.name, action: "update", byEmail: email,
      summary: `ปรับยอด ${adjusted.name} ${adjusted.before} → ${adjusted.after} ${adjusted.unit}`,
    });
    revalidateStock(input.stockItemId);
    return { ok: true, transactionId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

async function moveStock(input: {
  stockItemId: number; quantity: number; delta: number;
  txnType: "receive" | "issue" | "return";
  employeeId?: number | null; recipientName?: string | null; departmentId?: number | null;
  documentNo?: string | null; txnDate?: string | null; note?: string | null; vendorId?: number | null;
  unitPrice?: number | null;
  /** วันหมดประกันของล็อตที่รับเข้าครั้งนี้ — มีความหมายเฉพาะตอน txnType="receive" (pattern เดียวกับ unitPrice) */
  warrantyEnd?: string | null;
  repairTicketId?: number | null;
  /** วันหมดประกันของอะไหล่ล็อตนี้ — มีความหมายเฉพาะตอน repairTicketId ไม่ null */
  partWarrantyEnd?: string | null;
  procurementRequestItemId?: number | null;
  issueType?: StockIssueType | null;
  /** S/N รายชิ้น (เฉพาะ issue) — ไม่บังคับ ตรวจด้วย normalizeIssueSerials */
  serialNos?: string[] | null;
}): Promise<ActionResult> {
  try {
    if (!input.quantity || input.quantity <= 0) return { ok: false, error: "จำนวนต้องมากกว่า 0" };
    const sn = normalizeIssueSerials(input.txnType === "issue" ? input.serialNos : null, input.quantity);
    if (!sn.ok) return { ok: false, error: sn.error };
    const { email } = await requireCap("stock:update");
    // เบิกเข้าใบซ่อมได้เฉพาะใบที่ยังเปิดอยู่ — เดิมไม่เช็คเลย เบิกเข้าใบที่ยกเลิก/ลบ/รับคืนแล้วได้
    if (input.repairTicketId != null) {
      const t = await prisma.repairTicket.findUnique({ where: { id: input.repairTicketId }, select: { status: true, deletedAt: true } });
      const blocked = repairTicketPartsBlockReason(t);
      if (blocked) return { ok: false, error: blocked };
    }
    const moved = await prisma.$transaction(async (tx) => {
      // Re-read on-hand INSIDE the transaction to prevent oversell
      const item = await tx.stockItem.findUniqueOrThrow({ where: { id: input.stockItemId } });
      let newOnHand: number;
      if (input.delta < 0) {
        // ตัดสต็อก (issue) — ต้อง atomic จริง ไม่ใช่แค่ "อ่านในทรานแซกชัน" เฉยๆ (อ่านแล้วเขียนค่าสัมบูรณ์กลับ
        // ยังชนกันได้ถ้าสองรายการอ่านค่าเดียวกันก่อนต่างฝ่ายต่างเขียนทับ) ดู atomicDecrementOnHand ด้านบน
        const decremented = await atomicDecrementOnHand(tx, item.id, -input.delta);
        if (decremented == null) throw new Error(`ยอดคงเหลือไม่พอ (มี ${item.onHand} ${item.unit})`);
        newOnHand = decremented;
        if (input.unitPrice != null) await tx.stockItem.update({ where: { id: item.id }, data: { unitPrice: input.unitPrice } });
      } else {
        // รับเข้า/คืน (delta บวก) ไม่มีความเสี่ยง oversell แต่ต้องบวกแบบ increment ในคำสั่งเดียว — เดิมเขียน
        // ค่าสัมบูรณ์ item.onHand + delta ที่อ่านไว้ ถ้ามีรายการเบิกแทรกระหว่างอ่านกับเขียน ยอดเบิกจะหายไป
        const updated = await tx.stockItem.update({
          where: { id: item.id },
          // ราคา/วันหมดประกันล่าสุด = ค่าปัจจุบันของสินค้า (ผูกกับครั้งที่ซื้อ ไม่ใช่ค่าคงที่ตายตัว) — warrantyEnd
          // อัปเดตเฉพาะตอน receive จริง (คืนของ/return ไม่มีความหมายเรื่องประกัน จึงไม่แตะฟิลด์นี้)
          data: {
            onHand: { increment: input.delta },
            ...(input.unitPrice != null ? { unitPrice: input.unitPrice } : {}),
            ...(input.txnType === "receive" && input.warrantyEnd != null ? { warrantyEnd: parseDateInput(input.warrantyEnd) } : {}),
          },
          select: { onHand: true },
        });
        newOnHand = updated.onHand;
      }
      // ทางที่รับเข้าแบบเร็ว (/today, รับของตามคำขอจัดซื้อ) ไม่ได้ถามราคา → แถวธุรกรรมเคยได้ unitPrice = null
      // แล้วรายงานมูลค่าซื้อ (reports/page.tsx) ที่คิด quantity × unitPrice นับรอบนั้นเป็น 0 บาทเงียบ ๆ
      // ใช้ราคาล่าสุดของสินค้าเป็นค่าตั้งต้นแทน (ไม่เขียนทับ StockItem.unitPrice เพราะไม่ใช่ราคาใหม่จริง)
      // เบิก (issue) ก็ snapshot ราคาปัจจุบันไปด้วยเหมือนกัน — ราคาต่อล็อตขึ้นลง ตอนเบิกเข้าใบซ่อมเบิกราคาไหน
      // ควรติดราคานั้นไปตลอด ไม่ใช่ไปคำนวณค่าซ่อมย้อนหลังด้วยราคาสต็อกปัจจุบันตอนดูทีหลัง (Parts Cost ใน CONTEXT.md)
      const txnUnitPrice = input.unitPrice ?? (input.txnType === "receive" || input.txnType === "issue" ? item.unitPrice : null);
      await tx.stockTransaction.create({
        data: {
          stockItemId: item.id,
          txnType: input.txnType,
          quantity: input.quantity,
          balanceAfter: newOnHand,
          employeeId: input.employeeId ?? null,
          recipientName: input.employeeId ? null : input.recipientName ?? null,
          departmentId: input.departmentId ?? null,
          performedByEmail: email,
          documentNo: input.documentNo ?? null,
          txnDate: input.txnDate ? parseDateInput(input.txnDate) ?? thTodayDate() : thTodayDate(),
          note: input.note ?? null,
          vendorId: input.vendorId ?? null,
          unitPrice: txnUnitPrice,
          serialNos: sn.serials,
          warrantyEnd: input.txnType === "receive" && input.warrantyEnd ? parseDateInput(input.warrantyEnd) : null,
          repairTicketId: input.repairTicketId ?? null,
          partWarrantyEnd: input.partWarrantyEnd ? parseDateInput(input.partWarrantyEnd) : null,
          procurementRequestItemId: input.procurementRequestItemId ?? null,
          ...(input.issueType != null ? { issueType: input.issueType } : {}),
        },
      });
      return { name: item.name, unit: item.unit, onHand: newOnHand };
    });
    await syncLowStockAlert(input.stockItemId);
    revalidateStock(input.stockItemId);
    updateTag("dashboard-alerts");
    const ticket = input.repairTicketId
      ? await prisma.repairTicket.findUnique({ where: { id: input.repairTicketId }, select: { ticketNo: true } })
      : null;
    if (ticket) revalidatePath(`/repairs/${ticket.ticketNo}`);
    // รับเข้า/เบิก/คืน เขียน audit ทุกครั้ง — เดิมมีแต่ "ยกเลิกรายการเบิก" ที่เขียน จึงเห็นร่องรอยตอนยกเลิก
    // แต่ไม่เห็นว่าใครเป็นคนเบิก
    const verb = input.txnType === "receive" ? "รับเข้า" : input.txnType === "issue" ? "เบิก" : "รับคืน";
    await logAudit({
      entity: "stock_item", entityId: input.stockItemId, entityRef: moved.name, action: "update", byEmail: email,
      summary: `${verb} ${moved.name} ${input.quantity} ${moved.unit}${ticket ? ` เข้าใบซ่อม ${ticket.ticketNo}` : ""} (คงเหลือ ${moved.onHand})${sn.serials.length ? ` · S/N ${sn.serials.join(", ")}` : ""}`,
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Create or clear a low_stock alert based on current on-hand vs reorder level. */
async function syncLowStockAlert(stockItemId: number) {
  const item = await prisma.stockItem.findUnique({ where: { id: stockItemId } });
  if (!item) return;
  const low = item.reorderLevel > 0 && item.onHand <= item.reorderLevel;
  const existing = await prisma.alertNotification.findFirst({
    where: { stockItemId, alertType: "low_stock", isSent: false },
  });
  if (low && !existing) {
    await prisma.alertNotification.create({
      data: {
        alertType: "low_stock",
        stockItemId,
        alertDate: thTodayDate(),
        daysBefore: 0,
      },
    });
  } else if (!low && existing) {
    await prisma.alertNotification.delete({ where: { id: existing.id } });
  }
}
