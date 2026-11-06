"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import type { DesignRequestStatus, Prisma } from "@prisma/client";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { thDateKey } from "@/lib/business-hours";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { DESIGN_STATUS_META } from "@/lib/design/status";
import { isoDateLabelTh } from "@/lib/logs-display.pure";
import { assessGenericStatusChange, assessStartPause, findOverlappingPause, isTerminalDesignStatus, validatePauseWindow } from "./design-requests.pure";

/**
 * โมดูลกราฟิก (เฟส 3 ของแผน "งานสั่งทำ" HIS/CRM/กราฟิก) — CRUD + กลไกหยุดนาฬิกา
 *
 * ทุก export ในไฟล์นี้เป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้ (ไฟล์ "use server") — ทุกฟังก์ชัน
 * ต้องมี requireCap("design:update") ก่อนแตะข้อมูลเสมอ และทุก mutation ต้อง logAudit (กติกาเดียวกับ
 * request-streams.ts / repairs)
 *
 * นาฬิกาหยุด-เดินใช้ตาราง `design_request_pauses` เป็น **interval log** ไม่ใช่ยอดสะสม — ยอดสะสม
 * เป็นแหล่งความจริงที่สอง (ผิดกฎโปรเจกต์) และกู้ประวัติไม่ได้ ดูตารางเคสขอบใน CLAUDE.md /
 * C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md หัวข้อ "กลไกหยุดนาฬิกา" ก่อนแก้ไฟล์นี้
 */

type ActionResult = { ok: boolean; error?: string };

const DESIGN_LIST_INCLUDE = {
  department: { select: { id: true, name: true } },
  pauses: { orderBy: { startedAt: "asc" as const } },
} satisfies Prisma.DesignRequestInclude;

export async function listDesignRequests(opts?: { includeDeleted?: boolean }) {
  await requireCap("design:update");
  return prisma.designRequest.findMany({
    where: opts?.includeDeleted ? {} : { deletedAt: null },
    include: DESIGN_LIST_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
}

export async function getDesignRequest(id: number) {
  await requireCap("design:update");
  return prisma.designRequest.findUnique({ where: { id }, include: DESIGN_LIST_INCLUDE });
}

/** หา pause ที่ยังเปิดอยู่ (endedAt = null) ของคำร้องนี้ — ควรมีได้ไม่เกิน 1 แถวเสมอ */
async function openPauseOf(tx: Prisma.TransactionClient, requestId: number) {
  return tx.designRequestPause.findFirst({ where: { requestId, endedAt: null } });
}

/** เคสขอบ: ห้าม interval คาบเกี่ยวกัน — เช็คใน transaction เดียวกับที่จะเขียนเสมอ (ตรรกะล้วนอยู่ใน .pure.ts) */
async function assertNoOverlap(
  tx: Prisma.TransactionClient,
  requestId: number,
  start: Date,
  end: Date | null,
  excludePauseId?: number
) {
  const others = await tx.designRequestPause.findMany({
    where: { requestId, ...(excludePauseId ? { id: { not: excludePauseId } } : {}) },
  });
  const hit = findOverlappingPause(others, { startedAt: start, endedAt: end }, excludePauseId);
  if (hit != null) throw new Error("ช่วงเวลาที่ระบุคาบเกี่ยวกับช่วงหยุดอื่นของคำร้องนี้");
}

/** งวด G1 (ปี/เดือนตามปฏิทินไทยของ committedDueDate) ถูกล็อกไปแล้วหรือยัง — metric ยังไม่มีก็ถือว่าไม่ล็อก */
async function assertDesignPeriodUnlocked(dueDate: Date | null) {
  if (!dueDate) return;
  const metric = await prisma.kpiMetric.findUnique({ where: { key: "design_ontime" }, select: { id: true } });
  if (!metric) return; // ยังไม่ทำเฟส 3b — ไม่มี metric ให้ล็อก
  const key = thDateKey(dueDate); // "YYYY-MM-DD"
  const periodYear = Number(key.slice(0, 4));
  const periodMonth = Number(key.slice(5, 7));
  const lock = await prisma.kpiPeriodLock.findUnique({
    where: { metricId_periodYear_periodMonth: { metricId: metric.id, periodYear, periodMonth } },
  });
  if (lock && !lock.unlockedAt) {
    throw new Error("งวดของกำหนดส่งนี้ถูกล็อกรายงาน KPI แล้ว — ให้แอดมินปลดล็อกก่อนจึงจะแก้ได้");
  }
}

function revalidateDesign(id?: number) {
  revalidatePath("/design");
  if (id) revalidatePath(`/design/${id}`);
  // /design ครอบด้วย unstable_cache (getCachedDesignRequests ใน design-requests-query.ts) —
  // updateTag คู่กับ revalidatePath เสมอ
  updateTag(PAGE_CACHE_TAGS.design);
  // เตะหน้า /design ที่เปิดค้างอยู่บนเครื่องอื่นให้ดึงข้อมูลใหม่เอง (ดู lib/realtime/topics.ts)
  scheduleRefresh("design-requests");
}

/** ตอบรับงาน — สร้างเส้นตายจริง (committedDueDate) ครั้งแรก เปลี่ยนสถานะจาก new → accepted เท่านั้น */
export async function acceptDesignRequest(
  id: number,
  input: { committedDueDate: string; assignedToEmail?: string | null }
): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    if (req.status !== "new") return { ok: false, error: "รับงานได้เฉพาะคำร้องที่ยังไม่มีใครรับเท่านั้น" };
    const committedDueDate = new Date(input.committedDueDate);
    if (Number.isNaN(committedDueDate.getTime())) return { ok: false, error: "วันที่ยืนยันส่งงานไม่ถูกต้อง" };
    await prisma.designRequest.update({
      where: { id },
      data: {
        status: "accepted",
        acceptedAt: new Date(),
        committedDueDate,
        // ไม่ได้เลือกใครในหน้าต่าง → คงผู้รับเรื่องที่ระบบมอบหมายไว้ตอนรับเข้า (ถ้ามี) ก่อนตกมาที่คนกดรับ
        assignedToEmail: input.assignedToEmail?.trim() || req.assignedToEmail || op.email,
      },
    });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `รับงาน "${req.title}" ยืนยันส่ง ${isoDateLabelTh(input.committedDueDate)}`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** มอบหมายผู้รับผิดชอบ (แก้ทีหลังได้ตลอดอายุงาน ไม่ผูกกับสถานะ) */
export async function assignDesignRequest(id: number, assignedToEmail: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("design:create");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    await prisma.designRequest.update({ where: { id }, data: { assignedToEmail: assignedToEmail?.trim() || null } });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `มอบหมายงาน "${req.title}" ให้ ${assignedToEmail || "-"}`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** เปลี่ยนสถานะทั่วไป — ใช้กับ in_progress / review เท่านั้น waiting_info/delivered ต้องผ่านฟังก์ชันเฉพาะ
 *  เพราะมีผลข้างเคียงกับ interval หยุดนาฬิกาที่ต้องอยู่ transaction เดียวกัน */
export async function updateDesignRequestStatus(id: number, status: DesignRequestStatus): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    const problem = assessGenericStatusChange(req.status, status);
    if (problem) return { ok: false, error: problem };
    const closedAt = status === "cancelled" ? new Date() : null;
    await prisma.designRequest.update({
      where: { id },
      data: { status, ...(closedAt !== null ? { closedAt } : {}) },
    });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `เปลี่ยนสถานะ "${req.title}" เป็น “${DESIGN_STATUS_META[status].label}”`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ยกเลิกงาน พร้อมเหตุผล */
export async function cancelDesignRequest(id: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    if (isTerminalDesignStatus(req.status)) return { ok: false, error: "งานนี้จบแล้ว ยกเลิกไม่ได้" };
    const trimmed = reason.trim();
    if (!trimmed) return { ok: false, error: "ต้องระบุเหตุผลที่ยกเลิก" };
    await prisma.$transaction(async (tx) => {
      const open = await openPauseOf(tx, id);
      if (open) await tx.designRequestPause.update({ where: { id: open.id }, data: { endedAt: new Date() } });
      await tx.designRequest.update({ where: { id }, data: { status: "cancelled", closedAt: new Date() } });
    });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `ยกเลิกงาน "${req.title}" — ${trimmed}`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** หยุดนาฬิกา — ต้องรับงานแล้ว (มี committedDueDate) และยังไม่มีช่วงหยุดค้างอยู่ */
export async function startDesignPause(id: number, input: { reason: string; note: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("design:create");
    const reason = input.reason.trim();
    const note = input.note.trim();
    if (!reason || !note) return { ok: false, error: "ต้องระบุเหตุผลและรายละเอียดที่หยุดงาน" };
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    if (!op.email) return { ok: false, error: "ไม่พบอีเมลผู้ใช้งานปัจจุบัน" };
    const byEmail = op.email;
    await prisma.$transaction(async (tx) => {
      const open = await openPauseOf(tx, id);
      const problem = assessStartPause({ hasCommittedDueDate: !!req.committedDueDate, status: req.status, hasOpenPause: !!open });
      if (problem) throw new Error(problem);
      const now = new Date();
      await tx.designRequestPause.create({ data: { requestId: id, startedAt: now, reason, note, byEmail } });
      await tx.designRequest.update({ where: { id }, data: { status: "waiting_info" } });
    });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `หยุดนาฬิกา "${req.title}" — ${reason}`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ทำงานต่อ — ปิดช่วงหยุดที่เปิดค้างไว้ กลับไปสถานะ in_progress */
export async function resumeDesignRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    if (req.status !== "waiting_info") return { ok: false, error: "งานนี้ไม่ได้อยู่ในสถานะหยุดรอข้อมูล" };
    await prisma.$transaction(async (tx) => {
      const open = await openPauseOf(tx, id);
      if (!open) throw new Error("ไม่พบช่วงหยุดที่เปิดค้างอยู่ (ข้อมูลไม่สอดคล้องกัน — แจ้งผู้ดูแลระบบ)");
      await tx.designRequestPause.update({ where: { id: open.id }, data: { endedAt: new Date() } });
      await tx.designRequest.update({ where: { id }, data: { status: "in_progress" } });
    });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `ทำงานต่อ "${req.title}"`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ส่งงาน — ปิดช่วงหยุดที่ค้างอยู่ (ถ้ามี) ในธุรกรรมเดียวกับการตั้งสถานะ delivered เสมอ
 *  (เคสขอบข้อ 1 ใน CLAUDE.md — สถานะกับ interval ห้ามขัดกัน) */
export async function deliverDesignRequest(id: number, deliverables: string[]): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    if (req.status === "new") return { ok: false, error: "ต้องรับงานก่อนถึงจะส่งงานได้" };
    if (isTerminalDesignStatus(req.status)) return { ok: false, error: "งานนี้จบแล้ว" };
    const deliveredAt = new Date();
    await prisma.$transaction(async (tx) => {
      const open = await openPauseOf(tx, id);
      if (open) await tx.designRequestPause.update({ where: { id: open.id }, data: { endedAt: deliveredAt } });
      await tx.designRequest.update({
        where: { id },
        data: { status: "delivered", deliveredAt, closedAt: deliveredAt, deliverables },
      });
    });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `ส่งงาน "${req.title}"`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** แก้ไขช่วงหยุดย้อนหลัง — ห้ามคาบเกี่ยว interval อื่น, startedAt ต้อง >= createdAt ของคำร้อง,
 *  endedAt (ถ้ามี) ต้อง <= ตอนนี้ — validate ฝั่ง server เสมอ ไม่พึ่ง UI */
export async function editDesignPause(
  pauseId: number,
  input: { startedAt: string; endedAt?: string | null; note: string }
): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const pause = await prisma.designRequestPause.findUnique({ where: { id: pauseId }, include: { request: true } });
    if (!pause) return { ok: false, error: "ไม่พบช่วงหยุดนี้" };
    const note = input.note.trim();
    if (!note) return { ok: false, error: "ต้องระบุรายละเอียดการแก้ไข" };
    const startedAt = new Date(input.startedAt);
    const endedAt: Date | null = input.endedAt ? new Date(input.endedAt) : null;
    const now = new Date();
    const problem = validatePauseWindow({ startedAt, endedAt, requestCreatedAt: pause.request.createdAt, now });
    if (problem) return { ok: false, error: problem };
    await prisma.$transaction(async (tx) => {
      await assertNoOverlap(tx, pause.requestId, startedAt, endedAt, pauseId);
      await tx.designRequestPause.update({ where: { id: pauseId }, data: { startedAt, endedAt, note } });
    });
    await logAudit({ entity: "design_request", entityId: pause.requestId, entityRef: pause.request.requestNo, action: "update", summary: `แก้ไขช่วงหยุดย้อนหลัง #${pauseId}: ${note}`, byEmail: op.email });
    revalidateDesign(pause.requestId);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** แก้ไขวันที่ยืนยันส่งงานย้อนหลัง — ห้ามแก้ถ้างวด G1 (เดือน/ปีของค่าเดิม) ถูกล็อกรายงานแล้ว */
export async function updateCommittedDueDate(id: number, committedDueDate: string): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    if (req.status === "new") return { ok: false, error: "ยังไม่รับงาน ยังไม่มีวันส่งที่ยืนยันไว้ให้แก้" };
    const next = new Date(committedDueDate);
    if (Number.isNaN(next.getTime())) return { ok: false, error: "วันที่ไม่ถูกต้อง" };
    await assertDesignPeriodUnlocked(req.committedDueDate);
    await assertDesignPeriodUnlocked(next);
    await prisma.designRequest.update({ where: { id }, data: { committedDueDate: next } });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `แก้วันส่งงาน "${req.title}" → ${committedDueDate}`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** แก้รายละเอียดงานทั่วไป (ไม่กระทบสถานะ/นาฬิกา) */
export async function updateDesignRequestDetails(
  id: number,
  input: { title?: string; description?: string; workType?: string; sizeSpec?: string | null; quantity?: number | null; channel?: string | null }
): Promise<ActionResult> {
  try {
    const op = await requireCap("design:update");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    const title = input.title?.trim();
    const description = input.description?.trim();
    const workType = input.workType?.trim();
    if (input.title !== undefined && !title) return { ok: false, error: "ต้องระบุชื่องาน" };
    if (input.description !== undefined && !description) return { ok: false, error: "ต้องระบุรายละเอียดงาน" };
    await prisma.designRequest.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(workType !== undefined ? { workType } : {}),
        ...(input.sizeSpec !== undefined ? { sizeSpec: input.sizeSpec?.trim() || null } : {}),
        ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
        ...(input.channel !== undefined ? { channel: input.channel?.trim() || null } : {}),
      },
    });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "update", summary: `แก้ไขรายละเอียดงาน "${req.title}"`, byEmail: op.email });
    revalidateDesign(id);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ลบ (soft) คำร้องที่คีย์ผิด/ทดสอบ — เหมือน `deleteRequest` ของ RepairRequest ไฟล์แนบยังอยู่จนกว่าจะ
 *  ลบถาวรจากถังขยะ (ดู `trash.ts`) เพื่อให้กู้คืนแล้วรูปยังอยู่ */
export async function deleteDesignRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("design:delete");
    const req = await prisma.designRequest.findUnique({ where: { id } });
    if (!req || req.deletedAt) return { ok: false, error: "ไม่พบคำร้องนี้" };
    await prisma.designRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "design_request", entityId: id, entityRef: req.requestNo, action: "delete", summary: `ลบคำร้อง "${req.title}" (ย้ายเข้าถังขยะ)`, byEmail: op.email });
    revalidateDesign(id);
    revalidatePath("/settings/trash");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
