"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { openRepair } from "./repairs";
import { purgeMedia } from "@/lib/storage-cleanup";
import type { RequestPriority } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

type RequestStatusValue = "new" | "reviewing" | "on_hold" | "converted" | "closed";

export async function updateRequestStatus(id: number, status: RequestStatusValue): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    // บันทึกเวลาปิดงานเพื่อ KPI (เวลาแก้เฉลี่ย/ปิดต่อเดือน) · reopen → เคลียร์
    const closedAt =
      status === "closed" || status === "converted" ? new Date()
      : status === "reviewing" || status === "new" ? null
      : undefined; // on_hold → คงค่าเดิม
    await prisma.repairRequest.update({
      where: { id },
      data: { status, ...(closedAt !== undefined ? { closedAt } : {}) },
    });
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
  type?: "repair" | "claim";
  symptom?: string | null;
  expectedReturn?: string | null;
}): Promise<ActionResult & { ticketNo?: string }> {
  try {
    await requireCap("repair:write");
    const req = await prisma.repairRequest.findUnique({ where: { id: input.requestId } });
    if (!req) return { success: false, error: "ไม่พบคำร้อง" };
    if (req.convertedTicketId) return { success: false, error: "คำร้องนี้แปลงเป็นใบซ่อมแล้ว" };
    const symptom = input.symptom?.trim() || [req.problemTypes.join(", "), req.description].filter(Boolean).join(" — ").slice(0, 500);
    const r = await openRepair({ assetId: input.assetId, type: input.type ?? "repair", symptom, expectedReturn: input.expectedReturn ?? null });
    if (!r.ok || !r.ticketNo) return { success: false, error: r.error ?? "เปิดใบซ่อมไม่สำเร็จ" };
    const ticket = await prisma.repairTicket.findFirst({ where: { ticketNo: r.ticketNo }, select: { id: true } });
    await prisma.repairRequest.update({ where: { id: input.requestId }, data: { convertedTicketId: ticket?.id ?? undefined, status: "converted", closedAt: new Date() } });
    revalidatePath("/repairs/requests");
    revalidatePath("/repairs");
    return { success: true, ticketNo: r.ticketNo };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function assignRequest(id: number, email: string | null): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    await prisma.repairRequest.update({ where: { id }, data: { assignedToEmail: email?.trim() || null, status: undefined } });
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function setRequestResolution(id: number, note: string | null): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    await prisma.repairRequest.update({ where: { id }, data: { resolutionNote: note?.trim() || null } });
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function setRequestPriority(id: number, priority: RequestPriority): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    await prisma.repairRequest.update({ where: { id }, data: { priority } });
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function deleteRequest(id: number): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    // เก็บ path ไฟล์แนบก่อนลบ แล้วลบไฟล์ใน Storage ด้วย (กันไฟล์กำพร้า)
    const req = await prisma.repairRequest.findUnique({ where: { id }, select: { attachments: true } });
    await prisma.repairRequest.delete({ where: { id } });
    await purgeMedia(req?.attachments ?? []);
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}
