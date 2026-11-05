"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { logAudit } from "./audit";
import { DESIGN_LEAVE_NAME, LEAVE_PARTS, LEAVE_REASONS, leaveLabel, parseLeaveDate, validateLeaveInput, type LeaveInput } from "@/lib/service-leave";

/**
 * วันลาของผู้ให้บริการต่อช่องรับงาน (ADR ไม่มี — ตัดสินกับผู้ใช้ 2569-11-05)
 *
 * ใช้เมื่อผู้รับผิดชอบของช่องไม่อยู่และไม่มีใครรับงานแทนได้ (IT มีคนแก้ปัญหาทั่วไปได้คนเดียว) —
 * นาฬิกา SLA ของคำร้องในช่องนั้นหยุดเดินในวันลา **เส้นตายเลื่อน ใบไม่ถูกตัดออกจาก KPI**
 * ผู้ใช้เลือกให้ผู้ดูแลกรอกเองได้ไม่ต้องรออนุมัติ จึงต้องโปร่งใสแทน: ทุกการเพิ่ม/แก้/ลบลง audit log
 * และห้ามแตะเดือนที่ล็อกรายงาน KPI แล้ว
 */

type ActionResult = { success: boolean; error?: string };

/** เดือน (ปี ค.ศ., 1–12) ที่ช่วงวันที่นี้คาบเกี่ยว */
function monthsOf(start: Date, end: Date): { y: number; m: number }[] {
  const out: { y: number; m: number }[] = [];
  let y = start.getUTCFullYear(), m = start.getUTCMonth() + 1;
  const ey = end.getUTCFullYear(), em = end.getUTCMonth() + 1;
  while (y < ey || (y === ey && m <= em)) {
    out.push({ y, m });
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** เดือนที่ส่งรายงาน KPI แล้ว (ล็อกอยู่) ห้ามเปลี่ยนวันลา — รายการ drill-down คิดสด จะไม่ตรงกับใบที่ส่งไปแล้ว */
async function lockedMonthError(start: Date, end: Date): Promise<string | null> {
  const months = monthsOf(start, end);
  const lock = await prisma.kpiPeriodLock.findFirst({
    where: { unlockedAt: null, OR: months.map((x) => ({ periodYear: x.y, periodMonth: x.m })) },
    select: { periodYear: true, periodMonth: true },
  });
  if (!lock) return null;
  return `เดือน ${lock.periodMonth}/${lock.periodYear + 543} ส่งรายงาน KPI และล็อกไว้แล้ว เปลี่ยนวันลาของเดือนนี้ไม่ได้ (ให้ผู้ดูแล KPI ปลดล็อกก่อน)`;
}

/** ช่วงวันลาซ้อนกับรายการเดิมของช่องเดียวกันไหม — ลาครึ่งเช้ากับครึ่งบ่ายของวันเดียวกันไม่นับว่าซ้อน */
async function overlapError(target: string, streamId: number | null, start: Date, end: Date, part: string, exceptId?: number): Promise<string | null> {
  const rows = await prisma.serviceLeave.findMany({
    where: { target, streamId, startDate: { lte: end }, endDate: { gte: start }, ...(exceptId ? { id: { not: exceptId } } : {}) },
  });
  for (const r of rows) {
    const halves = part !== "full" && r.part !== "full" && r.part !== part
      && r.startDate.getTime() === r.endDate.getTime() && start.getTime() === end.getTime();
    if (!halves) return `ช่วงนี้ซ้อนกับวันลาที่มีอยู่แล้ว (${leaveLabel(r)}) — แก้รายการเดิมแทน`;
  }
  return null;
}

function revalidateAll() {
  revalidatePath("/settings/service-desk");
  // เส้นตาย SLA ของกระดานคำร้องขึ้นกับวันลา — กระดานครอบ unstable_cache จึงต้องล้างแท็กด้วย
  updateTag(PAGE_CACHE_TAGS.serviceRequests);
  revalidatePath("/kpi");
  revalidatePath("/repairs/requests");
  revalidatePath("/service");
  revalidatePath("/report-issue");
  // วันลาของกราฟิกเลื่อนวันส่ง (G1) — หน้า /design อ่านเส้นตายจาก design/view.ts
  revalidatePath("/design");
}

async function checkAll(input: LeaveInput, exceptId?: number): Promise<{ error: string } | { data: ReturnType<typeof normalize> }> {
  const err = validateLeaveInput(input);
  if (err) return { error: err };
  const data = normalize(input);
  if (data.target === "stream") {
    const stream = await prisma.requestStream.findFirst({ where: { id: data.streamId ?? 0, deletedAt: null }, select: { id: true } });
    if (!stream) return { error: "ไม่พบช่องรับงานนี้" };
  }
  const locked = await lockedMonthError(data.startDate, data.endDate);
  if (locked) return { error: locked };
  const overlap = await overlapError(data.target, data.streamId, data.startDate, data.endDate, data.part, exceptId);
  if (overlap) return { error: overlap };
  return { data };
}

function normalize(input: LeaveInput) {
  const startDate = parseLeaveDate(input.startDate)!;
  const endDate = parseLeaveDate(input.endDate)!;
  const single = startDate.getTime() === endDate.getTime();
  const target = input.target === "design" ? "design" : "stream";
  return {
    target,
    streamId: target === "design" ? null : input.streamId,
    startDate,
    endDate,
    // ครึ่งวันมีความหมายเฉพาะรายการวันเดียว — ช่วงหลายวันเป็นเต็มวันเสมอ (ตรงกับ expandServiceLeaves)
    part: single && (LEAVE_PARTS as readonly string[]).includes(input.part) ? input.part : "full",
    reason: (LEAVE_REASONS as readonly string[]).includes(input.reason) ? input.reason : "other",
    note: input.note?.trim() ? input.note.trim().slice(0, 200) : null,
    announce: !!input.announce,
  };
}

export async function addServiceLeave(input: LeaveInput): Promise<ActionResult> {
  const op = await requireAdmin();
  try {
    const r = await checkAll(input);
    if ("error" in r) return { success: false, error: r.error };
    const row = await prisma.serviceLeave.create({ data: { ...r.data, createdByEmail: op.email }, include: { stream: { select: { name: true } } } });
    await logAudit({
      entity: "service_leave",
      entityRef: String(row.id),
      action: "create",
      summary: `เพิ่มวันลา ${row.stream?.name ?? DESIGN_LEAVE_NAME} ${leaveLabel(row)}${row.note ? ` — ${row.note}` : ""}`,
      byEmail: op.email,
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

export async function updateServiceLeave(id: number, input: LeaveInput): Promise<ActionResult> {
  const op = await requireAdmin();
  try {
    const before = await prisma.serviceLeave.findUnique({ where: { id } });
    if (!before) return { success: false, error: "ไม่พบวันลานี้ อาจถูกลบไปแล้ว" };
    // ทั้งช่วงเดิมและช่วงใหม่ต้องไม่อยู่ในเดือนที่ล็อก (ย้ายวันลาออกจากเดือนที่ล็อกก็เปลี่ยนตัวเลขเดือนนั้นเหมือนกัน)
    const lockedBefore = await lockedMonthError(before.startDate, before.endDate);
    if (lockedBefore) return { success: false, error: lockedBefore };
    const r = await checkAll(input, id);
    if ("error" in r) return { success: false, error: r.error };
    const row = await prisma.serviceLeave.update({ where: { id }, data: r.data, include: { stream: { select: { name: true } } } });
    await logAudit({
      entity: "service_leave",
      entityRef: String(id),
      action: "update",
      summary: `แก้วันลา ${row.stream?.name ?? DESIGN_LEAVE_NAME} จาก ${leaveLabel(before)} เป็น ${leaveLabel(row)}`,
      byEmail: op.email,
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

export async function removeServiceLeave(id: number): Promise<ActionResult> {
  const op = await requireAdmin();
  try {
    const before = await prisma.serviceLeave.findUnique({ where: { id }, include: { stream: { select: { name: true } } } });
    if (!before) return { success: false, error: "ไม่พบวันลานี้ อาจถูกลบไปแล้ว" };
    const locked = await lockedMonthError(before.startDate, before.endDate);
    if (locked) return { success: false, error: locked };
    await prisma.serviceLeave.delete({ where: { id } });
    await logAudit({
      entity: "service_leave",
      entityRef: String(id),
      action: "delete",
      summary: `ลบวันลา ${before.stream?.name ?? DESIGN_LEAVE_NAME} ${leaveLabel(before)}`,
      byEmail: op.email,
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ลบไม่สำเร็จ" };
  }
}
