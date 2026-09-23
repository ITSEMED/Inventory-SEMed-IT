"use server";

import { matchVendorByName } from "@/lib/vendor-name";
import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { procurementStamp } from "@/lib/procurement-flow";
import { Prisma, type RequestPriority } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth } from "./_session";
import { generateTrackToken } from "@/lib/track-token-server";
import { logAudit } from "./audit";
import { issueStockToInternal, issueStockToCustomer, issueStock, receiveStock, createStockItem } from "./stock";
import { createAsset, issueAsset } from "./assets";
import { parseDateInput } from "@/lib/utils";
import { nextLineNo, rollupRequestStatus, validateItems, type ItemStatus, type IssueMode } from "@/lib/procurement";

type ActionResult = { success: boolean; error?: string };

export type ProcItemInput = {
  itemDescription: string;
  stockItemId?: number | null;
  quantity?: number;
  categoryId?: number | null;
  requestKind?: "new" | "replace_broken" | "replace_lost";
  oldAssetId?: number | null;
};

/** ปิดใบอัตโนมัติเมื่อทุกรายการจบแล้ว — เรียกหลังทุก action ที่แตะรายการ */
async function applyRollup(requestId: number): Promise<void> {
  const items = await prisma.procurementRequestItem.findMany({
    where: { requestId },
    select: { status: true },
  });
  const next = rollupRequestStatus(items as { status: ItemStatus }[]);
  if (!next) return;
  await prisma.procurementRequest.update({
    where: { id: requestId },
    data: { status: next, closedAt: new Date() },
  });
}

function revalidate() {
  revalidatePath("/procurement");
  revalidatePath("/movements");
  revalidatePath("/defects");
  // การ์ด "ค้างเบิก" บน /stock อ่านสถานะ ProcurementRequestItem (pending/awaiting_stock) ที่ไฟล์นี้
  // แก้อยู่ — /stock ครอบด้วย unstable_cache (PAGE_CACHE_TAGS.stock) ต้อง updateTag คู่กันเสมอ
  updateTag(PAGE_CACHE_TAGS.stock);
  updateTag(PAGE_CACHE_TAGS.procurement);
}

/** บันทึก audit ต่อคำร้อง — ใช้ requestNo (PR-…) เป็น entityRef ให้คนอ่านรู้เรื่อง */
async function auditReq(id: number, action: "create" | "update" | "delete", summary: string, byEmail?: string | null) {
  const r = await prisma.procurementRequest.findUnique({ where: { id }, select: { requestNo: true } });
  await logAudit({ entity: "procurement_request", entityId: id, entityRef: r?.requestNo ?? null, action, summary, byEmail });
}

// ── ออกเลขคำร้องรายวัน PR-YYYYMMDD-NNNN (มิเรอร์ report-issue) ─────────────────
function dailyPrefix(now = new Date()): string {
  const d = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `PR-${d}-`;
}
async function nextSeq(prefix: string): Promise<number> {
  const last = await prisma.procurementRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true },
  });
  const n = last ? parseInt(last.requestNo.slice(prefix.length), 10) : 0;
  return (Number.isFinite(n) ? n : 0) + 1;
}

// ── สร้างคำร้อง (IT คีย์เองในระบบ — source=internal) ──────────────────────────
export async function createProcurementRequest(input: {
  reporterName: string;
  reporterPhone?: string | null;
  requesterEmployeeId?: number | null;
  departmentId?: number | null;
  neededByDate?: string | null;
  reason?: string | null;
  priority?: RequestPriority;
  items: ProcItemInput[];
}): Promise<ActionResult & { requestNo?: string }> {
  try {
    const op = await requireCap("procurement:write");
    if (!input.reporterName?.trim()) return { success: false, error: "ต้องระบุชื่อผู้ขอ" };
    const bad = validateItems(input.items.map((i) => ({ itemDescription: i.itemDescription, quantity: i.quantity ?? 1 })));
    if (bad) return { success: false, error: bad };

    const prefix = dailyPrefix();
    let requestNo = "";
    for (let attempt = 0; attempt < 6; attempt++) {
      const seq = await nextSeq(prefix);
      requestNo = `${prefix}${String(seq).padStart(4, "0")}`;
      // ต้องออก trackToken ให้เหมือนใบที่มาจากฟอร์มสาธารณะ — ไม่งั้นใบที่ IT คีย์เองจะแชร์ลิงก์ติดตาม
      // (/track-request/[token]) ไม่ได้
      const trackToken = generateTrackToken();
      try {
        await prisma.procurementRequest.create({
          data: {
            requestNo,
            trackToken,
            source: "internal",
            reporterName: input.reporterName.trim(),
            reporterPhone: input.reporterPhone?.trim() || null,
            requesterEmployeeId: input.requesterEmployeeId ?? null,
            departmentId: input.departmentId ?? null,
            neededByDate: input.neededByDate ? parseDateInput(input.neededByDate) : null,
            reason: input.reason?.trim() || null,
            priority: input.priority ?? "medium",
            items: {
              create: input.items.map((it, idx) => ({
                lineNo: idx + 1,
                itemDescription: it.itemDescription.trim(),
                stockItemId: it.stockItemId ?? null,
                quantity: it.quantity && it.quantity > 0 ? it.quantity : 1,
                categoryId: it.categoryId ?? null,
                requestKind: it.requestKind ?? "new",
                oldAssetId: it.oldAssetId ?? null,
              })),
            },
          },
        });
        const row = await prisma.procurementRequest.findUnique({ where: { requestNo }, select: { id: true } });
        if (row) await auditReq(row.id, "create", `สร้างคำร้องขอ ${input.items.length} รายการ: ${input.items.map((i) => i.itemDescription.trim()).join(", ").slice(0, 200)}`, op.email);
        revalidate();
        return { success: true, requestNo };
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
        throw e;
      }
    }
    return { success: false, error: "ออกเลขคำร้องไม่สำเร็จ กรุณาลองใหม่" };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── ตั้งสถานะระหว่างทาง (IT) — รอดำเนินการ / กำลังตรวจของชำรุด / รอสั่งของ ────────
/**
 * ตั้งสถานะระหว่างทาง + บันทึกเวลา/ผู้ทำ/หมายเหตุ
 *
 * เดิมมี verifyRequest()/approveRequest() ที่เขียนข้อมูลพวกนี้ครบ แต่ **ไม่เคยถูกเรียกจาก UI เลย**
 * (โค้ดตาย) ส่วนดรอปดาวน์ที่คนใช้จริงเรียกตัวนี้ ซึ่งเขียนแค่ status → เวลาว่างทั้งตาราง
 * รวมมาไว้ที่เดียวแล้ว ไม่ต้องมีสองทางที่ทำงานคนละครึ่ง
 */
export async function setProcStatus(id: number, status: "requested" | "verified" | "approved" | "ordered", note?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const req = await prisma.procurementRequest.findUnique({
      where: { id },
      select: { status: true, verifiedAt: true, approvedAt: true, orderedAt: true },
    });
    if (!req) return { success: false, error: "ไม่พบคำขอ" };
    if (["issued", "rejected", "cancelled"].includes(req.status)) return { success: false, error: "คำขอนี้ปิดแล้ว" };
    // 🐛 ของเดิม update แค่ status → verified_at/ordered_at ว่างทั้งตาราง ไทม์ไลน์จึงไม่มีเวลาให้แสดง
    // procurementStamp เขียนเวลาเฉพาะครั้งแรกที่เข้าสถานะนั้น (ย้อนกลับไม่รีเซ็ตของเดิม) — มีเทสต์คุม
    await prisma.procurementRequest.update({
      where: { id },
      data: {
        status,
        ...procurementStamp(status, req, new Date(), op.email),
        ...(status === "verified" && note?.trim() ? { verifyNote: note.trim() } : {}),
        ...(status === "approved" && note?.trim() ? { approveNote: note.trim() } : {}),
      },
    });
    const th: Record<string, string> = { requested: "รอดำเนินการ", verified: "กำลังตรวจสอบอุปกรณ์ชำรุด", approved: "อนุมัติแล้ว", ordered: "รอสั่งของ/รอของเข้า" };
    await auditReq(id, "update", `อัปเดตสถานะ → ${th[status]}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── ตีกลับ ────────────────────────────────────────────────────────────────────
export async function rejectRequest(id: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    if (!reason?.trim()) return { success: false, error: "กรุณาระบุเหตุผลที่ตีกลับ" };
    // เดิมไม่เช็คสถานะปัจจุบันเลย ต่างจาก setProcStatus/addRequestItem ในไฟล์เดียวกันที่มี guard —
    // ตีกลับใบที่จ่ายของไปแล้ว (issued) หรือตีกลับซ้ำได้โดยไม่มี error ใดๆ
    const existing = await prisma.procurementRequest.findUnique({ where: { id }, select: { status: true } });
    if (!existing) return { success: false, error: "ไม่พบคำขอ" };
    if (["issued", "rejected", "cancelled"].includes(existing.status)) return { success: false, error: "คำขอนี้ปิดแล้ว" };
    await prisma.procurementRequest.update({
      where: { id },
      data: { status: "rejected", resolutionNote: reason.trim(), closedAt: new Date() },
    });
    await auditReq(id, "update", `ตีกลับคำร้อง: ${reason.trim().slice(0, 120)}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── เปิดเคสใหม่ (ย้อนจากตีกลับ/ยกเลิก → รอดำเนินการ) กันกดพลาด ────────────────────
export async function reopenProcRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const req = await prisma.procurementRequest.findUnique({ where: { id }, select: { status: true } });
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    if (req.status !== "rejected" && req.status !== "cancelled") return { success: false, error: "เปิดใหม่ได้เฉพาะคำร้องที่ตีกลับหรือยกเลิก" };
    await prisma.procurementRequest.update({
      where: { id },
      data: { status: "requested", closedAt: null, resolutionNote: null },
    });
    await auditReq(id, "update", `เปิดเคสใหม่ (จาก ${req.status === "rejected" ? "ตีกลับ" : "ยกเลิก"})`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── บันทึกเลข PO (จัดซื้อสั่งของแล้ว — PO อยู่นอกระบบ เก็บแค่เลขอ้างอิง) ─────────
export async function markOrdered(id: number, input: {
  poNumber: string; vendorName?: string | null; orderedAt?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    if (!input.poNumber?.trim()) return { success: false, error: "กรุณาระบุเลข PO" };
    const req = await prisma.procurementRequest.findUnique({ where: { id }, select: { status: true } });
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    // เดิมรอสถานะ "approved" ซึ่งไม่มีทางเกิดในระบบปัจจุบันแล้ว (approveRequest() ถูกลบทิ้งไปแล้ว —
    // ดู comment หัว procurement-flow.ts) ทำให้ฟังก์ชันนี้ reject ทุกการเรียกเสมอ แก้ให้ตรงกับ flow
    // จริง (requested → verified → ordered) รอสถานะ "verified" แทน
    if (req.status !== "verified") return { success: false, error: "บันทึก PO ได้เฉพาะคำร้องที่ตรวจสอบแล้ว" };
    // ผูก vendorId ด้วย — เดิมเขียนแค่ vendorName ใบที่กด "สั่งซื้อแล้ว" จึงไม่เคยโผล่ในหน้าร้าน
    // (/vendors/[id] กรองด้วย vendorId) จับคู่แบบ normalize ตรงเป๊ะเท่านั้น ไม่เดาชื่อคล้าย และไม่สร้างร้านใหม่
    // (ช่องนี้เป็น Combobox ที่พิมพ์เองได้ ชื่อที่ไม่ตรงร้านไหนเก็บเป็นข้อความเฉย ๆ เหมือนเดิม)
    const vendorName = input.vendorName?.trim() || null;
    const vendorId = vendorName
      ? matchVendorByName(vendorName, await prisma.vendor.findMany({ select: { id: true, name: true } }))?.id ?? null
      : null;
    await prisma.procurementRequest.update({
      where: { id },
      data: {
        status: "ordered",
        poNumber: input.poNumber.trim(),
        vendorName,
        vendorId,
        orderedAt: input.orderedAt ? parseDateInput(input.orderedAt) ?? new Date() : new Date(),
      },
    });
    await auditReq(id, "update", `บันทึกเลข PO ${input.poNumber.trim()}${input.vendorName?.trim() ? ` · ${input.vendorName.trim()}` : ""}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── รับเข้าคลังตามรายการ — แต่ละรายการผูกคลังคนละตัว จึงต้องทำระดับรายการ ──────────
export async function receiveItemToStock(itemId: number, input: {
  stockItemId?: number | null;
  newItemName?: string | null;
  categoryId?: number | null;
  documentNo?: string | null;
  note?: string | null;
}): Promise<ActionResult & { stockItemId?: number }> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({
      where: { id: itemId },
      include: { request: { select: { id: true, requestNo: true, status: true, poNumber: true } } },
    });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued" || item.status === "cancelled") return { success: false, error: "รายการนี้ปิดแล้ว" };

    let stockItemId = input.stockItemId ?? item.stockItemId ?? null;
    if (stockItemId) {
      const r = await receiveStock({ stockItemId, quantity: item.quantity, documentNo: input.documentNo ?? item.request.poNumber, note: input.note ?? null, procurementRequestItemId: itemId });
      if (!r.ok) return { success: false, error: r.error };
    } else {
      const r = await createStockItem({
        name: input.newItemName?.trim() || item.itemDescription,
        categoryId: input.categoryId ?? item.categoryId ?? null,
        initialQty: item.quantity,
        canConvertToAsset: true,
      });
      if (!r.ok || !r.id) return { success: false, error: r.error ?? "สร้างรายการคลังไม่สำเร็จ" };
      stockItemId = r.id;
    }

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: { createdStockItemId: stockItemId, status: "pending" },
    });
    await auditReq(item.request.id, "update", `รับเข้าคลังรายการ #${item.lineNo} ${item.quantity} หน่วย (stock #${stockItemId})`, op.email);
    revalidate();
    return { success: true, stockItemId: stockItemId ?? undefined };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── เบิกจ่ายรายการ — 4 ทางตามปลายทางของของชิ้นนั้น ───────────────────────────────
export type IssueItemInput = {
  mode: IssueMode;
  /**
   * จ่ายกี่ชิ้นในรอบนี้ — ไม่ส่งมา = จ่ายให้ครบที่เหลือ
   * โหมดที่ออกเลขครุภัณฑ์ (direct_asset/internal) ถูกบีบเป็น 1 ชิ้นต่อครั้งเสมอ เพราะสร้างเครื่องได้ทีละตัว
   */
  qty?: number;
  // ร่วมทุกโหมดที่ตัดคลัง
  stockItemId?: number | null;
  receiveQty?: number | null;                 // ของหมด → รับเข้าก่อน N หน่วยแล้วค่อยจ่าย
  note?: string | null;
  // internal
  employeeId?: number | null;
  departmentId?: number | null;
  siteId?: number | null;
  approvedById?: number | null;
  approverName?: string | null;
  serialNo?: string | null;
  vendorName?: string | null;
  warrantyEnd?: string | null;
  pieces?: { label?: string | null; serialNo?: string | null; warrantyAdvice?: string | null }[];
  oldAssetId?: number | null;
  oldDisposition?: "retired" | "lost" | "none";
  // customer
  recipientOrg?: string | null;
  dataCategory?: string | null;
  // direct_asset
  asset?: {
    categoryCode: string;
    assetId: string;
    brand?: string | null;
    series?: string | null;
    serialNo?: string | null;
    deviceName?: string | null;
    warrantyEnd?: string | null;
    purchasePrice?: number | null;
    vendorName?: string | null;
  };
};

/**
 * จ่าย 1 รายการในคำขอ — 4 ทางตามปลายทางของของชิ้นนั้น
 * ทางที่ตัดคลัง (internal/customer/consumable) ใช้ action ของโมดูลคลังเดิมทั้งหมด
 * ทาง direct_asset ไม่แตะคลังเลย (ของที่ซื้อตรงจากจัดซื้อ)
 */
export async function issueRequestItem(itemId: number, input: IssueItemInput): Promise<ActionResult & { createdAssetId?: string }> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({
      where: { id: itemId },
      include: { request: { select: { id: true, requestNo: true, poNumber: true, departmentId: true, status: true } } },
    });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "cancelled") return { success: false, error: "รายการนี้ถูกตัดออกแล้ว" };
    const req = item.request;

    // ── จำนวนที่จะจ่ายรอบนี้ ──
    // ขอ 2 มีของ 1 = เรื่องปกติ จึงจ่ายทีละส่วนได้ ระบบจำว่าจ่ายไปแล้วกี่ชิ้นใน issuedQty
    const remaining = item.quantity - item.issuedQty;
    if (remaining <= 0) return { success: false, error: "รายการนี้จ่ายครบแล้ว" };
    const asked = input.qty ?? remaining;
    if (!Number.isInteger(asked) || asked < 1) return { success: false, error: "จำนวนที่จ่ายต้องเป็นจำนวนเต็มอย่างน้อย 1" };
    if (asked > remaining) return { success: false, error: `จ่ายได้อีกไม่เกิน ${remaining} ชิ้น (ขอ ${item.quantity} · จ่ายไปแล้ว ${item.issuedQty})` };

    // โหมดที่ "ออกเลขครุภัณฑ์" สร้างอุปกรณ์ได้ครั้งละ 1 ตัวเท่านั้น (คนละเครื่อง = คนละ serial/เลขครุภัณฑ์)
    // จึงบังคับ 1 ชิ้นต่อครั้งแล้วให้กดซ้ำ ดีกว่าปั๊มเครื่องหลายตัวจากฟอร์มเดียวที่กรอก serial มาชุดเดียว
    const perCallCap = input.mode === "direct_asset" ? 1 : input.mode === "internal" ? (input.pieces?.length || 1) : asked;
    const qty = Math.min(asked, perCallCap);

    let createdAssetIdStr: string | undefined;
    let createdAssetNumericId: number | null = null;
    let usedStockItemId: number | null = null;

    if (input.mode === "direct_asset") {
      const a = input.asset;
      if (!a?.assetId?.trim() || !a.categoryCode) return { success: false, error: "ต้องระบุหมวดและเลขครุภัณฑ์" };
      // createAsset() และ issueAsset() ด้านล่างเป็น server action คนละตัว ไม่ได้อยู่ใน $transaction เดียวกัน
      // (จะทำให้เป็น transaction เดียวได้ต้องรื้อ signature ของทั้งคู่ให้รับ tx ภายนอก — ผลกระทบกว้างเกินไปสำหรับจุดนี้)
      // จึงกันเคส "สร้างเครื่องสำเร็จแต่ผูกผู้ใช้พัง" ด้วยการเช็ค item.createdAssetId ก่อนเสมอ:
      // ถ้ามีอยู่แล้ว (รีทรายหลังพังครั้งก่อน) ใช้เครื่องเดิมต่อ ไม่สร้างซ้ำ (กันชน unique assetId)
      // ⚠️ ใช้เช็คพอยต์ได้เฉพาะตอนที่ยังไม่เคยจ่ายชิ้นไหนสำเร็จเลย
      // ถ้าจ่ายไปแล้วบางส่วน createdAssetId คือ "เครื่องของรอบก่อน" ที่จ่ายสำเร็จไปแล้ว
      // เอามาใช้ซ้ำจะกลายเป็นจ่าย 2 ชิ้นแต่ได้เครื่องเดียว
      if (item.createdAssetId && item.issuedQty === 0) {
        const existing = await prisma.asset.findUnique({ where: { id: item.createdAssetId }, select: { id: true, assetId: true } });
        if (existing) { createdAssetIdStr = existing.assetId; createdAssetNumericId = existing.id; }
      }
      if (createdAssetNumericId == null) {
        const r = await createAsset({
          assetId: a.assetId.trim(),
          categoryCode: a.categoryCode,
          data: {
            deviceName: a.deviceName ?? null, brand: a.brand ?? null, series: a.series ?? null,
            serialNo: a.serialNo ?? null, departmentId: input.departmentId ?? req.departmentId ?? null,
            dateAdded: new Date().toISOString().slice(0, 10),
            warrantyEnd: a.warrantyEnd ?? null, purchasePrice: a.purchasePrice ?? null,
            vendorName: a.vendorName ?? null,
            status: input.employeeId ? "active" : "spare",
            // ผูก paper trail ไว้บนตัว asset: อ้างคำขอ + PO (คำขอเก็บผู้ขอ/ผู้อนุมัติ/เหตุผลครบ)
            remark: `จัดซื้อตามคำขอ ${req.requestNo}${req.poNumber ? ` · PO ${req.poNumber}` : ""}`,
          },
          revalidatePaths: ["/procurement"],
        });
        if (!r.ok || !r.id || !r.assetId) return { success: false, error: r.error ?? "สร้างอุปกรณ์ไม่สำเร็จ" };
        createdAssetIdStr = r.assetId;
        createdAssetNumericId = r.id;
        // เช็คพอยต์ทันทีที่สร้างเครื่องสำเร็จ — ถ้าขั้นตอนถัดไป (ผูกผู้ใช้) พัง แล้วกดจ่ายซ้ำ
        // รอบถัดไปจะเจอ item.createdAssetId ตรงนี้แล้วข้ามการสร้างเครื่องซ้ำไปเลย
        await prisma.procurementRequestItem.update({ where: { id: itemId }, data: { createdAssetId: createdAssetNumericId } });
      }
      // มีผู้รับ → ผูกอุปกรณ์กับพนักงานทันที (บันทึก movement ให้ครบ) — ข้ามถ้าผูกไปแล้วจากรอบก่อน (status เป็น active แล้ว)
      if (input.employeeId) {
        const current = await prisma.asset.findUnique({ where: { id: createdAssetNumericId }, select: { assignedTo: true } });
        if (!current?.assignedTo) {
          const ir = await issueAsset({
            assetId: createdAssetNumericId, toEmployeeId: input.employeeId,
            toDepartmentId: input.departmentId ?? req.departmentId ?? null,
            documentNo: req.poNumber, note: `เบิกตามคำขอ ${req.requestNo}`,
          });
          if (!ir.ok) return { success: false, error: ir.error ?? "ผูกผู้ใช้งานไม่สำเร็จ" };
        }
      }
    } else {
      const stockItemId = input.stockItemId ?? item.stockItemId ?? item.createdStockItemId ?? null;
      if (!stockItemId) return { success: false, error: "ต้องเลือกรายการคลังที่จะจ่าย" };
      usedStockItemId = stockItemId;

      if (input.receiveQty && input.receiveQty > 0) {
        const rr = await receiveStock({ stockItemId, quantity: input.receiveQty, note: `รับเข้าก่อนจ่ายตามคำขอ ${req.requestNo}`, procurementRequestItemId: itemId });
        if (!rr.ok) return { success: false, error: rr.error ?? "รับเข้าไม่สำเร็จ" };
      }

      if (input.mode === "internal") {
        if (!input.employeeId) return { success: false, error: "ต้องระบุผู้เบิก" };
        const oldAssetId = input.oldAssetId ?? item.oldAssetId ?? null;
        const disposition = input.oldDisposition ?? "retired";
        const useOld = oldAssetId != null && disposition !== "none";
        const r = await issueStockToInternal({
          stockItemId, employeeId: input.employeeId,
          departmentId: input.departmentId ?? req.departmentId ?? null,
          siteId: input.siteId ?? null,
          approvedById: input.approvedById ?? null,
          approverName: input.approverName ?? null,
          documentNo: req.poNumber,
          note: input.note ?? `เบิกตามคำขอ ${req.requestNo} รายการ #${item.lineNo}`,
          serialNo: input.serialNo ?? null,
          vendorName: input.vendorName ?? null,
          warrantyEnd: input.warrantyEnd ?? null,
          pieces: input.pieces && input.pieces.length > 0 ? input.pieces : undefined,
          returnedOldAssetId: useOld ? oldAssetId : null,
          returnedOldNote: useOld ? `แทนที่ตามคำร้อง ${req.requestNo}` : null,
          returnedOldDisposition: disposition === "lost" ? "lost" : "retired",
          procurementRequestItemId: itemId,
        });
        if (!r.ok || !r.createdAssetId) return { success: false, error: r.error ?? "เบิกจ่ายไม่สำเร็จ" };
        createdAssetIdStr = r.createdAssetId;
        const asset = await prisma.asset.findUnique({ where: { assetId: r.createdAssetId }, select: { id: true } });
        createdAssetNumericId = asset?.id ?? null;
      } else if (input.mode === "customer") {
        if (!input.recipientOrg?.trim()) return { success: false, error: "ต้องระบุชื่อบริษัท/ลูกค้าที่รับ" };
        const r = await issueStockToCustomer({
          stockItemId, quantity: qty,
          recipientOrg: input.recipientOrg.trim(),
          dataCategory: input.dataCategory ?? null,
          employeeId: input.employeeId ?? null,
          departmentId: input.departmentId ?? req.departmentId ?? null,
          approvedById: input.approvedById ?? null,
          approverName: input.approverName ?? null,
          documentNo: req.poNumber,
          note: input.note ?? `ส่งมอบตามคำขอ ${req.requestNo} รายการ #${item.lineNo}`,
          procurementRequestItemId: itemId,
        });
        if (!r.ok) return { success: false, error: r.error ?? "ส่งมอบไม่สำเร็จ" };
      } else {
        const r = await issueStock({
          stockItemId, quantity: qty,
          employeeId: input.employeeId ?? null,
          departmentId: input.departmentId ?? req.departmentId ?? null,
          documentNo: req.poNumber,
          note: input.note ?? `เบิกตามคำขอ ${req.requestNo} รายการ #${item.lineNo}`,
          procurementRequestItemId: itemId,
        });
        if (!r.ok) return { success: false, error: r.error ?? "เบิกไม่สำเร็จ" };
      }
    }

    const issuedQty = item.issuedQty + qty;
    const complete = issuedQty >= item.quantity;
    // เดิม read-then-write ธรรมดา — item.issuedQty ที่อ่านไว้บรรทัด 342 กับตอนเขียนนี้ไม่มี lock คั่นกลาง
    // สองคนเปิดใบเดียวกันพร้อมกัน (หรือกดปุ่มซ้ำเร็วๆ) จะอ่าน issuedQty เท่ากัน ตัดสต็อกจริงทั้งคู่
    // (จุดนั้น atomic แล้ว) แต่ค่า issuedQty ที่เขียนกลับจะเป็น lost update (ค่าใครเขียนทีหลังชนะ
    // เฉยๆ ไม่ใช่ผลรวม) ทำให้ "ค้างจ่าย" ในแดชบอร์ดไม่ตรงกับที่ตัดสต็อกจริง — updateMany พร้อม
    // WHERE issuedQty เดิม เป็น optimistic lock อย่างง่าย เช็ค-แล้ว-เขียนในคำสั่งเดียว
    const updated = await prisma.procurementRequestItem.updateMany({
      where: { id: itemId, issuedQty: item.issuedQty },
      data: {
        issuedQty,
        // จ่ายไม่ครบ = ยังค้างอยู่ ใช้ awaiting_stock (รอของเข้า) ซึ่งเป็นเหตุผลจริงเกือบทุกครั้ง
        // rollupRequestStatus นับ awaiting_stock ว่ายังไม่จบอยู่แล้ว ใบจึงไม่ถูกปิดก่อนเวลา
        status: complete ? "issued" : "awaiting_stock",
        issueMode: input.mode,
        createdStockItemId: usedStockItemId,
        // อย่าล้างเครื่องที่เคยผูกไว้ทิ้งตอนจ่ายรอบถัดไปที่ไม่ได้สร้างเครื่อง
        ...(createdAssetNumericId != null ? { createdAssetId: createdAssetNumericId } : {}),
        issuedAt: new Date(),
        issuedByEmail: op.email ?? null,
      },
    });
    if (updated.count === 0) {
      return { success: false, error: "มีคนบันทึกการจ่ายรายการนี้ไปพร้อมกัน — สต็อก/เครื่องที่สร้างไว้ข้างต้นถูกตัดแล้ว กรุณารีเฟรชหน้าเพื่อดูยอดล่าสุด" };
    }
    const qtyNote = complete ? `×${qty}` : `×${qty} (สะสม ${issuedQty}/${item.quantity} — ยังขาด ${item.quantity - issuedQty})`;
    await auditReq(req.id, "update", `จ่ายรายการ #${item.lineNo} (${item.itemDescription} ${qtyNote}) · ${input.mode}${createdAssetIdStr ? ` → ${createdAssetIdStr}` : ""}`, op.email);
    await applyRollup(req.id);
    revalidate();
    return { success: true, createdAssetId: createdAssetIdStr };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── ยกเลิก / ลบ (soft-delete → ถังขยะ) ───────────────────────────────────────
export async function cancelRequest(id: number, reason?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    // เดิมไม่เช็คสถานะปัจจุบันเลย — ยกเลิกใบที่ issued แล้วได้ ทำให้ ProcurementRequest.status="cancelled"
    // ทั้งที่ ProcurementRequestItem.status ของรายการข้างในยังเป็น "issued" (ของออกไปแล้วจริง) ขัดกันเอง
    const existing = await prisma.procurementRequest.findUnique({ where: { id }, select: { status: true } });
    if (!existing) return { success: false, error: "ไม่พบคำขอ" };
    if (["issued", "rejected", "cancelled"].includes(existing.status)) return { success: false, error: "คำขอนี้ปิดแล้ว" };
    await prisma.procurementRequest.update({
      where: { id },
      data: { status: "cancelled", resolutionNote: reason?.trim() || null, closedAt: new Date() },
    });
    await auditReq(id, "update", `ยกเลิกคำร้อง${reason?.trim() ? `: ${reason.trim().slice(0, 120)}` : ""}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    await prisma.procurementRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    await auditReq(id, "delete", "ลบคำร้อง (ย้ายไปถังขยะ)", op.email);
    revalidate();
    revalidatePath("/settings/trash");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── อ่านแล้ว/ยังไม่อ่าน (ต่อผู้ใช้) — ให้หน้ารายการขึ้นจุด "ใหม่" เฉพาะคำขอที่ผู้ใช้คนนั้นยังไม่เคยเปิดดู ──
export async function markProcurementRequestRead(requestId: number): Promise<ActionResult> {
  try {
    const op = await requireAuth();
    if (!op.email) return { success: true }; // ไม่มีอีเมล (เช่น session ไม่ครบ) — ไม่ใช่ error ที่ต้องแจ้งผู้ใช้ แค่ข้ามไป
    await prisma.procurementRequestRead.upsert({
      where: { userEmail_requestId: { userEmail: op.email, requestId } },
      create: { userEmail: op.email, requestId },
      update: { readAt: new Date() },
    });
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── รายการในคำขอ (Phase 8a) ──────────────────────────────────────────────────

export async function addRequestItem(requestId: number, input: ProcItemInput): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    if (!input.itemDescription?.trim()) return { success: false, error: "ต้องระบุอุปกรณ์" };
    const req = await prisma.procurementRequest.findUnique({ where: { id: requestId }, select: { status: true } });
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    if (["issued", "rejected", "cancelled"].includes(req.status)) return { success: false, error: "คำขอนี้ปิดแล้ว เพิ่มรายการไม่ได้" };

    const items = await prisma.procurementRequestItem.findMany({ where: { requestId }, select: { lineNo: true } });
    const line = nextLineNo(items);
    await prisma.procurementRequestItem.create({
      data: {
        requestId, lineNo: line,
        itemDescription: input.itemDescription.trim(),
        stockItemId: input.stockItemId ?? null,
        quantity: input.quantity && input.quantity > 0 ? input.quantity : 1,
        categoryId: input.categoryId ?? null,
        requestKind: input.requestKind ?? "new",
        oldAssetId: input.oldAssetId ?? null,
      },
    });
    await auditReq(requestId, "update", `เพิ่มรายการ #${line} (${input.itemDescription.trim()})`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateRequestItem(itemId: number, input: ProcItemInput): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการที่จ่ายแล้วแก้ไม่ได้" };
    if (!input.itemDescription?.trim()) return { success: false, error: "ต้องระบุอุปกรณ์" };

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: {
        itemDescription: input.itemDescription.trim(),
        stockItemId: input.stockItemId ?? null,
        quantity: input.quantity && input.quantity > 0 ? input.quantity : 1,
        categoryId: input.categoryId ?? null,
        requestKind: input.requestKind ?? "new",
        oldAssetId: input.oldAssetId ?? null,
      },
    });
    await auditReq(item.requestId, "update", `แก้รายการ #${item.lineNo} → ${input.itemDescription.trim()}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function cancelRequestItem(itemId: number, reason?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการที่จ่ายแล้วตัดออกไม่ได้" };

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: { status: "cancelled", resolutionNote: reason?.trim() || null },
    });
    await auditReq(item.requestId, "update", `ตัดรายการ #${item.lineNo} (${item.itemDescription}) ออก${reason?.trim() ? `: ${reason.trim().slice(0, 120)}` : ""}`, op.email);
    await applyRollup(item.requestId);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้งรายการเป็น "รอของเข้า" แล้วไปจ่ายรายการอื่นต่อ */
export async function markItemAwaitingStock(itemId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:write");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการที่จ่ายแล้วเปลี่ยนไม่ได้" };
    await prisma.procurementRequestItem.update({ where: { id: itemId }, data: { status: "awaiting_stock" } });
    await auditReq(item.requestId, "update", `รายการ #${item.lineNo} → รอของเข้า`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
