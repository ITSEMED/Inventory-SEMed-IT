"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { currentFiscalYearBE, parseDateInput } from "@/lib/utils";
import { Prisma, type PmDeviceType } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

/** เลขลำดับ PM สูงสุดที่มีจริง (max-based) — กันเลขซ้ำหลังลบ (count-based พัง) */
async function maxPmSeq(): Promise<number> {
  const rows = await prisma.pmSchedule.findMany({ where: { pmNo: { startsWith: "PM-" } }, select: { pmNo: true } });
  let max = 0;
  for (const r of rows) {
    const n = parseInt(r.pmNo.slice(3), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}
const pmNoOf = (n: number) => `PM-${String(n).padStart(4, "0")}`;

async function maxBatchSeq(): Promise<number> {
  const rows = await prisma.pmBatch.findMany({ where: { batchNo: { startsWith: "PMB-" } }, select: { batchNo: true } });
  let max = 0;
  for (const r of rows) {
    const n = parseInt(r.batchNo.slice(4), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}
const batchNoOf = (n: number) => `PMB-${String(n).padStart(4, "0")}`;

/**
 * เชื่อม PM ที่ปิดงานแล้ว → บันทึกการตรวจประจำปี (AssetInspection) ของเครื่องนั้น
 * เขียนเฉพาะ task ที่ผูกกับ asset จริง; upsert ตาม (assetId, fiscalYear) เหมือน markInspection
 */
async function writeInspectionFromPm(
  tx: Prisma.TransactionClient,
  task: {
    assetId: number | null;
    assignedToId: number | null;
    dueDate: Date;
    notes: string | null;
    checklistItems: { label: string; checked: boolean }[];
    batch: { fiscalYear: number } | null;
    completedDate: Date | null;
  },
  result: "ผ่าน" | "ไม่ผ่าน"
): Promise<void> {
  if (task.assetId == null) return;
  const fiscalYear = task.batch?.fiscalYear ?? currentFiscalYearBE(task.dueDate);
  const done = task.checklistItems.filter((c) => c.checked).map((c) => c.label);
  const parts: string[] = [];
  if (done.length) parts.push(`เช็ค: ${done.join(", ")}`);
  if (task.notes?.trim()) parts.push(`หมายเหตุ: ${task.notes.trim()}`);
  const notes = parts.join(" · ") || null;
  const inspectionDate = task.completedDate ?? new Date();
  await tx.assetInspection.upsert({
    where: { assetId_fiscalYear: { assetId: task.assetId, fiscalYear } },
    update: { inspectionDate, result, notes, inspectedBy: task.assignedToId ?? undefined },
    create: { assetId: task.assetId, fiscalYear, inspectionDate, result, notes, inspectedBy: task.assignedToId },
  });
}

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
    await requireCap("pm:write");
    if (!input.deviceName?.trim()) return { success: false, error: "กรุณาระบุชื่ออุปกรณ์/พื้นที่" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.dueDate) return { success: false, error: "กรุณาระบุวันที่กำหนด PM" };
    if (!input.checklistLabels?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };

    // เลข pmNo ชนกันได้ถ้าสองคนกดพร้อมกัน (@unique) — retry เหมือน nextTicketNo ใน repairs.ts
    for (let attempt = 0; ; attempt++) {
      try {
        const pmNo = pmNoOf((await maxPmSeq()) + 1);
        await prisma.pmSchedule.create({
          data: {
            pmNo,
            deviceType: input.deviceType,
            deviceName: input.deviceName.trim(),
            location: input.location?.trim() || null,
            assignedToId: input.assignedToId,
            dueDate: parseDateInput(input.dueDate)!,
            notes: input.notes?.trim() || null,
            assetId: input.assetId ?? null,
            checklistItems: {
              create: input.checklistLabels.map((label, i) => ({ label, sortOrder: i })),
            },
          },
        });
        break; // สำเร็จ
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue; // เลขชน → ลองใหม่ (สูงสุด 5 ครั้ง)
        throw e;
      }
    }

    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** สร้างแผน PM หลายเครื่องพร้อมกัน (เลือกหลายอุปกรณ์ทีเดียว) */
export async function bulkCreatePmSchedules(input: {
  assets: { assetId: number; deviceName: string; location?: string | null }[];
  deviceType: PmDeviceType;
  assignedToId: number;
  dueDate: string; // ISO date
  notes?: string | null;
  checklistLabels: string[];
}): Promise<ActionResult & { created?: number }> {
  try {
    await requireCap("pm:write");
    if (!input.assets?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 เครื่อง" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.dueDate) return { success: false, error: "กรุณาระบุวันที่กำหนด PM" };
    if (!input.checklistLabels?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };

    const due = parseDateInput(input.dueDate)!;
    let seq = await maxPmSeq();

    // สร้างทีละเครื่องในทรานแซกชันเดียว เพื่อให้ pmNo ไม่ชนกัน
    await prisma.$transaction(
      input.assets.map((a) => {
        seq += 1;
        return prisma.pmSchedule.create({
          data: {
            pmNo: pmNoOf(seq),
            deviceType: input.deviceType,
            deviceName: a.deviceName.trim() || `Asset #${a.assetId}`,
            location: a.location?.trim() || null,
            assignedToId: input.assignedToId,
            dueDate: due,
            notes: input.notes?.trim() || null,
            assetId: a.assetId,
            checklistItems: { create: input.checklistLabels.map((label, i) => ({ label, sortOrder: i })) },
          },
        });
      })
    );

    revalidatePath("/pm");
    return { success: true, created: input.assets.length };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ติ๊ก/ยกเลิก checklist item หนึ่งรายการ */
export async function updatePmChecklistItem(itemId: number, checked: boolean): Promise<ActionResult> {
  try {
    await requireCap("pm:write");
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
    await requireCap("pm:write");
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

/** ปิดงาน PM (เสร็จสมบูรณ์) + บันทึกการตรวจประจำปีให้เครื่องนั้นอัตโนมัติ
 *  result: ผลตรวจจริงตามที่ช่างเลือกตอนปิดงาน — เดิมฮาร์ดโค้ด "ผ่าน" เสมอแม้เจอปัญหา แก้ให้ตรงกับจริง */
export async function completePmSchedule(scheduleId: number, notes?: string, result: "ผ่าน" | "ไม่ผ่าน" = "ผ่าน"): Promise<ActionResult> {
  try {
    await requireCap("pm:write");
    const completedDate = new Date();
    await prisma.$transaction(async (tx) => {
      const task = await tx.pmSchedule.update({
        where: { id: scheduleId },
        data: { status: "done", completedDate, notes: notes !== undefined ? notes : undefined },
        include: { checklistItems: { select: { label: true, checked: true } }, batch: { select: { fiscalYear: true } } },
      });
      await writeInspectionFromPm(tx, task, result);
    });

    revalidatePath("/pm");
    if (typeof scheduleId === "number") revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** สร้างรอบ/โปรเจค PM (batch) พร้อม task รายเครื่อง (มาตรฐาน CMMS) */
export async function createPmBatch(input: {
  title: string;
  deviceType: PmDeviceType;
  departmentId?: number | null;
  assignedToId: number;
  scheduledDate: string; // ISO date
  fiscalYear: number;
  notes?: string | null;
  checklistLabels: string[];
  assets: { assetId: number; deviceName: string; location?: string | null }[];
}): Promise<ActionResult & { created?: number }> {
  try {
    await requireCap("pm:write");
    if (!input.title?.trim()) return { success: false, error: "กรุณาระบุชื่อรอบ PM" };
    if (!input.assets?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 เครื่อง" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.scheduledDate) return { success: false, error: "กรุณาระบุวันที่ทำ PM" };
    if (!input.checklistLabels?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };

    const due = parseDateInput(input.scheduledDate)!;
    const noteVal = input.notes?.trim() || null;
    // คำนวณเลขลำดับนอก transaction เพื่อให้ tx สั้น (กัน interactive-tx timeout เมื่อเลือกหลายเครื่อง)
    const batchNo = batchNoOf((await maxBatchSeq()) + 1);
    const pmSeqBase = await maxPmSeq();
    const taskData = input.assets.map((a, i) => ({
      pmNo: pmNoOf(pmSeqBase + i + 1),
      deviceType: input.deviceType,
      deviceName: a.deviceName.trim() || `Asset #${a.assetId}`,
      location: a.location?.trim() || null,
      assignedToId: input.assignedToId,
      dueDate: due,
      notes: noteVal,
      assetId: a.assetId,
    }));

    // bulk insert (createMany) แทนการวน create ทีละเครื่อง — เร็วขึ้นมาก
    await prisma.$transaction(async (tx) => {
      const batch = await tx.pmBatch.create({
        data: {
          batchNo,
          title: input.title.trim(),
          deviceType: input.deviceType,
          departmentId: input.departmentId ?? null,
          assignedToId: input.assignedToId,
          scheduledDate: due,
          fiscalYear: input.fiscalYear,
          notes: noteVal,
        },
      });
      await tx.pmSchedule.createMany({ data: taskData.map((t) => ({ ...t, batchId: batch.id })) });
      const created = await tx.pmSchedule.findMany({ where: { batchId: batch.id }, select: { id: true } });
      const checklist = created.flatMap((t) =>
        input.checklistLabels.map((label, i) => ({ scheduleId: t.id, label, sortOrder: i }))
      );
      if (checklist.length) await tx.pmChecklistItem.createMany({ data: checklist });
    }, { timeout: 20000 });

    revalidatePath("/pm");
    return { success: true, created: input.assets.length };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบแผน PM รายเครื่อง (checklist cascade) */
export async function deletePmSchedule(id: number): Promise<ActionResult> {
  try {
    await requireCap("pm:write");
    await prisma.pmSchedule.delete({ where: { id } });
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบทั้งรอบ/โปรเจค PM (task + checklist cascade) */
export async function deletePmBatch(id: number): Promise<ActionResult> {
  try {
    await requireCap("pm:write");
    await prisma.pmBatch.delete({ where: { id } });
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
