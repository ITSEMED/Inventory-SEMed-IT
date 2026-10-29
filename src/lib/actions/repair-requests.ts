"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth } from "./_session";
import { logAudit } from "./audit";
import type { RepairCommentItem } from "@/components/repairs/repair-comments";
import { openRepair, deleteRepairTicket } from "./repairs";
import { issueStock } from "./stock";
import { pickBulkTargets, requestStatusChangeError } from "./repair-requests.pure";
import type { RequestPriority, RequestStatus } from "@prisma/client";
import { STATUS_META } from "@/app/(main)/repairs/requests/shared";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { DECLINE_PREFIX, isDeclinedRequest } from "@/lib/request-declined";
import { computePriority } from "@/lib/request-priority";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

type ActionResult = { success: boolean; error?: string };

type RequestStatusValue = RequestStatus;

/** เดิมทุกจุด revalidatePath("/repairs/requests") ตายตัว — ตอนนี้คำร้อง HIS/CRM มีบอร์ดแยกที่ /his,
 *  /crm แล้ว ต้อง revalidate ทั้ง 3 เส้นทางเสมอ (ไม่รู้ล่วงหน้าว่าคำร้องที่แก้เป็นของ stream ไหนในทุกจุด
 *  เรียก จึง revalidate รวดเดียวทั้งหมด ถูกกว่าเช็ค stream ก่อนทุกครั้ง — เพจทั้ง 3 เป็น force-dynamic
 *  อยู่แล้วด้วย ต้นทุนจริงคือ router cache ฝั่ง client เท่านั้น) */
function revalidateRequestPaths() {
  revalidatePath("/repairs/requests");
  revalidatePath("/his");
  revalidatePath("/crm");
  revalidatePath("/facility");
  // ทั้ง 3 หน้าครอบด้วย unstable_cache แท็กเดียวกัน (PAGE_CACHE_TAGS.serviceRequests) — updateTag
  // คู่กับ revalidatePath เสมอ (revalidatePath ไม่แตะ Data Cache ของ unstable_cache)
  updateTag(PAGE_CACHE_TAGS.serviceRequests);
  // เตะหน้าที่เปิดค้างอยู่บนเครื่องอื่นให้ดึงข้อมูลใหม่เอง (ดู lib/realtime/topics.ts)
  scheduleRefresh("repair-requests");
}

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
    // ความเห็นรวม internal (บันทึกภายในของทีม) — ต้องมีสิทธิ์ดูงานซ่อม ไม่ใช่แค่ล็อกอิน
    await requireCap("repair:view");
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

/**
 * เปิด/ปิดช่วง "หยุดนาฬิกา SLA" ให้ตรงกับสถานะใหม่ของคำร้อง — จุดเดียวที่เขียนตาราง
 * `RepairRequestPause` (นอกจากสคริปต์ย้ายข้อมูลครั้งเดียว)
 *
 * กติกา: สถานะ "รออะไหล่" = สั่งของแล้วรอของถึง เป็นเวลาที่ทีม IT ทำอะไรไม่ได้ จึงไม่ควรนับเข้า SLA
 * (ก่อน 2569-09-06 ไม่หยุดเลย ช่างเลยต้องเปิด "ใบซ่อม" เพื่อหยุดนาฬิกาแทน ทำให้งานประจำอย่างเปลี่ยน
 * หมึกปริ้นเตอร์กลายเป็นใบซ่อมทุกรอบ ประวัติเครื่องเพี้ยนสะสม)
 *
 * - เข้าสู่ waiting_parts → เปิดช่วงใหม่ (ถ้ายังไม่มีช่วงที่เปิดค้าง)
 * - เข้าสู่ testing **ของคำร้อง IT** → เปิดช่วง reason "testing" (เพิ่ม 2569-10-29 ผู้ใช้เลือกให้หยุดนาฬิกา
 *   เหมือน HIS) — กดแก้ต่อแล้วนาฬิกาเดินต่อ · ปิดงานจากขั้นนี้ = ช่วงหยุดจบที่ closedAt จึงเท่ากับนับว่าแก้เสร็จ
 *   ตั้งแต่ส่งทดสอบ — KPI M2/รายงาน/ป้ายเกินกำหนดหักช่วงหยุดอยู่แล้ว ไม่ต้องแก้สูตร
 *   คำร้อง HIS/CRM ไม่เปิดช่วงหยุด (P1 วัดที่ตอบรับ ใช้ testing เป็นจุดส่งมอบเองอยู่แล้ว) — คงพฤติกรรมเดิม
 * - ออกจากสถานะข้างบนไม่ว่าไปสถานะไหน (รวมปิดงาน/แปลงเป็นใบซ่อม) → ปิดช่วงที่เปิดค้าง
 *
 * idempotent เสมอ — เรียกซ้ำด้วยสถานะเดิมไม่สร้างช่วงซ้อน (กันเวลาหยุดถูกนับสองเท่า)
 */
async function syncRequestPause(
  tx: Pick<typeof prisma, "repairRequestPause">,
  requestId: number,
  nextStatus: string,
  byEmail: string | null,
  itSupport: boolean
): Promise<void> {
  const open = await tx.repairRequestPause.findFirst({
    where: { requestId, endedAt: null },
    orderBy: { startedAt: "desc" },
    select: { id: true, reason: true },
  });
  const reason = nextStatus === "waiting_parts" ? "waiting_parts" : nextStatus === "testing" && itSupport ? "testing" : null;
  if (open && open.reason === reason) return;
  if (open) await tx.repairRequestPause.update({ where: { id: open.id }, data: { endedAt: new Date() } });
  if (reason) await tx.repairRequestPause.create({ data: { requestId, startedAt: new Date(), byEmail, reason } });
}

export async function updateRequestStatus(id: number, status: RequestStatusValue): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const before = await prisma.repairRequest.findUnique({ where: { id }, select: { status: true, respondedAt: true, streamId: true, resolutionNote: true, deletedAt: true } });
    const guard = requestStatusChangeError(before, status);
    if (guard) return { success: false, error: guard };
    // สถานะเดิมอยู่แล้ว → ไม่ทำอะไร (กดปิดซ้ำเคยประทับ closedAt ใหม่ + ล้างธงผู้แจ้งยืนยัน ทำให้ KPI M2 ขยับ)
    if (before?.status === status) return { success: true };
    // "รออะไหล่" มีความหมายเฉพาะงานที่ต้องสั่งของ (ใบซ่อม IT) — คำร้อง HIS/CRM ไม่มีทางเข้าสถานะนี้ได้
    if (status === "waiting_parts" && before?.streamId !== IT_SUPPORT_STREAM_ID) {
      return { success: false, error: "สถานะ \"รออะไหล่\" ใช้ได้เฉพาะคำร้องของฝ่าย IT support เท่านั้น" };
    }
    // "รอทดสอบ" ใช้ได้ทุกช่องรับงานตั้งแต่ 2569-10-29 (ผู้ใช้ขอให้ IT มีด้วย) — IT หยุดนาฬิกาผ่าน syncRequestPause
    // บันทึกเวลาปิดงานเพื่อ KPI (เวลาแก้เฉลี่ย/ปิดต่อเดือน) · reopen (ไปสถานะใดก็ตามที่ไม่ใช่ closed) → เคลียร์เสมอ
    // ⚠️ converted ไม่ปิดงานแล้ว — "ส่งซ่อมอยู่" คือกำลังทำ ไม่ใช่จบ คำร้องจะปิดตอนใบซ่อมคืนของ
    // เดิม waiting_parts ไม่เคลียร์ closedAt (คิดว่า "คงค่าเดิม") แต่ทำให้เปิดเคสที่ปิดแล้วกลับไป
    // "รออะไหล่" ยังค้าง closedAt เดิมไว้ — รายงาน KPI (เวลาเฉลี่ยปิดงาน) นับเคสที่เปิดใหม่อยู่เป็นเคสปิดแล้ว
    const closedAt = status === "closed" ? new Date() : null;
    // ตอบรับครั้งแรก = สถานะเปลี่ยนออกจาก "new" — ใช้เทียบ SLA ตอบรับ (ตั้งครั้งเดียว ไม่ทับค่าเดิม)
    const respondedAt = status !== "new" && before?.respondedAt == null ? new Date() : undefined;
    // ผู้แจ้งยืนยันแล้ว = ยืนยันกับ "รอบนี้" เท่านั้น — ออกจากสถานะรอทดสอบเมื่อไร (ตีกลับไปแก้/ปิดงาน/
    // เปิดเคสใหม่) ต้องล้างธงเสมอ ไม่งั้นรอบถัดไปจะขึ้นว่ายืนยันแล้วทั้งที่ยังไม่มีใครยืนยัน
    // (กติกาเดียวกับ closedAt ตอน reopen — ดู docs/adr/0011)
    const reporterConfirmedAt = status === "testing" ? undefined : null;
    // เวลาเข้าขั้น "รอทดสอบ/ยืนยัน" (แสดงในหน้าติดตามของผู้แจ้ง) — ตั้งเมื่อเข้าขั้นจากสถานะอื่นเท่านั้น
    const testingAt = status === "testing" && before?.status !== "testing" ? new Date() : undefined;
    // เปิดเคสที่เคย "ไม่รับ" กลับมาทำ → ล้างเหตุผลที่ไม่รับทิ้ง ไม่งั้นปิดรอบถัดไปจะยังถูกมองว่าเป็นใบที่ไม่รับ (ดู lib/request-declined.ts)
    const clearDeclineNote = status !== "closed" && isDeclinedRequest({ status: before?.status ?? "", resolutionNote: before?.resolutionNote });
    await prisma.repairRequest.update({
      where: { id },
      data: {
        status,
        ...(closedAt !== undefined ? { closedAt } : {}),
        ...(respondedAt !== undefined ? { respondedAt } : {}),
        ...(reporterConfirmedAt !== undefined ? { reporterConfirmedAt } : {}),
        ...(testingAt !== undefined ? { testingAt } : {}),
        ...(clearDeclineNote ? { resolutionNote: null } : {}),
      },
    });
    // นาฬิกา SLA หยุด/เดินต่อตามสถานะใหม่ (ดู syncRequestPause)
    await syncRequestPause(prisma, id, status, op.email, before?.streamId === IT_SUPPORT_STREAM_ID);
    await auditRequest(id, "update", `เปลี่ยนสถานะ ${statusTh(before?.status)} → ${statusTh(status)}`, op.email);
    revalidateRequestPaths();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * ไม่รับดำเนินการ (R3) — ทางลัดปิดคำร้องพร้อมเหตุผลบังคับ ใช้กับคำร้องที่ไม่ใช่ปัญหาจริง/ซ้ำ/นอกขอบเขต
 * ปิดผ่าน updateRequestStatus เดิม (closedAt/respondedAt/นาฬิกา SLA ทำงานเหมือนปิดปกติ) แล้วลงเหตุผลเป็น
 * คอมเมนต์ที่ผู้แจ้งเห็นได้ + บันทึกการแก้ไข ไม่มีสถานะใหม่ใน enum (ปิดแล้วเปิดเคสใหม่ได้ตามปกติ)
 * ⚠️ ใบที่ปิดด้วยทางนี้ยังนับเป็น "ปิดแล้ว" ในรายงานเวลาปิดงาน/KPI M2 เหมือนปิดปกติ
 */
export async function declineRequest(id: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const why = reason.trim();
    if (!why) return { success: false, error: "กรุณาระบุเหตุผลที่ไม่รับดำเนินการ" };
    const cur = await prisma.repairRequest.findUnique({ where: { id }, select: { status: true, convertedTicket: { select: { id: true } } } });
    if (!cur) return { success: false, error: "ไม่พบคำร้อง" };
    if (cur.status === "closed") return { success: false, error: "คำร้องนี้ปิดไปแล้ว" };
    if (cur.convertedTicket) return { success: false, error: "คำร้องนี้เปิดใบซ่อมไปแล้ว ไม่สามารถปฏิเสธได้" };
    const r = await updateRequestStatus(id, "closed");
    if (!r.success) return r;
    await prisma.repairComment.create({ data: { repairRequestId: id, body: `${DECLINE_PREFIX} ${why}`, authorEmail: op.email, internal: false } });
    await prisma.repairRequest.update({ where: { id }, data: { resolutionNote: `${DECLINE_PREFIX} ${why}` } });
    await auditRequest(id, "update", `ไม่รับดำเนินการ: ${why.slice(0, 120)}`, op.email);
    revalidateRequestPaths();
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
    const op = await requireCap("repair:create");
    const req = await prisma.repairRequest.findUnique({ where: { id: input.requestId } });
    if (!req || req.deletedAt) return { success: false, error: "ไม่พบคำร้อง" };
    if (req.convertedTicketId) return { success: false, error: "คำร้องนี้แปลงเป็นใบซ่อมแล้ว" };    // "ใบซ่อม" (RepairTicket) มีความหมายเฉพาะอุปกรณ์ IT — คำร้อง HIS/CRM ไม่มีอุปกรณ์ให้ส่งซ่อม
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
    // ปิดช่วงหยุดนาฬิกาที่ค้างอยู่ (ถ้ามี) — ตั้งแต่จุดนี้นาฬิกาหยุดถาวรด้วย handedOffAt อยู่แล้ว
    // ปล่อยช่วงเปิดค้างไว้จะทำให้เวลาที่หยุดถูกนับซ้ำกับช่วงที่งานอยู่ในมือร้าน
    await syncRequestPause(prisma, input.requestId, "converted", op.email, true);
    await auditRequest(input.requestId, "update", `แปลงเป็นใบซ่อม ${r.ticketNo}`, op.email);
    revalidateRequestPaths();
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
    const op = await requireCap("repair:create");
    const to = email?.trim() || null;
    await prisma.repairRequest.update({ where: { id }, data: { assignedToEmail: to, status: undefined } });
    await auditRequest(id, "update", to ? `มอบหมายให้ ${to}` : "ยกเลิกการมอบหมาย", op.email);
    revalidateRequestPaths();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * ประมาณ+ยืนยันวันแก้เสร็จเอง — เฉพาะคำร้อง non-it_support (HIS/CRM) เท่านั้น เพราะบั๊กมีตั้งแต่เล็ก
 * (นาทีเดียวจบ) ถึงใหญ่ (ต้องรอแพตช์เป็นวัน) ไม่มีทางรู้ล่วงหน้าตั้งแต่ตอนแจ้ง — คนละตัวกับ SLA ตอบรับ/
 * แก้เสร็จที่ตั้งไว้ล่วงหน้าต่อ stream (มิเรอร์ DesignRequest.committedDueDate — ดู docs/adr/0012)
 * ผู้แจ้งเห็นค่านี้ในหน้าติดตาม (/track) แก้ย้อนหลังได้เสมอ (ไม่มีกลไกล็อกงวดแบบ KPI เหมือนงานกราฟิก
 * เพราะยังไม่มี KPI ตัวไหนผูกกับค่านี้)
 */
export async function setRequestCommittedDueDate(id: number, date: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const before = await prisma.repairRequest.findUnique({ where: { id }, select: { streamId: true, requestNo: true } });
    if (!before) return { success: false, error: "ไม่พบคำร้องนี้" };
    if (before.streamId === IT_SUPPORT_STREAM_ID) {
      return { success: false, error: "กำหนดส่งคืนแบบประเมินเองใช้ได้เฉพาะคำร้อง HIS/CRM เท่านั้น" };
    }
    await prisma.repairRequest.update({ where: { id }, data: { committedDueDate: date ? new Date(date) : null } });
    await auditRequest(id, "update", date ? `ประเมินกำหนดส่งคืน ${date}` : "ยกเลิกกำหนดส่งคืนที่ประเมินไว้", op.email);
    revalidateRequestPaths();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function setRequestResolution(id: number, note: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const text = note?.trim() || null;
    await prisma.repairRequest.update({ where: { id }, data: { resolutionNote: text } });
    // เก็บเฉพาะ 120 ตัวแรก — audit log ไว้ดูว่า "แก้อะไรไป" ไม่ใช่เก็บเนื้อหาซ้ำทั้งก้อน
    await auditRequest(id, "update", text ? `บันทึกการแก้ไข: ${text.slice(0, 120)}${text.length > 120 ? "…" : ""}` : "ล้างบันทึกการแก้ไข", op.email);
    revalidateRequestPaths();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * ประเมิน "โอกาสลาม" — แกนของ IT ในการประเมินร่วมสองแกน (ดู docs/adr/0018)
 *
 * ผลข้างเคียงที่ตั้งใจ 3 อย่าง ต้องอยู่ในคำสั่งเดียวกันเสมอ:
 *   1. `priority` ถูกคำนวณใหม่จากตาราง 3x3 — ไม่มีใครเขียนค่านี้ตรง ๆ ได้อีกแล้ว
 *   2. `priorityChangedAt` ประทับเฉพาะตอนผลลัพธ์เปลี่ยนจริง (ใช้กฎเลื่อนฐานเส้นตาย) — ถ้าประเมิน
 *      แล้วระดับเท่าเดิม ห้ามประทับ ไม่งั้นจะกลายเป็นการต่อเวลาให้ตัวเองฟรีทุกครั้งที่กดซ้ำ
 *   3. `respondedAt` ประทับถ้ายังว่าง — **การประเมินคือการตอบรับ** (คนที่ประเมินได้คือคนที่ดูใบแล้ว)
 */
export async function setRequestUrgency(id: number, urgency: RequestPriority): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const before = await prisma.repairRequest.findUnique({
      where: { id },
      select: { impact: true, urgency: true, priority: true, respondedAt: true },
    });
    if (!before) return { success: false, error: "ไม่พบคำร้องนี้" };
    const nextPriority = computePriority(before.impact, urgency);
    const now = new Date();
    const priorityChanged = nextPriority !== before.priority;
    await prisma.repairRequest.update({
      where: { id },
      data: {
        urgency,
        urgencyAssessedAt: now,
        urgencyAssessedByEmail: op.email,
        ...(priorityChanged ? { priority: nextPriority, priorityChangedAt: now } : {}),
        ...(before.respondedAt == null ? { respondedAt: now } : {}),
      },
    });
    const detail = `ประเมินโอกาสลาม ${PRIORITY_TH[before.urgency ?? ""] ?? "ยังไม่ประเมิน"} → ${PRIORITY_TH[urgency] ?? urgency}`
      + (priorityChanged ? ` · ความสำคัญ ${PRIORITY_TH[before.priority] ?? before.priority} → ${PRIORITY_TH[nextPriority] ?? nextPriority}` : "");
    await auditRequest(id, "update", detail, op.email);
    revalidateRequestPaths();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * แก้ "ผลกระทบ" ที่ผู้แจ้งกรอกมา — **บังคับกรอกเหตุผลเสมอ** เพราะเป็นการลบคำให้การของอีกคน
 * (ต่างจากการประเมินโอกาสลามซึ่งเป็นแกนของ IT เอง ไม่ได้ขัดแย้งกับใคร จึงไม่ต้องมีเหตุผล — ถ้าบังคับ
 * ทุกครั้งที่กด "ต่ำ" จะได้ข้อมูลขยะที่ดูเหมือนมีหลักฐาน ซึ่งแย่กว่าไม่มีเลย · ดู docs/adr/0018)
 *
 * กันฝั่ง server จริง ไม่พึ่ง UI — ข้อความเหตุผลลง audit log ซึ่งเป็นที่เดียวที่เก็บประวัตินี้
 */
export async function setRequestImpact(id: number, impact: RequestPriority, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const text = reason.trim();
    if (!text) return { success: false, error: "ต้องระบุเหตุผลที่แก้ผลกระทบที่ผู้แจ้งกรอกมา" };
    const before = await prisma.repairRequest.findUnique({
      where: { id },
      select: { impact: true, urgency: true, priority: true },
    });
    if (!before) return { success: false, error: "ไม่พบคำร้องนี้" };
    if (before.impact === impact) return { success: false, error: "ผลกระทบเดิมอยู่แล้ว ไม่มีอะไรเปลี่ยน" };
    const nextPriority = computePriority(impact, before.urgency);
    const now = new Date();
    const priorityChanged = nextPriority !== before.priority;
    await prisma.repairRequest.update({
      where: { id },
      data: {
        impact,
        ...(priorityChanged ? { priority: nextPriority, priorityChangedAt: now } : {}),
      },
    });
    const detail = `แก้ผลกระทบ ${PRIORITY_TH[before.impact] ?? before.impact} → ${PRIORITY_TH[impact] ?? impact}`
      + (priorityChanged ? ` · ความสำคัญ ${PRIORITY_TH[before.priority] ?? before.priority} → ${PRIORITY_TH[nextPriority] ?? nextPriority}` : "")
      + ` · เหตุผล: ${text.slice(0, 200)}`;
    await auditRequest(id, "update", detail, op.email);
    revalidateRequestPaths();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * ย้ายคำร้องไปอีกประเภท (โอนข้ามระบบ IT ↔ HIS ↔ CRM)
 *
 * ทำไมต้องมี: ผู้แจ้งเป็นคนเลือกประเภทเองตั้งแต่หน้าฟอร์มสาธารณะ แต่พนักงานหลายเคสแยกไม่ออกจริง ๆ
 * ว่าปัญหาเป็นของใคร — "เข้า HIS ไม่ได้" อาจเป็นเน็ตหลุด (งาน IT) หรือ database ค้าง (งานโปรแกรมเมอร์)
 * ก็ได้ ถ้าไม่มีทางโอน ทีมที่รับผิดชอบต้องบอกให้ผู้แจ้งไปเปิดใบใหม่เอง = เสียเวลาและเสียประวัติทั้งเส้น
 *
 * ผลข้างเคียงที่ต้องจัดการพร้อมกัน (ไม่งั้นข้อมูลขัดกันเอง):
 *  1. **เลขที่ใบไม่เปลี่ยน** — เลขเดิมถูกแจกให้ผู้แจ้งไปแล้ว (อยู่ในลิงก์ติดตาม/อีเมล) เปลี่ยนแล้วตามไม่ได้
 *     ยอมให้ prefix ไม่ตรง stream ปัจจุบัน แลกกับการที่ผู้แจ้งยังตามเรื่องเดิมได้ (audit log บอกที่มา)
 *  2. **สถานะที่ใช้ได้เฉพาะฝั่ง** ต้องถูกรีเซ็ต — ย้ายจาก IT ที่ค้าง "รออะไหล่" ไป HIS ไม่ได้ (HIS ไม่มี
 *     ขั้นนั้น) และย้ายจาก HIS ที่ค้าง "รอทดสอบ" ไป IT ก็ไม่ได้เช่นกัน → ตกกลับเป็น "กำลังตรวจสอบ"
 *  3. **ห้ามย้ายคำร้องที่แปลงเป็นใบซ่อมไปแล้ว** — ใบซ่อมผูกกับงาน IT โดยตรง ย้ายไป HIS/CRM แล้วใบซ่อม
 *     จะกลายเป็นลูกกำพร้าที่ไม่มีบอร์ดไหนแสดง
 *  4. **ผู้รับผิดชอบเดิมต้องถูกล้าง** — คนของทีมเดิมไม่ได้ดูแลระบบใหม่ ปล่อยไว้จะกลายเป็นงานที่ดู
 *     เหมือนมีเจ้าของแล้วแต่เจ้าตัวไม่เคยเห็น (เข้าบอร์ดคนละหน้ากันแล้ว)
 */
export async function transferRequestStream(id: number, targetStreamCode: string): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const [req, target] = await Promise.all([
      prisma.repairRequest.findUnique({
        where: { id, deletedAt: null },
        select: { status: true, convertedTicketId: true, streamId: true, stream: { select: { code: true, name: true } } },
      }),
      prisma.requestStream.findFirst({ where: { code: targetStreamCode, deletedAt: null, active: true }, select: { id: true, code: true, name: true, defaultAssigneeEmail: true } }),
    ]);
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    if (!target) return { success: false, error: "ไม่พบประเภทคำร้องปลายทาง (หรือถูกปิดใช้งานอยู่)" };
    if (req.streamId === target.id) return { success: false, error: "คำร้องอยู่ในประเภทนี้อยู่แล้ว" };
    // ทะเบียนเหตุขัดข้องเป็นต้นทางของ KPI M3 ของฝ่าย IT — ใบที่ยกระดับแล้วย้ายไป HIS/CRM จะทำให้ M3 ผูกกับงานคนละประเภท
    // (escalateRequestToIncident กันขาเข้าไว้แล้ว ตรงนี้กันขาออก)
    if (target.id !== IT_SUPPORT_STREAM_ID) {
      const incident = await prisma.systemIncident.findFirst({ where: { repairRequestId: id, deletedAt: null }, select: { id: true } });
      if (incident) return { success: false, error: "คำร้องนี้ยกระดับเป็นเหตุขัดข้องระบบแล้ว ย้ายประเภทไม่ได้ — ลบเหตุขัดข้องที่ผูกอยู่ก่อน (หน้า เหตุขัดข้องระบบ)" };
    }
    if (req.convertedTicketId) {
      return { success: false, error: "คำร้องที่เปิดใบซ่อมไปแล้วย้ายประเภทไม่ได้ — ต้องยกเลิกใบซ่อมก่อน" };
    }

    // สถานะที่มีความหมายเฉพาะฝั่งเดิมต้องตกกลับเป็น "กำลังตรวจสอบ" (ดูเหตุผลข้อ 2 ด้านบน)
    const sideSpecific = ["waiting_parts", "testing"];
    const status = sideSpecific.includes(req.status) ? "reviewing" as const : undefined;

    // ผู้รับผิดชอบ: ถ้า stream ปลายทางมีเจ้าของตายตัวก็ตั้งให้เลย ไม่งั้นล้างทิ้ง (ข้อ 4)
    const assignedToEmail = target.defaultAssigneeEmail?.trim()
      ? (await prisma.appUser.findFirst({ where: { email: target.defaultAssigneeEmail.trim(), isActive: true }, select: { email: true } }))?.email ?? null
      : null;

    await prisma.repairRequest.update({
      where: { id },
      data: { streamId: target.id, assignedToEmail, ...(status ? { status } : {}) },
    });
    // ช่วงหยุดนาฬิกาที่เปิดค้างจากสถานะฝั่งเดิม (รออะไหล่/รอทดสอบของ IT) ต้องปิด ไม่งั้นนาฬิกาหยุดค้างตลอดไป
    if (status) await syncRequestPause(prisma, id, status, op.email, target.id === IT_SUPPORT_STREAM_ID);
    await auditRequest(
      id, "update",
      `ย้ายประเภทคำร้อง ${req.stream.name} → ${target.name}` + (status ? ` (รีเซ็ตสถานะเป็น ${statusTh(status)})` : ""),
      op.email
    );
    revalidateRequestPaths();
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
    const op = await requireCap("repair:delete");
    const req = await prisma.repairRequest.findUnique({ where: { id }, select: { convertedTicketId: true } });
    if (req?.convertedTicketId) {
      const del = await deleteRepairTicket({ id: req.convertedTicketId });
      if (!del.ok) return { success: false, error: del.error ?? "ลบใบซ่อมที่ผูกไม่สำเร็จ" };
    }
    await prisma.repairRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    await auditRequest(id, "delete", req?.convertedTicketId ? "ลบคำร้อง + ใบซ่อมที่ผูก (ย้ายคำร้องไปถังขยะ)" : "ลบคำร้อง (ย้ายไปถังขยะ)", op.email);
    revalidateRequestPaths();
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
    const op = await requireCap("repair:update");
    if (ids.length === 0) return { success: true, done: 0, skipped: 0 };
    if (ids.length > BULK_MAX) return { success: false, done: 0, skipped: 0, error: `เลือกได้ไม่เกิน ${BULK_MAX} รายการต่อครั้ง` };
    // type กันไว้แล้ว แต่ action เรียกตรงได้ — "ส่งซ่อมอยู่" ต้องผ่านการเปิดใบซ่อมเท่านั้น
    if ((status as string) === "converted") return { success: false, done: 0, skipped: 0, error: "ตั้งสถานะ \"ส่งซ่อมอยู่\" ได้จากการเปิดใบซ่อมเท่านั้น" };

    const rows = await prisma.repairRequest.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, status: true, requestNo: true, respondedAt: true, streamId: true, resolutionNote: true },
    });
    // ข้ามแถวที่อยู่สถานะปลายทางอยู่แล้ว — ปิดซ้ำห้ามประทับ closedAt ใหม่ (ดู pickBulkTargets)
    let targets = new Set(pickBulkTargets(rows, "status", status));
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
      // ล้างธง "ผู้แจ้งยืนยันแล้ว" เหมือน updateRequestStatus เดี่ยว (ดูเหตุผลที่นั่น)
      const reporterConfirmedAt = status === "testing" ? undefined : null;
      await prisma.repairRequest.update({
        where: { id: r.id },
        data: {
          status,
          ...(closedAt !== undefined ? { closedAt } : {}),
          ...(respondedAt !== undefined ? { respondedAt } : {}),
          ...(reporterConfirmedAt !== undefined ? { reporterConfirmedAt } : {}),
          // เวลาเข้าขั้น "รอทดสอบ/ยืนยัน" — กติกาเดียวกับ updateRequestStatus เดี่ยว
          ...(status === "testing" && r.status !== "testing" ? { testingAt: new Date() } : {}),
          ...(status !== "closed" && isDeclinedRequest(r) ? { resolutionNote: null } : {}),
        },
      });
      await syncRequestPause(prisma, r.id, status, op.email, r.streamId === IT_SUPPORT_STREAM_ID);
      // logAudit ต่อ 1 คำร้อง — updateMany จะข้ามตรงนี้ ทำให้ตอบผู้ตรวจไม่ได้ว่าใครปิดเรื่องไหน
      await logAudit({
        entity: "repair_request", entityId: r.id, entityRef: r.requestNo, action: "update",
        summary: `เปลี่ยนสถานะ ${statusTh(r.status)} → ${statusTh(status)} (แก้หลายรายการ)`,
        byEmail: op.email,
      });
    }

    revalidateRequestPaths();
    return { success: true, done: targets.size, skipped: ids.length - targets.size };
  } catch (e) {
    return { success: false, done: 0, skipped: 0, error: (e as Error).message };
  }
}

export async function bulkAssignRequests(ids: number[], email: string | null): Promise<BulkResult> {
  try {
    const op = await requireCap("repair:update");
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

    revalidateRequestPaths();
    return { success: true, done: targets.size, skipped: ids.length - targets.size };
  } catch (e) {
    return { success: false, done: 0, skipped: 0, error: (e as Error).message };
  }
}
