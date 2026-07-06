"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { PmDeviceType } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

/** สร้างแผน PM ใหม่ พร้อม checklist items */
export async function createPmSchedule(input: {
  deviceType: PmDeviceType;
  deviceName: string;
  location?: string | null;
  assignedToId: number;
  dueDate: string; // ISO date
  notes?: string | null;
  assetId?: number | null;
  checklistLabels: string[];
}): Promise<ActionResult> {
  try {
    if (!input.deviceName?.trim()) return { success: false, error: "กรุณาระบุชื่ออุปกรณ์/พื้นที่" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.dueDate) return { success: false, error: "กรุณาระบุวันที่กำหนด PM" };
    if (!input.checklistLabels?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };

    const count = await prisma.pmSchedule.count();
    const pmNo = `PM-${String(count + 1).padStart(4, "0")}`;

    await prisma.pmSchedule.create({
      data: {
        pmNo,
        deviceType: input.deviceType,
        deviceName: input.deviceName.trim(),
        location: input.location?.trim() || null,
        assignedToId: input.assignedToId,
        dueDate: new Date(input.dueDate),
        notes: input.notes?.trim() || null,
        assetId: input.assetId ?? null,
        checklistItems: {
          create: input.checklistLabels.map((label, i) => ({ label, sortOrder: i })),
        },
      },
    });

    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ติ๊ก/ยกเลิก checklist item หนึ่งรายการ */
export async function updatePmChecklistItem(itemId: number, checked: boolean): Promise<ActionResult> {
  try {
    await prisma.pmChecklistItem.update({
      where: { id: itemId },
      data: { checked },
    });
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** บันทึกความคืบหน้า (ยังไม่ปิดงาน) */
export async function savePmProgress(scheduleId: number, notes?: string): Promise<ActionResult> {
  try {
    const schedule = await prisma.pmSchedule.findUnique({ where: { id: scheduleId }, select: { status: true } });
    if (!schedule) return { success: false, error: "ไม่พบแผน PM นี้" };

    await prisma.pmSchedule.update({
      where: { id: scheduleId },
      data: {
        notes: notes !== undefined ? notes : undefined,
        status: schedule.status === "pending" ? "in_progress" : undefined,
      },
    });

    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ปิดงาน PM (เสร็จสมบูรณ์) */
export async function completePmSchedule(scheduleId: number, notes?: string): Promise<ActionResult> {
  try {
    await prisma.pmSchedule.update({
      where: { id: scheduleId },
      data: {
        status: "done",
        completedDate: new Date(),
        notes: notes !== undefined ? notes : undefined,
      },
    });

    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
