"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth } from "./_session";
import { logAudit } from "./audit";
import type { RepairCommentItem } from "@/components/repairs/repair-comments";
import { openRepair, deleteRepairTicket } from "./repairs";
import { issueStock } from "./stock";
import { pickBulkTargets } from "./repair-requests.pure";
import type { RequestPriority, RequestStatus } from "@prisma/client";
import { STATUS_META } from "@/app/(main)/repairs/requests/shared";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";

type ActionResult = { success: boolean; error?: string };

type RequestStatusValue = RequestStatus;

/** ป้ายไทยสำหรับ audit log — ดึงจาก STATUS_META ที่เดียว ห้ามพิมพ์ซ้ำ */
const statusTh = (s: string | null | undefined) => (s ? STATUS_META[s]?.label ?? s : "-");
const PRIORITY_TH: Record<string, string> = { low: "ต่ำ", medium: "ปานกลาง", high: "สูง" };

/**
 * บันทึกร่องรอยการแก้ไขคำร้อง
 *
 * ก่อนหน้านี้ไฟล์นี้ไม่มี logAudit สักบรรทัด ทั้งที่ไฟล์ repairs.ts ข้าง ๆ มีครบ
 * ผลคือใครก็เปลี่ยนสถานะ/มอบหมาย/ลบเรื่องร้องเรียนได้โดยไม่เหลือหลักฐาน
 * ซึ่งโรงพยาบาลตอบผู้ตรวจไม่ได้ว่า "ใครปิดเรื่องนี้ และปิดเมื่อไหร่"
 *
 * ใช้ entityRef เก็บเลขคำร้อง (RQ-…) เพราะ entityId เป็นเลข id ภายในที่คนอ่านไม่รู้เรื่อง
 */
async function auditRequest(id: number, action: "update" | "delete", summary: string, byEmail?: string | null) {
  const req = await prisma.repairRequest.findUnique({ where: { id }, select: { requestNo: true } });
  await logAudit({ entity: "repair_request", entityId: id, entityRef: req?.requestNo ?? null, action, summary, byEmail });
}

/** ดึงความคิดเห็นของคำร้องหนึ่งใบ — ใช้โหลด panel รายละเอียดแบบ lazy ตอนคลิกเลือกแถวในมุมมอง "รายการ" */
export async function getRequestDetail(id: number): Promise<{ success: true; comments: RepairCommentItem[] } | { success: false; error: string }> {
  try {
    await requireAuth();
    const request = await prisma.repairRequest.findUnique({
      where: { id, deletedAt: null },
      select: { comments: { orderBy: { createdAt: "asc" } } },
    });
    if (!request) return { success: false, error: "ไม่พบคำร้อง" };
    const comments = request.comments.map((c) => ({
      id: c.id, body: c.body, authorEmail: c.authorEmail, createdAt: c.createdAt.toISOString(), internal: c.internal,
    }));
    return { success: true, comments };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateRequestStatus(id: number, status: RequestStatusValue): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const before = await prisma.repairRequest.findUnique({ where: { id }, select: { status: true, respondedAt: true, streamId: true } });
    // "รออะไหล่" มีความหมายเฉพาะงานที่ต้องสั่งของ (ใบซ่อม IT) — คำร้อง HIS/CRM ไม่มีทางเข้าสถานะนี้ได้
    // (เฟส 2 ของแผน — ตอนนี้ทุกใบยังเป็น it_support หมด เช็คนี้เตรียมไว้ก่อนเปิด stream อื่นใช้งานจริง)
    if (status === "waiting_parts" && before?.streamId !== IT_SUPPORT_STREAM_ID) {
      return { success: false, error: "สถานะ \"รออะไหล่\" ใช้ได้เฉพาะคำร้องของฝ่าย IT support เท่านั้น" };
    }
    // บันทึกเวลาปิดงานเพื่อ KPI (เวลาแก้เฉลี่ย/ปิดต่อเดือน) · reopen (ไปสถานะใดก็ตามที่ไม่ใช่ closed) → เคลียร์เสมอ
    // ⚠️ converted ไม่ปิดงานแล้ว — "ส่งซ่อมอยู่" คือกำลังทำ ไม่ใช่จบ คำร้องจะปิดตอนใบซ่อมคืนของ
    // เดิม waiting_parts ไม่เคลียร์ closedAt (คิดว่า "คงค่าเดิม") แต่ทำให้เปิดเคสที่ปิดแล้วกลับไป
    // "รออะไหล่" ยังค้าง closedAt เดิมไว้ — รายงาน KPI (เวลาเฉลี่ยปิดงาน) นับเคสที่เปิดใหม่อยู่เป็นเคสปิดแล้ว
    const closedAt = status === "closed" ? new Date() : null;
    // ตอบรับครั้งแรก = สถานะเปลี่ยนออกจาก "new" — ใช้เทียบ SLA ตอบรับ (ตั้งครั้งเดียว ไม่ทับค่าเดิม)
    const respondedAt = status !== "new" && before?.respondedAt == null ? new Date() : undefined;
    await prisma.repairRequest.update({
      where: { id },
      data: { status, ...(closedAt !== undefined ? { closedAt } : {}), ...(respondedAt !== undefined ? { respondedAt } : {}) },
    });
    await auditRequest(id, "update", `เปลี่ยนสถานะ ${statusTh(before?.status)} → ${statusTh(status)}`, op.email);
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function markRequestReviewing(id: number): Promise<ActionResult> {
  return updateRequestStatus(id, "reviewing");
}

export async function closeRequest(id: number): Promise<ActionResult> {
  return updateRequestStatus(id, "closed");
}

/** เปิดเคสใหม่ (reopen) จากที่ปิดแล้ว → กลับมากำลังตรวจสอบ */
export async function reopenRequest(id: number): Promise<ActionResult> {
  return updateRequestStatus(id, "reviewing");
}

/** แปลงคำร้อง → ใบซ่อมจริง: เปิด RepairTicket บนอุปกรณ์ที่เลือก (asset→ส่งซ่อม) + ผูก + สถานะ converted */
export async function convertRequestToTicket(input: {
  requestId: number;
  assetId: number;
  // เดิมพิมพ์แค่ "repair" | "claim" ทั้งที่ RepairType จริงมี "internal" (ซ่อมภายใน) ด้วย —
  // ผู้ใช้แจ้ง 2569-09-03 ว่าเลือก "ซ่อมเอง" จากหน้าคำร้องแล้วออกมาเป็น "ซ่อมภายนอก" เสมอ เพราะฟอร์ม
  // ไม่มีตัวเลือก internal ให้เลือกเลย (บังคับตกไปที่ "repair" ซึ่งหมายถึงส่งซ่อมภายนอกในระบบทั้งหมด)
  // openRepair() ที่เรียกต่อรองรับ "internal" อยู่แล้ว จุดที่ขาดคือ 2 ชั้นบนนี้เท่านั้น
  type?: "repair" | "claim" | "internal";
  symptom?: string | null;
  expectedReturn?: string | null;
  vendorName?: string | null;
  estimatedCost?: number | null;
  /** ผู้ซ่อมจริง — สำคัญตอน type="internal" (ทีม IT ซ่อมเอง) เพื่อรู้ว่าใครทำ (เดิมฟอร์มนี้ไม่มีช่อง
   *  นี้เลย ทั้งที่ openRepair() รองรับอยู่แล้ว — เพิ่มพร้อมกันตอนแก้บั๊ก internal ด้านบน) */
  technicianName?: string | null;
  /** ลายเซ็นผู้ส่งซ่อม (data URL PNG) — ออปชัน จับตอนแปลงเพราะตอนนั้น IT ถือเครื่องจริงอยู่ตรงหน้าแล้ว
   *  (ตอนแจ้งออนไลน์ไม่มีเครื่อง/ไม่มี IT อยู่ด้วย เซ็นตอนนั้นไม่ได้) ชื่อ/แผนกผู้ส่งดึงจากคำร้องเองอัตโนมัติ ไม่ต้องกรอกซ้ำ */
  signatureDataUrl?: string | null;
}): Promise<ActionResult & { ticketNo?: string }> {
  try {
    const op = await requireCap("repair:write");
    const req = await prisma.repairRequest.findUnique({ where: { id: input.requestId } });
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    if (req.convertedTicketId) return { success: false, error: "คำร้องนี้แปลงเป็นใบซ่อมแล้ว" };
    // "ใบซ่อม" (RepairTicket) มีความหมายเฉพาะอุปกรณ์ IT — คำร้อง HIS/CRM ไม่มีอุปกรณ์ให้ส่งซ่อม
    // (เฟส 2 ของแผน — เช็คนี้เตรียมไว้ก่อนเปิด stream อื่นใช้งานจริง ตอนนี้ทุกใบยังเป็น it_support หมด)
    if (req.streamId !== IT_SUPPORT_STREAM_ID) return { success: false, error: "แปลงเป็นใบซ่อมได้เฉพาะคำร้องของฝ่าย IT support เท่านั้น" };
    const symptom = input.symptom?.trim() || [req.problemTypes.join(", "), req.description].filter(Boolean).join(" — ").slice(0, 500);
    const r = await openRepair({
      assetId: input.assetId, type: input.type ?? "repair",
      symptom, expectedReturn: input.expectedReturn ?? null,
      vendorName: input.vendorName ?? null, estimatedCost: input.estimatedCost ?? null,
      technicianName: input.technicianName ?? null,
      // ผู้แจ้งออนไลน์ไม่ผูกกับ Employee จริง (ไม่ login) — ใช้ชื่อ+แผนกจาก request ตรงๆ ไม่มี handedOverByEmployeeId
      handedOverByName: [req.reporterName, req.reporterSurname].filter(Boolean).join(" ") || null,
      handedOverDepartmentId: req.departmentId,
      signatureDataUrl: input.signatureDataUrl ?? null,
    });
    if (!r.ok || r.id == null) return { success: false, error: r.error ?? "เปิดใบซ่อมไม่สำเร็จ" };
    await prisma.repairRequest.update({
      where: { id: input.requestId },
      // ไม่ตั้ง closedAt — คำร้องยังไม่จบ มันแค่ย้ายไปสถานะ "ส่งซ่อมอยู่" และจะปิดเองตอนใบซ่อมคืนของ
      // (ดู syncRequestFromTicket) เดิมปั๊ม closedAt ตรงนี้ ทำให้ KPI นับว่าปิดตั้งแต่วันส่งซ่อม
      data: { convertedTicketId: r.id, status: "converted", closedAt: null, respondedAt: req.respondedAt ?? new Date() },
    });
    await auditRequest(input.requestId, "update", `แปลงเป็นใบซ่อม ${r.ticketNo}`, op.email);
    revalidatePath("/repairs/requests");
    revalidatePath("/repairs");
    return { success: true, ticketNo: r.ticketNo };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * แปลงคำร้อง → ใบซ่อม พร้อมเบิกอะไหล่ที่เลือกไว้ในคราวเดียว (เรียกตอนกดเบิกอะไหล่จากคำร้องที่ยังไม่แปลง)
 * ถ้าเปิดใบซ่อมสำเร็จแต่เบิกอะไหล่บางรายการพลาด (เช่นของหมด) — ไม่ rollback การเปิดใบซ่อม
 * เพราะใบซ่อมเปิดถูกต้องแล้ว ผู้ใช้ไปเบิกต่อจากหน้าใบซ่อมได้
 */
export async function convertRequestAndIssueParts(input: {
  requestId: number;
  assetId: number;
  type?: "repair" | "claim" | "internal";
  expectedReturn?: string | null;
  vendorName?: string | null;
  estimatedCost?: number | null;
  technicianName?: string | null;
  signatureDataUrl?: string | null;
  parts: { stockItemId: number; quantity: number; note?: string | null; warrantyEnd?: string | null }[];
}): Promise<ActionResult & { ticketNo?: string }> {
  const converted = await convertRequestToTicket({
    requestId: input.requestId, assetId: input.assetId, type: input.type,
    expectedReturn: input.expectedReturn, vendorName: input.vendorName, estimatedCost: input.estimatedCost,
    technicianName: input.technicianName,
    signatureDataUrl: input.signatureDataUrl,
  });
  if (!converted.success || !converted.ticketNo) return converted;
  const ticket = await prisma.repairTicket.findUnique({ where: { ticketNo: converted.ticketNo }, select: { id: true } });
  if (!ticket) return converted;
  for (const p of input.parts) {
    const r = await issueStock({ stockItemId: p.stockItemId, quantity: p.quantity, note: p.note ?? null, repairTicketId: ticket.id, partWarrantyEnd: p.warrantyEnd ?? null });
    if (!r.ok) return { success: true, ticketNo: converted.ticketNo, error: `เปิดใบซ่อมแล้ว แต่เบิกอะไหล่บางรายการไม่สำเร็จ: ${r.error}` };
  }
  return { success: true, ticketNo: converted.ticketNo };
}

export async function assignRequest(id: number, email: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const to = email?.trim() || null;
    await prisma.repairRequest.update({ where: { id }, data: { assignedToEmail: to, status: undefined } });
    await auditRequest(id, "update", to ? `มอบหมายให้ ${to}` : "ยกเลิกการมอบหมาย", op.email);
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function setRequestResolution(id: number, note: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const text = note?.trim() || null;
    await prisma.repairRequest.update({ where: { id }, data: { resolutionNote: text } });
    // เก็บเฉพาะ 120 ตัวแรก — audit log ไว้ดูว่า "แก้อะไรไป" ไม่ใช่เก็บเนื้อหาซ้ำทั้งก้อน
    await auditRequest(id, "update", text ? `บันทึกการแก้ไข: ${text.slice(0, 120)}${text.length > 120 ? "…" : ""}` : "ล้างบันทึกการแก้ไข", op.email);
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function setRequestPriority(id: number, priority: RequestPriority): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const before = await prisma.repairRequest.findUnique({ where: { id }, select: { priority: true } });
    await prisma.repairRequest.update({ where: { id }, data: { priority } });
    await auditRequest(id, "update", `เปลี่ยนความเร่งด่วน ${PRIORITY_TH[before?.priority ?? ""] ?? before?.priority ?? "-"} → ${PRIORITY_TH[priority] ?? priority}`, op.email);
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * ลบคำร้อง — soft-delete ไปถังขยะ ไม่ลบถาวร
 *
 * เดิมเป็น prisma.delete() + purgeMedia() ทันที คือลบทั้งเรื่องและไฟล์แนบแบบกู้ไม่ได้
 * และไม่ทิ้งร่องรอยอะไรเลย ตอนนี้ไฟล์แนบจะยังอยู่จนกว่าจะกดลบถาวรจากถังขยะ
 * (ลบไฟล์ตั้งแต่ตอน soft-delete จะทำให้กู้คืนแล้วได้เรื่องที่รูปหายหมด)
 */
export async function deleteRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:write");
    const req = await prisma.repairRequest.findUnique({ where: { id }, select: { convertedTicketId: true } });
    if (req?.convertedTicketId) {
      const del = await deleteRepairTicket({ id: req.convertedTicketId });
      if (!del.ok) return { success: false, error: del.error ?? "ลบใบซ่อมที่ผูกไม่สำเร็จ" };
    }
    await prisma.repairRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    await auditRequest(id, "delete", req?.convertedTicketId ? "ลบคำร้อง + ใบซ่อมที่ผูก (ย้ายคำร้องไปถังขยะ)" : "ลบคำร้อง (ย้ายไปถังขยะ)", op.email);
    revalidatePath("/repairs/requests");
    revalidatePath("/settings/trash");
    revalidatePath("/repairs");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

// ── สั่งงานหลายรายการพร้อมกัน ────────────────────────────────────────────────
export type BulkResult = { success: boolean; done: number; skipped: number; error?: string };

/** จำกัดจำนวนต่อครั้ง — กันคนกด "เลือกทั้งหมด" แล้วยิงทั้งฐานในทีเดียว */
const BULK_MAX = 200;

export async function bulkUpdateRequestStatus(ids: number[], status: Exclude<RequestStatusValue, "converted">): Promise<BulkResult> {
  try {
    const op = await requireCap("repair:write");
    if (ids.length === 0) return { success: true, done: 0, skipped: 0 };
    if (ids.length > BULK_MAX) return { success: false, done: 0, skipped: 0, error: `เลือกได้ไม่เกิน ${BULK_MAX} รายการต่อครั้ง` };

    const rows = await prisma.repairRequest.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, status: true, requestNo: true, respondedAt: true, streamId: true },
    });
    let targets = new Set(pickBulkTargets(rows, "status"));
    // เหมือนกับ updateRequestStatus เดี่ยว — "รออะไหล่" ใช้ได้เฉพาะคำร้อง IT support
    if (status === "waiting_parts") {
      const nonIt = new Set(rows.filter((r) => r.streamId !== IT_SUPPORT_STREAM_ID).map((r) => r.id));
      targets = new Set([...targets].filter((id) => !nonIt.has(id)));
    }

    // ตรรกะ closedAt ต้องตรงกับ updateRequestStatus เป๊ะ (ใช้คิด KPI เวลาปิดงาน) — เคลียร์เสมอเมื่อไม่ใช่ closed
    const closedAt = status === "closed" ? new Date() : null;

    for (const r of rows) {
      if (!targets.has(r.id)) continue;
      const respondedAt = status !== "new" && r.respondedAt == null ? new Date() : undefined;
      await prisma.repairRequest.update({
        where: { id: r.id },
        data: { status, ...(closedAt !== undefined ? { closedAt } : {}), ...(respondedAt !== undefined ? { respondedAt } : {}) },
      });
      // logAudit ต่อ 1 คำร้อง — updateMany จะข้ามตรงนี้ ทำให้ตอบผู้ตรวจไม่ได้ว่าใครปิดเรื่องไหน
      await logAudit({
        entity: "repair_request", entityId: r.id, entityRef: r.requestNo, action: "update",
        summary: `เปลี่ยนสถานะ ${statusTh(r.status)} → ${statusTh(status)} (แก้หลายรายการ)`,
        byEmail: op.email,
      });
    }

    revalidatePath("/repairs/requests");
    return { success: true, done: targets.size, skipped: ids.length - targets.size };
  } catch (e) {
    return { success: false, done: 0, skipped: 0, error: (e as Error).message };
  }
}

export async function bulkAssignRequests(ids: number[], email: string | null): Promise<BulkResult> {
  try {
    const op = await requireCap("repair:write");
    if (ids.length === 0) return { success: true, done: 0, skipped: 0 };
    if (ids.length > BULK_MAX) return { success: false, done: 0, skipped: 0, error: `เลือกได้ไม่เกิน ${BULK_MAX} รายการต่อครั้ง` };

    const to = email?.trim() || null;
    const rows = await prisma.repairRequest.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, status: true, requestNo: true },
    });
    const targets = new Set(pickBulkTargets(rows, "assign"));

    for (const r of rows) {
      if (!targets.has(r.id)) continue;
      await prisma.repairRequest.update({ where: { id: r.id }, data: { assignedToEmail: to } });
      await logAudit({
        entity: "repair_request", entityId: r.id, entityRef: r.requestNo, action: "update",
        summary: to ? `มอบหมายให้ ${to} (แก้หลายรายการ)` : "ยกเลิกการมอบหมาย (แก้หลายรายการ)",
        byEmail: op.email,
      });
    }

    revalidatePath("/repairs/requests");
    return { success: true, done: targets.size, skipped: ids.length - targets.size };
  } catch (e) {
    return { success: false, done: 0, skipped: 0, error: (e as Error).message };
  }
}
