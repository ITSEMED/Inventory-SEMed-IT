"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { currentFiscalYearBE, parseDateInput } from "@/lib/utils";
import { Prisma, type PmDeviceType } from "@prisma/client";
import { PM_TYPE_MAP, CHECKLIST_RULE_KEY_BY_LABEL } from "@/lib/pm-types";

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
    update: { inspectionDate, result, notes, inspectedBy: task.assignedToId ?? undefined, source: "pm" },
    create: { assetId: task.assetId, fiscalYear, inspectionDate, result, notes, inspectedBy: task.assignedToId, source: "pm" },
  });
}

/** สร้างแผน PM ใหม่ พร้อม checklist items */
export async function createPmSchedule(input: {
  deviceType: PmDeviceType;
  categoryCode?: string | null;
  deviceName: string;
  location?: string | null;
  assignedToId: number;
  dueDate: string; // ISO date
  notes?: string | null;
  assetId?: number | null;
  checklistLabels: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("pm:create");
    // ตอนนี้ไม่มี validation ค่า deviceType เลย พึ่ง Postgres enum อย่างเดียว — server action เรียกตรง
    // ได้จากนอก UI ก็ได้ (bypass TS) กันด้วย PM_TYPE_MAP ที่เป็นแหล่งความจริงเดียวกับ dropdown
    if (!PM_TYPE_MAP[input.deviceType]) return { success: false, error: "ประเภทงาน PM ไม่ถูกต้อง" };
    if (!input.deviceName?.trim()) return { success: false, error: "กรุณาระบุชื่ออุปกรณ์/พื้นที่" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.dueDate) return { success: false, error: "กรุณาระบุวันที่กำหนด PM" };
    if (!input.checklistLabels?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };

    // กันสร้างแผน PM ซ้ำสำหรับเครื่องเดียวกันที่ยังไม่ปิดงาน — เดิมไม่เช็คเลย สร้างซ้ำได้เงียบๆ
    // (ปนกับตอนปิดงานที่ upsert AssetInspection ตาม (assetId, fiscalYear) ใบหลังจะเขียนทับผลใบแรกด้วย)
    if (input.assetId != null) {
      const existing = await prisma.pmSchedule.findFirst({
        where: { assetId: input.assetId, status: { not: "done" }, deletedAt: null },
        select: { pmNo: true, dueDate: true },
      });
      if (existing) {
        return { success: false, error: `เครื่องนี้มีแผน PM ${existing.pmNo} ค้างอยู่แล้ว (กำหนด ${existing.dueDate.toLocaleDateString("th-TH")}) — ปิดงานเดิมก่อนสร้างใหม่` };
      }
    }

    // เลข pmNo ชนกันได้ถ้าสองคนกดพร้อมกัน (@unique) — retry เหมือน nextTicketNo ใน repairs.ts
    let pmNo = "";
    for (let attempt = 0; ; attempt++) {
      try {
        pmNo = pmNoOf((await maxPmSeq()) + 1);
        await prisma.pmSchedule.create({
          data: {
            pmNo,
            deviceType: input.deviceType,
            categoryCode: input.categoryCode ?? PM_TYPE_MAP[input.deviceType].categoryCode,
            deviceName: input.deviceName.trim(),
            location: input.location?.trim() || null,
            assignedToId: input.assignedToId,
            dueDate: parseDateInput(input.dueDate)!,
            notes: input.notes?.trim() || null,
            assetId: input.assetId ?? null,
            checklistItems: {
              create: input.checklistLabels.map((label, i) => ({ label, sortOrder: i, ruleKey: CHECKLIST_RULE_KEY_BY_LABEL[label] ?? null })),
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

    // เพิ่ม 2569-09-08 ผ่าน /wayfinder (ticket T-D) — เดิมไม่มี logAudit เลยสักบรรทัดในไฟล์นี้ทั้งไฟล์
    await logAudit({ entity: "pm_schedule", entityRef: pmNo, action: "create", byEmail: email, summary: `สร้างแผน PM: ${input.deviceName.trim()}` });
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ติ๊ก/ยกเลิก checklist item หนึ่งรายการด้วยมือ — ตั้งแต่ตอนนี้ manualOverride=true เสมอ (คนตัดสินใจแล้ว)
 *  auto-check engine (syncPmAutoChecks) จะไม่แตะ checked ของ item นี้อีกต่อไป แม้ Agent จะบอกว่าตรงข้าม
 *  ก็ตาม — เก็บ event แยกไว้เป็นหลักฐานว่าค่านี้มาจากคนติ๊กเอง ไม่ใช่ระบบ (ดู docs/adr/0009) */
export async function updatePmChecklistItem(itemId: number, checked: boolean): Promise<ActionResult> {
  try {
    const op = await requireCap("pm:update");
    const item = await prisma.pmChecklistItem.findUnique({ where: { id: itemId }, select: { label: true, scheduleId: true } });
    await prisma.$transaction([
      prisma.pmChecklistItem.update({ where: { id: itemId }, data: { checked, manualOverride: true } }),
      prisma.pmChecklistItemEvent.create({ data: { itemId, source: "manual", checked, actorEmail: op.email } }),
    ]);
    // มี PmChecklistItemEvent เก็บ audit ของช่องนี้อยู่แล้ว (source/actorEmail) แต่ไม่โผล่ใน /logs
    // (ตารางแยก ไม่ใช่ AuditLog) — เพิ่ม logAudit ด้วยให้เห็นในหน้า log กลางเหมือนงาน PM อื่น
    if (item) {
      await logAudit({ entity: "pm_schedule", entityId: item.scheduleId, action: "update", byEmail: op.email, summary: `${checked ? "ติ๊ก" : "ยกเลิกติ๊ก"} checklist: ${item.label}` });
    }
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** บันทึกความคืบหน้า (ยังไม่ปิดงาน) */
export async function savePmProgress(scheduleId: number, notes?: string): Promise<ActionResult> {
  try {
    const { email } = await requireCap("pm:update");
    const schedule = await prisma.pmSchedule.findUnique({ where: { id: scheduleId }, select: { status: true, pmNo: true } });
    if (!schedule) return { success: false, error: "ไม่พบแผน PM นี้" };

    await prisma.pmSchedule.update({
      where: { id: scheduleId },
      data: {
        notes: notes !== undefined ? notes : undefined,
        status: schedule.status === "pending" ? "in_progress" : undefined,
      },
    });

    await logAudit({ entity: "pm_schedule", entityId: scheduleId, entityRef: schedule.pmNo, action: "update", byEmail: email, summary: "บันทึกความคืบหน้า PM" });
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
    const { email } = await requireCap("pm:update");
    const completedDate = new Date();
    let pmNo = "";
    await prisma.$transaction(async (tx) => {
      // ปิดงานเป็น "ผ่าน" ต้องติ๊กเช็คลิสต์ครบทุกรายการ — ไม่งั้นเช็คลิสต์ (จุดประสงค์หลักของ PM) กลายเป็นแค่ของประดับ
      // ที่ไม่มีผลอะไรจริง "ไม่ผ่าน" ปิดได้แม้ติ๊กไม่ครบ (เจอปัญหาระหว่างตรวจแล้วต้องหยุด/ส่งต่อช่างอื่น)
      if (result === "ผ่าน") {
        const current = await tx.pmSchedule.findUniqueOrThrow({ where: { id: scheduleId }, select: { checklistItems: { select: { checked: true } } } });
        if (current.checklistItems.some((c) => !c.checked)) {
          throw new Error('ติ๊กเช็คลิสต์ให้ครบทุกรายการก่อนปิดงานเป็น "ผ่าน"');
        }
      }
      const task = await tx.pmSchedule.update({
        where: { id: scheduleId },
        // closedByEmail เพิ่ม 2569-09-08 ผ่าน /wayfinder (T-E) — เดิมไม่เก็บเลยว่าใครกดปิดงานจริง
        // มีแค่ assignedToId ที่ตั้งตอนสร้างแผน (คนละคนกับที่ลงมือปิดได้) ใช้พิมพ์ลงใบบันทึกผล PM
        data: { status: "done", completedDate, notes: notes !== undefined ? notes : undefined, closedByEmail: email },
        include: { checklistItems: { select: { label: true, checked: true } }, batch: { select: { fiscalYear: true } } },
      });
      pmNo = task.pmNo;
      await writeInspectionFromPm(tx, task, result);
    });

    await logAudit({ entity: "pm_schedule", entityId: scheduleId, entityRef: pmNo, action: "update", byEmail: email, summary: `ปิดงาน PM — ผลตรวจ: ${result}` });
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
  categoryCode?: string | null;
  departmentId?: number | null;
  assignedToId: number;
  scheduledDate: string; // ISO date
  fiscalYear: number;
  notes?: string | null;
  checklistLabels: string[];
  assets: { assetId: number; deviceName: string; location?: string | null }[];
}): Promise<ActionResult & { created?: number }> {
  try {
    const { email } = await requireCap("pm:create");
    if (!PM_TYPE_MAP[input.deviceType]) return { success: false, error: "ประเภทงาน PM ไม่ถูกต้อง" };
    if (!input.title?.trim()) return { success: false, error: "กรุณาระบุชื่อรอบ PM" };
    if (!input.assets?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 เครื่อง" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.scheduledDate) return { success: false, error: "กรุณาระบุวันที่ทำ PM" };
    if (!input.checklistLabels?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };

    // กันสร้างแผน PM ซ้ำ — เช็คทั้งชุดก่อนเขียนจริง เผื่อเครื่องบางตัวในชุดนี้มีแผน PM ค้างอยู่แล้ว
    // (เช่นสร้างรอบเดิมซ้ำโดยไม่ตั้งใจ หรือเครื่องถูกเพิ่มเข้ารอบอื่นไปแล้วก่อนหน้า)
    const dupSchedules = await prisma.pmSchedule.findMany({
      where: { assetId: { in: input.assets.map((a) => a.assetId) }, status: { not: "done" }, deletedAt: null },
      select: { assetId: true, pmNo: true },
    });
    if (dupSchedules.length > 0) {
      const dupIds = new Set(dupSchedules.map((d) => d.assetId));
      const names = input.assets.filter((a) => dupIds.has(a.assetId)).map((a) => a.deviceName).join(", ");
      return { success: false, error: `มีแผน PM ค้างอยู่แล้วสำหรับ: ${names} — เอาออกจากรายการนี้ก่อน หรือปิดงานเดิมก่อน` };
    }

    const due = parseDateInput(input.scheduledDate)!;
    const noteVal = input.notes?.trim() || null;
    const categoryCode = input.categoryCode ?? PM_TYPE_MAP[input.deviceType].categoryCode;
    // คำนวณเลขลำดับนอก transaction เพื่อให้ tx สั้น (กัน interactive-tx timeout เมื่อเลือกหลายเครื่อง)
    const batchNo = batchNoOf((await maxBatchSeq()) + 1);
    const pmSeqBase = await maxPmSeq();
    const taskData = input.assets.map((a, i) => ({
      pmNo: pmNoOf(pmSeqBase + i + 1),
      deviceType: input.deviceType,
      categoryCode,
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
          categoryCode,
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
        input.checklistLabels.map((label, i) => ({ scheduleId: t.id, label, sortOrder: i, ruleKey: CHECKLIST_RULE_KEY_BY_LABEL[label] ?? null }))
      );
      if (checklist.length) await tx.pmChecklistItem.createMany({ data: checklist });
    }, { timeout: 20000 });

    await logAudit({ entity: "pm_batch", entityRef: batchNo, action: "create", byEmail: email, summary: `สร้างรอบ PM: ${input.title.trim()} (${input.assets.length} เครื่อง)` });
    revalidatePath("/pm");
    return { success: true, created: input.assets.length };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * ลบแผน PM รายเครื่อง — soft delete เพิ่ม 2569-09-08 ผ่าน /wayfinder (ticket T-D) เดิม
 * `prisma.pmSchedule.delete` ลบถาวรจริง (hard delete + cascade checklist/events) ไม่มีถังขยะ กู้ไม่ได้เลย
 * ตอนนี้แค่ set deletedAt — checklist/events ยังอยู่ครบ กู้คืนได้จาก /settings/trash
 */
export async function deletePmSchedule(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("pm:delete");
    const task = await prisma.pmSchedule.findUnique({ where: { id }, select: { pmNo: true, deletedAt: true } });
    if (!task) return { success: false, error: "ไม่พบแผน PM นี้" };
    if (task.deletedAt) return { success: false, error: "แผนนี้ถูกลบไปแล้ว" };
    await prisma.pmSchedule.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "pm_schedule", entityId: id, entityRef: task.pmNo, action: "delete", byEmail: email, summary: "ลบแผน PM (ย้ายเข้าถังขยะ)" });
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * ลบทั้งรอบ/โปรเจค PM — soft delete ทั้งแถวนี้และทุก PmSchedule ลูกที่ยังไม่ถูกลบเป็นเวลาเดียวกัน
 * (ให้ restoreItem("pm_batch") กู้คืนเฉพาะลูกที่ deletedAt ตรงกับของแม่พอดี — กันดึงงานที่เคยถูกลบแยก
 * ทีละงานก่อนหน้ากลับมาผิดจังหวะ) เดิมเป็น hard delete + cascade ไม่มีถังขยะเลย
 */
export async function deletePmBatch(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("pm:delete");
    const batch = await prisma.pmBatch.findUnique({ where: { id }, select: { batchNo: true, deletedAt: true } });
    if (!batch) return { success: false, error: "ไม่พบรอบ PM นี้" };
    if (batch.deletedAt) return { success: false, error: "รอบนี้ถูกลบไปแล้ว" };
    const deletedAt = new Date();
    await prisma.$transaction([
      prisma.pmBatch.update({ where: { id }, data: { deletedAt } }),
      prisma.pmSchedule.updateMany({ where: { batchId: id, deletedAt: null }, data: { deletedAt } }),
    ]);
    await logAudit({ entity: "pm_batch", entityId: id, entityRef: batch.batchNo, action: "delete", byEmail: email, summary: "ลบรอบ PM ทั้งรอบ (ย้ายเข้าถังขยะ)" });
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
