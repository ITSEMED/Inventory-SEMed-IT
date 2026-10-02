"use server";

import { revalidatePath } from "next/cache";
import type { IncidentCategory, IncidentResponsibility } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";

type ActionResult = { success: boolean; error?: string; id?: number };

/**
 * ทะเบียนเหตุขัดข้องระบบส่วนกลาง — ต้นทางของ KPI M3 และประวัติ downtime ขององค์กร
 *
 * ⚠️ ระบบนี้อยู่บน Vercel → **ตอนเน็ตองค์กรดับจะเปิดระบบนี้ไม่ได้เลย**
 * เหตุประเภทที่สำคัญที่สุดจึงเป็นประเภทที่บันทึกสดไม่ได้ → **กรอกย้อนหลังเป็นเรื่องปกติ**
 * ทุกช่องเวลาแก้เองได้เสมอ ห้ามล็อกให้เป็น "เวลาที่กดปุ่ม"
 */

function parseWhen(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
}

export async function saveIncident(input: {
  id?: number;
  category: IncidentCategory;
  title: string;
  /** ISO string จาก <input type="datetime-local"> */
  detectedAt: string;
  actionStartedAt?: string | null;
  /** เวลาที่ผู้ใช้กลับมาทำงานได้ (รวมทางเลี่ยงชั่วคราว เช่นวางเน็ตสำรอง) — ดู docs/adr/0019 */
  mitigatedAt?: string | null;
  restoredAt?: string | null;
  /** ความผิดอยู่ที่ใคร — รู้หลังสืบเสร็จ ไม่ใช่ตอนเกิดเหตุ (แยกจาก category โดยเจตนา) */
  responsibility?: IncidentResponsibility;
  vendorId?: number | null;
  repairRequestId?: number | null;
  repairTicketId?: number | null;
  cause?: string | null;
  note?: string | null;
}): Promise<ActionResult> {
  const op = await requireCap("kpi:update");
  const detectedAt = parseWhen(input.detectedAt);
  if (!detectedAt) return { success: false, error: "ต้องระบุเวลาที่รู้เหตุ" };
  const title = input.title?.trim();
  if (!title) return { success: false, error: "ต้องระบุเรื่อง" };

  const actionStartedAt = parseWhen(input.actionStartedAt);
  const mitigatedAt = parseWhen(input.mitigatedAt);
  const restoredAt = parseWhen(input.restoredAt);
  // ตรวจลำดับเวลาให้สมเหตุผล — คีย์ผิดลำดับทำให้ KPI M3 ติดลบหรือเป็นค่าประหลาดโดยไม่มีใครสังเกต
  if (actionStartedAt && actionStartedAt < detectedAt) {
    return { success: false, error: "เวลาที่เริ่มดำเนินการต้องไม่ก่อนเวลาที่รู้เหตุ" };
  }
  if (restoredAt && restoredAt < detectedAt) {
    return { success: false, error: "เวลาที่กู้คืนได้ต้องไม่ก่อนเวลาที่รู้เหตุ" };
  }
  if (mitigatedAt && mitigatedAt < detectedAt) {
    return { success: false, error: "เวลาที่ผู้ใช้กลับมาทำงานได้ต้องไม่ก่อนเวลาที่รู้เหตุ" };
  }
  // กู้สถานการณ์ด้วยทางเลี่ยง ต้องไม่หลังเวลาที่ระบบจริงกลับมาปกติ — ถ้าสลับกันแปลว่าคีย์ผิดช่อง
  // แล้ว "เวลารอผู้ให้บริการ" (กู้ได้ → ปกติจริง) จะติดลบโดยไม่มีใครเห็น
  if (mitigatedAt && restoredAt && mitigatedAt > restoredAt) {
    return { success: false, error: "เวลาที่ผู้ใช้กลับมาทำงานได้ต้องไม่หลังเวลาที่ระบบกลับมาปกติจริง" };
  }

  const data = {
    category: input.category,
    title,
    detectedAt,
    actionStartedAt,
    mitigatedAt,
    restoredAt,
    responsibility: input.responsibility ?? "undetermined",
    vendorId: input.vendorId ?? null,
    repairRequestId: input.repairRequestId ?? null,
    repairTicketId: input.repairTicketId ?? null,
    cause: input.cause?.trim() || null,
    note: input.note?.trim() || null,
  };

  try {
    const row = input.id
      ? await prisma.systemIncident.update({ where: { id: input.id }, data })
      : await prisma.systemIncident.create({ data: { ...data, createdByEmail: op.email } });
    await logAudit({
      entity: "system_incident",
      entityId: row.id,
      action: input.id ? "update" : "create",
      summary: `${input.id ? "แก้ไข" : "บันทึก"}เหตุขัดข้อง (${data.category}): ${title}`,
      byEmail: op.email,
    });
    revalidatePath("/incidents");
    revalidatePath("/kpi");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

/** ลบแบบ soft — ทะเบียนนี้เป็นหลักฐานประกอบ KPI ที่ส่ง QMR ไปแล้ว ลบถาวรไม่ได้ */
export async function deleteIncident(id: number, reason: string): Promise<ActionResult> {
  const op = await requireCap("kpi:admin");
  if (!reason?.trim()) return { success: false, error: "ต้องกรอกเหตุผลที่ลบ" };
  try {
    await prisma.systemIncident.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({
      entity: "system_incident",
      entityId: id,
      action: "delete",
      summary: `ลบเหตุขัดข้อง · เหตุผล: ${reason.trim()}`,
      byEmail: op.email,
    });
    revalidatePath("/incidents");
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ลบไม่สำเร็จ" };
  }
}

/**
 * ยกระดับคำร้องแจ้งปัญหาเป็น "เหตุขัดข้องระบบ"
 * ดึงเวลาที่แจ้งมาเป็นเวลาเริ่มเหตุให้ (แก้ได้ทีหลัง) — คนแจ้งมักรู้เหตุก่อน IT อยู่แล้ว
 */
export async function escalateRequestToIncident(input: {
  requestId: number;
  category: IncidentCategory;
}): Promise<ActionResult> {
  const op = await requireCap("kpi:update");
  try {
    const req = await prisma.repairRequest.findUnique({
      where: { id: input.requestId },
      select: { id: true, requestNo: true, description: true, createdAt: true, respondedAt: true, streamId: true },
    });
    if (!req) return { success: false, error: "ไม่พบคำร้องนี้" };
    // ทะเบียนเหตุขัดข้องนี้เป็นต้นทางของ KPI M3 ของฝ่าย IT support — คำร้อง HIS/CRM ที่ยกระดับเข้ามาจะ
    // ทำให้ M3 ปนงานคนละประเภท (เฟส 2 ของแผน — ตอนนี้ทุกใบยังเป็น it_support หมด กันไว้ก่อนเปิด stream อื่น)
    if (req.streamId !== IT_SUPPORT_STREAM_ID) return { success: false, error: "ยกระดับเป็นเหตุขัดข้องได้เฉพาะคำร้องของฝ่าย IT support เท่านั้น" };

    const existing = await prisma.systemIncident.findFirst({
      where: { repairRequestId: req.id, deletedAt: null },
      select: { id: true },
    });
    if (existing) return { success: false, error: "คำร้องนี้ถูกยกระดับเป็นเหตุขัดข้องไปแล้ว" };

    const row = await prisma.systemIncident.create({
      data: {
        category: input.category,
        title: `${req.requestNo} · ${req.description.slice(0, 150)}`,
        detectedAt: req.createdAt,
        // เวลาตอบรับคำร้อง = เวลาที่ IT เริ่มลงมือ ใช้เป็นค่าตั้งต้นที่ตรงความจริงที่สุดเท่าที่ระบบรู้
        actionStartedAt: req.respondedAt,
        repairRequestId: req.id,
        createdByEmail: op.email,
      },
    });
    await logAudit({
      entity: "system_incident",
      entityId: row.id,
      entityRef: req.requestNo,
      action: "create",
      summary: `ยกระดับคำร้อง ${req.requestNo} เป็นเหตุขัดข้องระบบ (${input.category})`,
      byEmail: op.email,
    });
    revalidatePath("/incidents");
    revalidatePath("/kpi");
    revalidatePath(`/repairs/requests/${req.id}`);
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ยกระดับไม่สำเร็จ" };
  }
}
