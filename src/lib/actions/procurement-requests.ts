"use server";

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
import { parseDateInput, todayISOInThailand } from "@/lib/utils";
import { itemStatusAfterIssue, nextLineNo, procItemActionBlockReason, rollupRequestStatus, validateItems, type ItemStatus, type IssueMode } from "@/lib/procurement";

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
    select: { status: true, issuedQty: true },
  });
  const next = rollupRequestStatus(items as { status: ItemStatus; issuedQty: number }[]);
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
    const op = await requireCap("procurement:create");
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

// ── ตั้งสถานะระหว่างทาง (IT) — รอพิจารณา / ตรวจของชำรุด ─────────────────────────
/**
 * ตั้งสถานะระหว่างทาง + บันทึกเวลา/ผู้ทำ/หมายเหตุ
 * เหลือแค่ 2 ค่า (2569-09-23): การอนุมัติ = การจ่ายรายการ, การสั่งซื้ออยู่นอกระบบ (ฝ่ายจัดซื้อ),
 * "รอของเข้า" คำนวณจากรายการ — ห้ามเปิดให้ตั้ง approved/ordered อีก (guard ฝั่ง server ไม่ใช่แค่ซ่อนใน UI)
 */
export async function setProcStatus(id: number, status: "requested" | "verified", note?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:update");
    if (status !== "requested" && status !== "verified") return { success: false, error: "สถานะนี้ตั้งเองไม่ได้" };
    const req = await prisma.procurementRequest.findUnique({
      where: { id },
      select: { status: true, verifiedAt: true },
    });
    if (!req) return { success: false, error: "ไม่พบคำขอ" };
    if (["issued", "rejected", "cancelled"].includes(req.status)) return { success: false, error: "คำขอนี้ปิดแล้ว" };
    // procurementStamp เขียนเวลาเฉพาะครั้งแรกที่เข้าสถานะนั้น (ย้อนกลับไม่รีเซ็ตของเดิม) — มีเทสต์คุม
    await prisma.procurementRequest.update({
      where: { id },
      data: {
        status,
        ...procurementStamp(status, req, new Date(), op.email),
        ...(status === "verified" && note != null ? { verifyNote: note.trim() || null } : {}),
      },
    });
    const th = { requested: "รอพิจารณา", verified: "ตรวจของชำรุด" } as const;
    await auditReq(id, "update", `อัปเดตสถานะ → ${th[status]}${note?.trim() ? `: ${note.trim().slice(0, 120)}` : ""}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── ตีกลับ ────────────────────────────────────────────────────────────────────
export async function rejectRequest(id: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:update");
    if (!reason?.trim()) return { success: false, error: "กรุณาระบุเหตุผลที่ไม่อนุมัติ" };
    // เดิมไม่เช็คสถานะปัจจุบันเลย ต่างจาก setProcStatus/addRequestItem ในไฟล์เดียวกันที่มี guard —
    // ตีกลับใบที่จ่ายของไปแล้ว (issued) หรือตีกลับซ้ำได้โดยไม่มี error ใดๆ
    const existing = await prisma.procurementRequest.findUnique({ where: { id }, select: { status: true } });
    if (!existing) return { success: false, error: "ไม่พบคำขอ" };
    if (["issued", "rejected", "cancelled"].includes(existing.status)) return { success: false, error: "คำขอนี้ปิดแล้ว" };
    // รายการที่ยังค้างต้องปิดเป็น "ไม่อนุมัติ" ด้วย — เดิมปล่อยค้าง pending/awaiting_stock ไว้
    // ทำให้ไปโผล่ในยอดที่ต้องสั่ง/ของค้างจ่ายทั้งที่ใบปิดไปแล้ว · รายการที่จ่ายไปแล้วคงเดิม (ของออกไปจริง)
    // สถานะใบมาจาก rollup: จ่ายไปบางรายการแล้ว = "จ่ายแล้ว" ไม่ใช่ "ไม่อนุมัติ"
    await prisma.$transaction([
      prisma.procurementRequestItem.updateMany({
        where: { requestId: id, status: { in: ["pending", "awaiting_stock"] } },
        data: { status: "rejected", resolutionNote: reason.trim() },
      }),
      prisma.procurementRequest.update({
        where: { id },
        data: { status: "rejected", resolutionNote: reason.trim(), closedAt: new Date() },
      }),
    ]);
    await applyRollup(id);
    await auditReq(id, "update", `ไม่อนุมัติคำขอ: ${reason.trim().slice(0, 120)}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── เปิดเคสใหม่ (ย้อนจากตีกลับ/ยกเลิก → รอดำเนินการ) กันกดพลาด ────────────────────
export async function reopenProcRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:update");
    const req = await prisma.procurementRequest.findUnique({ where: { id }, select: { status: true } });
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    if (req.status !== "rejected" && req.status !== "cancelled") return { success: false, error: "เปิดใหม่ได้เฉพาะคำร้องที่ตีกลับหรือยกเลิก" };
    // เปิดใหม่ = พิจารณาใหม่ รายการที่ถูกปิดพร้อมใบ (สถานะเดียวกับใบ + มีเหตุผล) กลับไปรอตัดสิน
    // รายการที่จ่ายแล้วคงเดิม
    await prisma.$transaction([
      prisma.procurementRequestItem.updateMany({
        where: { requestId: id, status: req.status === "rejected" ? "rejected" : "cancelled" },
        data: { status: "pending", resolutionNote: null },
      }),
      prisma.procurementRequest.update({
        where: { id },
        data: { status: "requested", closedAt: null, resolutionNote: null },
      }),
    ]);
    await auditReq(id, "update", `เปิดเคสใหม่ (จาก ${req.status === "rejected" ? "ไม่อนุมัติ" : "ยกเลิก"})`, op.email);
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
    const op = await requireCap("procurement:create");
    const item = await prisma.procurementRequestItem.findUnique({
      where: { id: itemId },
      include: { request: { select: { id: true, requestNo: true, status: true, poNumber: true, deletedAt: true } } },
    });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    const blocked = procItemActionBlockReason(item, item.request);
    if (blocked) return { success: false, error: blocked };
    // createdStockItemId ถูกตั้งเมื่อรับเข้าคลังไปแล้ว — เดิมไม่เช็ค กดซ้ำ (ดับเบิลคลิก/สองแท็บ) รับเข้าซ้ำได้
    if (item.createdStockItemId != null) return { success: false, error: "รายการนี้รับเข้าคลังไปแล้ว — จ่ายจากรายการคลังเดิมได้เลย" };
    // รับเข้าเฉพาะที่ยังเหลือ — เดิมรับเต็ม item.quantity แม้จ่ายไปบางส่วนแล้ว ทำให้คลังเกินจริง
    const remaining = Math.max(0, item.quantity - item.issuedQty);
    if (remaining === 0) return { success: false, error: "รายการนี้จ่ายครบแล้ว" };

    // จองรายการแบบ atomic ก่อนแตะคลัง: ตั้ง createdStockItemId ด้วย updateMany ที่มีเงื่อนไข "ยังเป็น null"
    // สองคำขอที่มาพร้อมกันจะชนะได้แค่คำขอเดียว (row lock ของ Postgres เช็คเงื่อนไขกับค่าล่าสุด)
    // ทางสร้างรายการคลังใหม่ต้องรู้ id ก่อนจอง จึงสร้างรายการเปล่า (ยอด 0) ก่อน แล้วค่อยรับเข้าด้วย receiveStock
    // (ได้แถวรับเข้าที่ผูกคำขอ + เลข PO ด้วย — เดิมเป็นแถว "ยอดยกมาเริ่มต้น" ที่ไม่ผูกอะไรเลย)
    const existingStockId = input.stockItemId ?? item.stockItemId ?? null;
    let stockItemId: number;
    let createdNew = false;
    if (existingStockId) {
      stockItemId = existingStockId;
    } else {
      const r = await createStockItem({
        name: input.newItemName?.trim() || item.itemDescription,
        categoryId: input.categoryId ?? item.categoryId ?? null,
        initialQty: 0,
        canConvertToAsset: true,
      });
      if (!r.ok || !r.id) return { success: false, error: r.error ?? "สร้างรายการคลังไม่สำเร็จ" };
      stockItemId = r.id;
      createdNew = true;
    }
    // ทิ้งรายการคลังเปล่าที่เพิ่งสร้าง (ยังไม่มีธุรกรรม/การอ้างอิงใด ๆ) เมื่อจองไม่สำเร็จหรือรับเข้าพัง
    const dropNew = async () => {
      if (!createdNew) return;
      const del = await prisma.stockItem.deleteMany({ where: { id: stockItemId, onHand: 0, transactions: { none: {} } } }).catch(() => ({ count: 0 }));
      if (del.count > 0) {
        await logAudit({ entity: "stock_item", entityId: stockItemId, action: "delete", byEmail: op.email, summary: `ลบรายการคลังเปล่าที่สร้างไว้ (รับเข้าตามคำขอ ${item.request.requestNo} ไม่สำเร็จ)` });
      }
    };

    const claim = await prisma.procurementRequestItem.updateMany({
      where: { id: itemId, createdStockItemId: null, status: { in: ["pending", "awaiting_stock"] } },
      data: { createdStockItemId: stockItemId },
    });
    if (claim.count === 0) {
      await dropNew();
      return { success: false, error: "รายการนี้รับเข้าคลังไปแล้ว — รีเฟรชหน้าเพื่อดูยอดล่าสุด" };
    }

    const r = await receiveStock({ stockItemId, quantity: remaining, documentNo: input.documentNo ?? item.request.poNumber, note: input.note ?? null, procurementRequestItemId: itemId });
    if (!r.ok) {
      // ปลดการจองคืนให้กดใหม่ได้
      await prisma.procurementRequestItem.updateMany({ where: { id: itemId, createdStockItemId: stockItemId }, data: { createdStockItemId: null } });
      await dropNew();
      return { success: false, error: r.error ?? "รับเข้าคลังไม่สำเร็จ" };
    }

    // ผูก stockItemId ด้วยถ้ารายการยังไม่ผูกกับคลัง — หน้าต่างจ่ายของ (issue-item-dialog) ดูแค่ stockItemId ว่าเป็น
    // "ของในคลัง" ถ้าไม่ผูก หลังรับเข้าแล้วจะยังเห็นตัวเลือก "รับเข้าคลัง" ซึ่งตอนนี้ถูกกันไม่ให้รับซ้ำแล้ว = จ่ายต่อไม่ได้
    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: { status: "pending", ...(item.stockItemId == null ? { stockItemId } : {}) },
    });
    await auditReq(item.request.id, "update", `รับเข้าคลังรายการ #${item.lineNo} ${remaining} หน่วย (stock #${stockItemId})`, op.email);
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
  /** consumable/customer: S/N รายชิ้นที่จ่าย — ไม่บังคับ (src/lib/stock-serials.ts) */
  serialNos?: string[] | null;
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
    const op = await requireCap("procurement:create");
    const item = await prisma.procurementRequestItem.findUnique({
      where: { id: itemId },
      include: { request: { select: { id: true, requestNo: true, poNumber: true, departmentId: true, status: true, deletedAt: true } } },
    });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    // เดิมบล็อกแค่ cancelled — รายการที่ไม่อนุมัติ และใบที่ปิด/ยกเลิก/ลบไปแล้ว ยังจ่ายของออกจากคลังได้
    const blocked = procItemActionBlockReason(item, item.request);
    if (blocked) return { success: false, error: blocked };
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
    // internal: pieces คือชิ้นส่วนของ "ชุดเดียว" (เช่น คีย์บอร์ด+เมาส์) — issueStockToInternal หักคลัง 1 หน่วยเสมอ
    // เดิมนับเป็น pieces.length ชิ้น ใบขอ 2 ชุดจึงปิดว่าจ่ายครบทั้งที่ของออกไปชุดเดียว
    const perCallCap = input.mode === "direct_asset" || input.mode === "internal" ? 1 : asked;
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
            dateAdded: todayISOInThailand(),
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

      // ตรวจช่องที่บังคับให้ครบ "ก่อน" รับเข้าคลัง — เดิมรับเข้าก่อนแล้วค่อยเจอว่าขาดผู้เบิก/ชื่อบริษัท
      // ผู้ใช้กรอกเพิ่มแล้วกดใหม่ ของถูกรับเข้าซ้ำอีกรอบ (ยอดคลังเกินจริง)
      if (input.mode === "internal" && !input.employeeId) return { success: false, error: "ต้องระบุผู้เบิก" };
      if (input.mode === "customer" && !input.recipientOrg?.trim()) return { success: false, error: "ต้องระบุชื่อบริษัท/ลูกค้าที่รับ" };

      // รับเข้า + จ่ายเป็น action ของคลังคนละตัว (คนละธุรกรรม — รวมเป็นธุรกรรมเดียวต้องรื้อ signature ของ
      // action คลังทั้งชุดให้รับ tx) ถ้ารับเข้าสำเร็จแต่จ่ายพัง ของที่รับเข้าคงอยู่ในคลังจริง (ของมาถึงจริง)
      // จึงบอกผู้ใช้ชัด ๆ ว่าไม่ต้องกรอกจำนวนรับเข้าซ้ำตอนกดใหม่
      let receivedNote = "";
      if (input.receiveQty && input.receiveQty > 0) {
        const rr = await receiveStock({ stockItemId, quantity: input.receiveQty, note: `รับเข้าก่อนจ่ายตามคำขอ ${req.requestNo}`, procurementRequestItemId: itemId });
        if (!rr.ok) return { success: false, error: rr.error ?? "รับเข้าไม่สำเร็จ" };
        receivedNote = ` — รับเข้าคลัง ${input.receiveQty} หน่วยไปแล้ว ตอนกดใหม่ไม่ต้องกรอกจำนวนรับเข้าซ้ำ`;
      }
      const failed = (msg: string) => ({ success: false, error: `${msg}${receivedNote}` });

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
        if (!r.ok || !r.createdAssetId) return failed(r.error ?? "เบิกจ่ายไม่สำเร็จ");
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
          serialNos: input.serialNos ?? null,
        });
        if (!r.ok) return failed(r.error ?? "ส่งมอบไม่สำเร็จ");
      } else {
        const r = await issueStock({
          stockItemId, quantity: qty,
          employeeId: input.employeeId ?? null,
          departmentId: input.departmentId ?? req.departmentId ?? null,
          documentNo: req.poNumber,
          note: input.note ?? `เบิกตามคำขอ ${req.requestNo} รายการ #${item.lineNo}`,
          procurementRequestItemId: itemId,
          serialNos: input.serialNos ?? null,
        });
        if (!r.ok) return failed(r.error ?? "เบิกไม่สำเร็จ");
      }
    }

    const issuedQty = item.issuedQty + qty;
    const complete = issuedQty >= item.quantity;
    // ยังจ่ายไม่ครบ: ดูของที่เหลือในคลังหลังตัดครั้งนี้ — ยังมี = รอจ่ายต่อ · หมด = รอของเข้า (itemStatusAfterIssue)
    const onHandLeft = !complete && usedStockItemId != null
      ? (await prisma.stockItem.findUnique({ where: { id: usedStockItemId }, select: { onHand: true } }))?.onHand ?? 0
      : null;
    // เดิม read-then-write ธรรมดา — item.issuedQty ที่อ่านไว้บรรทัด 342 กับตอนเขียนนี้ไม่มี lock คั่นกลาง
    // สองคนเปิดใบเดียวกันพร้อมกัน (หรือกดปุ่มซ้ำเร็วๆ) จะอ่าน issuedQty เท่ากัน ตัดสต็อกจริงทั้งคู่
    // (จุดนั้น atomic แล้ว) แต่ค่า issuedQty ที่เขียนกลับจะเป็น lost update (ค่าใครเขียนทีหลังชนะ
    // เฉยๆ ไม่ใช่ผลรวม) ทำให้ "ค้างจ่าย" ในแดชบอร์ดไม่ตรงกับที่ตัดสต็อกจริง — updateMany พร้อม
    // WHERE issuedQty เดิม เป็น optimistic lock อย่างง่าย เช็ค-แล้ว-เขียนในคำสั่งเดียว
    const updated = await prisma.procurementRequestItem.updateMany({
      where: { id: itemId, issuedQty: item.issuedQty },
      data: {
        issuedQty,
        // จ่ายไม่ครบ = ยังค้างอยู่ — rollupRequestStatus นับทั้ง pending และ awaiting_stock ว่ายังไม่จบ ใบจึงไม่ถูกปิดก่อนเวลา
        status: itemStatusAfterIssue(issuedQty, item.quantity, onHandLeft),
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
export async function cancelRequest(id: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:update");
    if (!reason?.trim()) return { success: false, error: "กรุณาระบุเหตุผลที่ยกเลิก" };
    // เดิมไม่เช็คสถานะปัจจุบันเลย — ยกเลิกใบที่ issued แล้วได้ ทำให้ ProcurementRequest.status="cancelled"
    // ทั้งที่ ProcurementRequestItem.status ของรายการข้างในยังเป็น "issued" (ของออกไปแล้วจริง) ขัดกันเอง
    const existing = await prisma.procurementRequest.findUnique({ where: { id }, select: { status: true } });
    if (!existing) return { success: false, error: "ไม่พบคำขอ" };
    if (["issued", "rejected", "cancelled"].includes(existing.status)) return { success: false, error: "คำขอนี้ปิดแล้ว" };
    await prisma.$transaction([
      prisma.procurementRequestItem.updateMany({
        where: { requestId: id, status: { in: ["pending", "awaiting_stock"] } },
        data: { status: "cancelled", resolutionNote: reason.trim() },
      }),
      prisma.procurementRequest.update({
        where: { id },
        data: { status: "cancelled", resolutionNote: reason.trim(), closedAt: new Date() },
      }),
    ]);
    // จ่ายไปบางรายการแล้ว → ใบต้องเป็น "จ่ายแล้ว" ไม่ใช่ "ยกเลิก" (ของออกไปจริง)
    await applyRollup(id);
    await auditReq(id, "update", `ยกเลิกคำร้อง: ${reason.trim().slice(0, 120)}`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:delete");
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

// ── แก้หัวคำขอ (ผู้ขอ/แผนก/วันที่ต้องการ/ความเร่งด่วน/เหตุผล) ──────────────────────
/**
 * เดิมไม่มีทางแก้เลยหลังสร้าง — ผู้ขอพิมพ์ชื่อ/แผนกผิดแก้ไม่ได้ ต้องยกเลิกแล้วสร้างใหม่ (เลขที่ใบเปลี่ยน
 * ลิงก์ติดตามที่ส่งให้ผู้ขอไปแล้วก็ตาย) · ใบที่ปิดแล้วแก้ไม่ได้ (เป็นหลักฐาน) · บันทึก audit เป็นรายฟิลด์
 */
export async function updateRequestHeader(id: number, input: {
  reporterName: string; requesterEmployeeId: number | null; departmentId: number | null;
  neededByDate: string | null; priority: RequestPriority; reason: string | null; reporterPhone: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:update");
    const name = input.reporterName?.trim();
    if (!name) return { success: false, error: "กรุณาระบุชื่อผู้ขอ" };
    if (!["low", "medium", "high"].includes(input.priority)) return { success: false, error: "ความเร่งด่วนไม่ถูกต้อง" };
    const cur = await prisma.procurementRequest.findUnique({
      where: { id },
      select: { status: true, deletedAt: true, reporterName: true, departmentId: true, neededByDate: true, priority: true, reason: true, reporterPhone: true, department: { select: { name: true } } },
    });
    if (!cur || cur.deletedAt) return { success: false, error: "ไม่พบคำขอ" };
    if (["issued", "rejected", "cancelled"].includes(cur.status)) return { success: false, error: "คำขอนี้ปิดแล้ว แก้ไขไม่ได้" };
    const neededByDate = input.neededByDate ? parseDateInput(input.neededByDate) : null;
    if (input.neededByDate && !neededByDate) return { success: false, error: "วันที่ต้องการไม่ถูกต้อง" };
    const dept = input.departmentId != null
      ? await prisma.department.findFirst({ where: { id: input.departmentId, deletedAt: null }, select: { name: true } })
      : null;
    if (input.departmentId != null && !dept) return { success: false, error: "ไม่พบแผนกที่เลือก" };

    const reason = input.reason?.trim() || null;
    const phone = input.reporterPhone?.trim() || null;
    const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "—");
    const changes: string[] = [];
    if (cur.reporterName !== name) changes.push(`ผู้ขอ: ${cur.reporterName}→${name}`);
    if (cur.departmentId !== input.departmentId) changes.push(`แผนก: ${cur.department?.name ?? "—"}→${dept?.name ?? "—"}`);
    if (ymd(cur.neededByDate) !== ymd(neededByDate)) changes.push(`วันที่ต้องการ: ${ymd(cur.neededByDate)}→${ymd(neededByDate)}`);
    if (cur.priority !== input.priority) changes.push(`ความเร่งด่วน: ${cur.priority}→${input.priority}`);
    if ((cur.reason ?? null) !== reason) changes.push("แก้เหตุผล");
    if ((cur.reporterPhone ?? null) !== phone) changes.push("แก้เบอร์ติดต่อ");
    if (changes.length === 0) return { success: true };

    await prisma.procurementRequest.update({
      where: { id },
      data: {
        reporterName: name, requesterEmployeeId: input.requesterEmployeeId, departmentId: input.departmentId,
        neededByDate, priority: input.priority, reason, reporterPhone: phone,
      },
    });
    await auditReq(id, "update", `แก้ข้อมูลคำขอ — ${changes.join(" · ")}`.slice(0, 480), op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── รายการในคำขอ (Phase 8a) ──────────────────────────────────────────────────

export async function addRequestItem(requestId: number, input: ProcItemInput): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:create");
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
    const op = await requireCap("procurement:update");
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
    const op = await requireCap("procurement:update");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status === "issued") return { success: false, error: "รายการที่จ่ายแล้วตัดออกไม่ได้" };
    if (item.status === "cancelled" || item.status === "rejected") return { success: false, error: "รายการนี้ปิดแล้ว" };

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

/**
 * ไม่อนุมัติรายการเดียว — ต่างจาก "ตัดออก" ตรงที่เป็นการตัดสินของ IT ว่าไม่ให้ (ผู้ขอเห็นเหตุผลในหน้าติดตาม)
 * ทุกรายการไม่อนุมัติ → ใบปิดเป็น "ไม่อนุมัติ" · จ่ายบางรายการ → ใบปิดเป็น "จ่ายแล้ว" (rollupRequestStatus)
 */
export async function rejectRequestItem(itemId: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("procurement:update");
    if (!reason?.trim()) return { success: false, error: "กรุณาระบุเหตุผลที่ไม่อนุมัติ" };
    const item = await prisma.procurementRequestItem.findUnique({
      where: { id: itemId },
      include: { request: { select: { status: true } } },
    });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (["issued", "rejected", "cancelled"].includes(item.request.status)) return { success: false, error: "คำขอนี้ปิดแล้ว" };
    if (item.status !== "pending" && item.status !== "awaiting_stock") return { success: false, error: "รายการนี้ปิดแล้ว" };
    if (item.issuedQty > 0) return { success: false, error: "รายการนี้จ่ายไปบางส่วนแล้ว — ใช้ \"ตัดส่วนที่เหลือออก\" แทน" };

    await prisma.procurementRequestItem.update({
      where: { id: itemId },
      data: { status: "rejected", resolutionNote: reason.trim() },
    });
    await auditReq(item.requestId, "update", `ไม่อนุมัติรายการ #${item.lineNo} (${item.itemDescription}): ${reason.trim().slice(0, 120)}`, op.email);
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
    const op = await requireCap("procurement:update");
    const item = await prisma.procurementRequestItem.findUnique({ where: { id: itemId } });
    if (!item) return { success: false, error: "ไม่พบรายการ" };
    if (item.status !== "pending") return { success: false, error: "ตั้งรอของเข้าได้เฉพาะรายการที่รอตัดสิน" };
    await prisma.procurementRequestItem.update({ where: { id: itemId }, data: { status: "awaiting_stock" } });
    await auditReq(item.requestId, "update", `รายการ #${item.lineNo} → รอของเข้า`, op.email);
    revalidate();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
