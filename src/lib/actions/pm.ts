"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { currentFiscalYearBE, parseDateInput, thTodayDate, TH_TIME_ZONE } from "@/lib/utils";
import { Prisma, type PmDeviceType } from "@prisma/client";
import { PM_TYPE_MAP, CHECKLIST_RULE_KEY_BY_LABEL } from "@/lib/pm-types";
import { cycleStepLabel, planPmCopy, suggestNextDate, type CopySkip } from "@/lib/pm-copy-plan";
import {
  evaluateClose,
  resolveAnswer,
  templateItemsToRows,
  type CloseItem,
  type PmItemKindValue,
  type PmItemResultValue,
} from "@/lib/pm-item-result";

type ActionResult = { success: boolean; error?: string };

/** ปิดงาน PM ไม่ได้ — พก id ของข้อที่ติด เพื่อให้หน้าจอพาโฟกัสไปข้อนั้น (focusFirstError) */
class PmCloseBlocked extends Error {
  constructor(message: string, public missingIds: number[], public noteIds: number[]) {
    super(message);
  }
}

type NewChecklistRow = {
  kind: PmItemKindValue;
  label: string;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  required: boolean;
  ruleKey: string | null;
};

/**
 * ข้อตรวจของงานใหม่ — มาจากแม่แบบ (templateId + ติ๊กข้อออก/เพิ่มข้อเอง) หรือรายการข้อความเดิม (checklistLabels,
 * ทางเก่า: ทุกข้อเป็น ผ่าน/ไม่ผ่าน/N/A) ไม่ได้ทั้งสองทาง = error
 */
async function buildChecklistRows(input: {
  deviceType: PmDeviceType;
  templateId?: number | null;
  excludeTemplateItemIds?: number[];
  extraLabels?: string[];
  checklistLabels?: string[];
}): Promise<{ rows: NewChecklistRow[]; templateId: number | null; templateVersion: number | null } | { error: string }> {
  if (input.templateId != null) {
    const tpl = await prisma.pmChecklistTemplate.findUnique({
      where: { id: input.templateId },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    if (!tpl || !tpl.isActive) return { error: "ไม่พบแม่แบบ Checklist นี้ หรือถูกปิดใช้งานแล้ว" };
    if (tpl.deviceType !== input.deviceType) return { error: "แม่แบบนี้ใช้กับอุปกรณ์คนละชนิด" };
    const rows = templateItemsToRows(
      tpl.items.map((i) => ({
        id: i.id,
        kind: i.kind as PmItemKindValue,
        label: i.label,
        unit: i.unit,
        minValue: i.minValue == null ? null : Number(i.minValue),
        maxValue: i.maxValue == null ? null : Number(i.maxValue),
        required: i.required,
        ruleKey: i.ruleKey,
      })),
      { excludeIds: input.excludeTemplateItemIds, extraLabels: input.extraLabels }
    );
    if (!rows.some((r) => r.kind !== "section")) return { error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };
    return { rows, templateId: tpl.id, templateVersion: tpl.version };
  }
  const labels = (input.checklistLabels ?? []).map((l) => l.trim()).filter(Boolean);
  if (!labels.length) return { error: "กรุณาเลือกอย่างน้อย 1 รายการงาน" };
  return {
    rows: labels.map((label) => ({
      kind: "passfail" as const,
      label,
      unit: null,
      minValue: null,
      maxValue: null,
      required: true,
      ruleKey: CHECKLIST_RULE_KEY_BY_LABEL[label] ?? null,
    })),
    templateId: null,
    templateVersion: null,
  };
}

/** เลขลำดับ PM สูงสุดที่มีจริง (max-based) — กันเลขซ้ำหลังลบ (count-based พัง) */
// ให้ฐานข้อมูลหาค่าสูงสุดเองแล้วคืนแถวเดียว (เดิมโหลดเลข PM ทุกใบตั้งแต่เริ่มระบบมาไล่ในโค้ด)
// เทียบเป็นตัวเลข ไม่ใช่ข้อความ — "PM-10000" ต้องมากกว่า "PM-9999"
async function maxPmSeq(): Promise<number> {
  const [row] = await prisma.$queryRaw<{ max: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(pm_no FROM 4) AS INTEGER)) AS max FROM pm_schedules WHERE pm_no ~ '^PM-[0-9]{1,9}$'`;
  return row?.max ?? 0;
}
const pmNoOf = (n: number) => `PM-${String(n).padStart(4, "0")}`;

async function maxBatchSeq(): Promise<number> {
  const [row] = await prisma.$queryRaw<{ max: number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(batch_no FROM 5) AS INTEGER)) AS max FROM pm_batches WHERE batch_no ~ '^PMB-[0-9]{1,9}$'`;
  return row?.max ?? 0;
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
    checklistItems: { label: string; checked: boolean; kind: string; result: PmItemResultValue | null; valueNumber: Prisma.Decimal | null; unit: string | null; note: string | null }[];
    batch: { fiscalYear: number } | null;
    completedDate: Date | null;
  },
  result: "ผ่าน" | "ไม่ผ่าน"
): Promise<void> {
  if (task.assetId == null) return;
  const fiscalYear = task.batch?.fiscalYear ?? currentFiscalYearBE(task.dueDate);
  const done = task.checklistItems.filter((c) => c.result === "pass" || (c.result == null && c.checked)).map((c) => c.label);
  // ข้อที่ไม่ผ่าน/ตัวเลขนอกเกณฑ์ ต้องเห็นในประวัติตรวจประจำปีด้วย ไม่ใช่แค่รายการที่ผ่าน (ADR 0024)
  const failed = task.checklistItems
    .filter((c) => c.result === "fail")
    .map((c) => `${c.label}${c.valueNumber != null ? ` (${Number(c.valueNumber)}${c.unit ? ` ${c.unit}` : ""})` : ""}${c.note?.trim() ? ` — ${c.note.trim()}` : ""}`);
  const parts: string[] = [];
  if (done.length) parts.push(`เช็ค: ${done.join(", ")}`);
  if (failed.length) parts.push(`ไม่ผ่าน: ${failed.join("; ")}`);
  if (task.notes?.trim()) parts.push(`หมายเหตุ: ${task.notes.trim()}`);
  const notes = parts.join(" · ") || null;
  const inspectionDate = task.completedDate ?? thTodayDate();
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
  /** ทางใหม่: เลือกแม่แบบ (+ติ๊กข้อออก/เพิ่มข้อเอง) · ทางเก่า: checklistLabels (ทุกข้อ ผ่าน/ไม่ผ่าน/N/A) */
  templateId?: number | null;
  excludeTemplateItemIds?: number[];
  extraLabels?: string[];
  checklistLabels?: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("pm:create");
    // ตอนนี้ไม่มี validation ค่า deviceType เลย พึ่ง Postgres enum อย่างเดียว — server action เรียกตรง
    // ได้จากนอก UI ก็ได้ (bypass TS) กันด้วย PM_TYPE_MAP ที่เป็นแหล่งความจริงเดียวกับ dropdown
    if (!PM_TYPE_MAP[input.deviceType]) return { success: false, error: "ประเภทงาน PM ไม่ถูกต้อง" };
    if (!input.deviceName?.trim()) return { success: false, error: "กรุณาระบุชื่ออุปกรณ์/พื้นที่" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.dueDate) return { success: false, error: "กรุณาระบุวันที่กำหนด PM" };
    const built = await buildChecklistRows(input);
    if ("error" in built) return { success: false, error: built.error };

    // กันสร้างแผน PM ซ้ำสำหรับเครื่องเดียวกันที่ยังไม่ปิดงาน — เดิมไม่เช็คเลย สร้างซ้ำได้เงียบๆ
    // (ปนกับตอนปิดงานที่ upsert AssetInspection ตาม (assetId, fiscalYear) ใบหลังจะเขียนทับผลใบแรกด้วย)
    if (input.assetId != null) {
      const existing = await prisma.pmSchedule.findFirst({
        where: { assetId: input.assetId, status: { not: "done" }, deletedAt: null },
        select: { pmNo: true, dueDate: true },
      });
      if (existing) {
        return { success: false, error: `เครื่องนี้มีแผน PM ${existing.pmNo} ค้างอยู่แล้ว (กำหนด ${existing.dueDate.toLocaleDateString("th-TH", { timeZone: TH_TIME_ZONE })}) — ปิดงานเดิมก่อนสร้างใหม่` };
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
            templateId: built.templateId,
            templateVersion: built.templateVersion,
            checklistItems: {
              create: built.rows.map((r, i) => ({ ...r, sortOrder: i })),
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

/** ตอบ checklist หนึ่งข้อด้วยมือ (ผ่าน/ไม่ผ่าน/N/A · ค่าตัวเลข · ข้อความ · หมายเหตุ) — ตั้ง manualOverride=true เสมอ
 *  auto-check engine (syncPmAutoChecks) จะไม่แตะข้อนี้อีก แม้ Agent จะบอกว่าตรงข้ามก็ตาม (ดู docs/adr/0009)
 *  ข้อตัวเลข: ผ่าน/ไม่ผ่านคำนวณจากเกณฑ์ฝั่ง server เสมอ ไม่รับ result จาก client (ADR 0024)
 *  ไม่ revalidate หน้ารายละเอียด — หน้า /pm/[pmNo] อัปเดตตัวเองแบบ optimistic ไม่ต้องโหลดใหม่ทุกข้อ */
export async function savePmItemAnswer(
  itemId: number,
  input: { result?: PmItemResultValue | null; valueNumber?: number | null; valueText?: string | null; note?: string | null }
): Promise<ActionResult & { result?: PmItemResultValue | null; checked?: boolean; outOfRange?: boolean }> {
  try {
    const op = await requireCap("pm:update");
    const item = await prisma.pmChecklistItem.findUnique({
      where: { id: itemId },
      include: { schedule: { select: { id: true, pmNo: true, status: true, deletedAt: true } } },
    });
    if (!item || item.schedule.deletedAt) return { success: false, error: "ไม่พบรายการตรวจนี้" };
    if (item.schedule.status === "done") return { success: false, error: "งาน PM นี้ปิดแล้ว แก้ผลรายข้อไม่ได้" };
    if (item.kind === "section") return { success: false, error: "หัวข้อกลุ่มไม่มีคำตอบ" };
    if (input.result != null && !["pass", "fail", "na"].includes(input.result)) return { success: false, error: "ผลที่เลือกไม่ถูกต้อง" };
    if (input.valueNumber != null && !Number.isFinite(input.valueNumber)) return { success: false, error: "ค่าที่กรอกไม่ใช่ตัวเลข" };

    const hasAnswer = "result" in input || "valueNumber" in input || "valueText" in input;
    if (!hasAnswer) {
      // แก้เฉพาะหมายเหตุ — ห้ามแตะคำตอบ/manualOverride (ไม่งั้นพิมพ์หมายเหตุแล้วผลหายหรือล็อก auto-check เงียบ ๆ)
      const noteOnly = input.note?.trim() ? input.note.trim().slice(0, 1000) : null;
      await prisma.pmChecklistItem.update({ where: { id: itemId }, data: { note: noteOnly } });
      return { success: true, result: item.result as PmItemResultValue | null, checked: item.checked, outOfRange: false };
    }

    const ans = resolveAnswer(
      {
        kind: item.kind as PmItemKindValue,
        required: item.required,
        minValue: item.minValue == null ? null : Number(item.minValue),
        maxValue: item.maxValue == null ? null : Number(item.maxValue),
      },
      input
    );
    const note = input.note === undefined ? undefined : input.note?.trim() ? input.note.trim().slice(0, 1000) : null;
    await prisma.$transaction([
      prisma.pmChecklistItem.update({
        where: { id: itemId },
        data: { result: ans.result, valueNumber: ans.valueNumber, valueText: ans.valueText, checked: ans.checked, manualOverride: true, ...(note !== undefined ? { note } : {}) },
      }),
      prisma.pmChecklistItemEvent.create({
        data: { itemId, source: "manual", checked: ans.checked, result: ans.result, valueNumber: ans.valueNumber, actorEmail: op.email },
      }),
      ...(item.schedule.status === "pending"
        ? [prisma.pmSchedule.update({ where: { id: item.schedule.id }, data: { status: "in_progress" } })]
        : []),
    ]);
    // มี PmChecklistItemEvent เก็บ audit ของช่องนี้อยู่แล้วแต่ไม่โผล่ใน /logs (ตารางแยก) — logAudit ด้วยให้เห็นในหน้า log กลาง
    const shown =
      ans.valueNumber != null
        ? `ค่า ${ans.valueNumber}${item.unit ? ` ${item.unit}` : ""}`
        : ans.result === "pass" ? "ผ่าน" : ans.result === "fail" ? "ไม่ผ่าน" : ans.result === "na" ? "N/A" : ans.valueText ? "บันทึกข้อความ" : "ล้างคำตอบ";
    await logAudit({ entity: "pm_schedule", entityId: item.schedule.id, entityRef: item.schedule.pmNo, action: "update", byEmail: op.email, summary: `ตอบ checklist: ${item.label} → ${shown}` });
    revalidatePath("/pm");
    return { success: true, result: ans.result, checked: ans.checked, outOfRange: ans.outOfRange };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * ผูกใบซ่อมที่เพิ่งเปิดเข้ากับข้อตรวจ PM ที่ไม่ผ่าน (ADR 0024) — เปิดใบซ่อมผ่านไดอะล็อกเดิม (openRepair) แล้วเรียกตัวนี้
 * ต่อ ไม่สร้างใบซ่อมเงียบ ๆ เอง; ตรวจว่าใบซ่อมเป็นของเครื่องเดียวกับงาน PM และข้อนี้ยังไม่เคยผูกใบอื่น
 */
export async function linkPmItemRepair(itemId: number, ticketId: number): Promise<ActionResult & { ticketNo?: string }> {
  try {
    const op = await requireCap("pm:update");
    const item = await prisma.pmChecklistItem.findUnique({
      where: { id: itemId },
      include: { schedule: { select: { id: true, pmNo: true, assetId: true, deletedAt: true } } },
    });
    if (!item || item.schedule.deletedAt) return { success: false, error: "ไม่พบรายการตรวจนี้" };
    if (item.repairTicketId != null) return { success: false, error: "ข้อนี้ผูกกับใบซ่อมไว้แล้ว" };
    const ticket = await prisma.repairTicket.findUnique({ where: { id: ticketId }, select: { ticketNo: true, assetId: true } });
    if (!ticket) return { success: false, error: "ไม่พบใบซ่อม" };
    if (item.schedule.assetId == null || ticket.assetId !== item.schedule.assetId) return { success: false, error: "ใบซ่อมนี้ไม่ใช่ของเครื่องเดียวกับงาน PM" };
    await prisma.pmChecklistItem.update({ where: { id: itemId }, data: { repairTicketId: ticketId } });
    await logAudit({ entity: "pm_schedule", entityId: item.schedule.id, entityRef: item.schedule.pmNo, action: "update", byEmail: op.email, summary: `เปิดใบซ่อม ${ticket.ticketNo} จากข้อตรวจ: ${item.label}` });
    revalidatePath("/pm");
    return { success: true, ticketNo: ticket.ticketNo };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * "ผ่านทั้งหมวดที่ยังไม่ตอบ" — ตั้ง ผ่าน ให้เฉพาะข้อ ผ่าน/ไม่ผ่าน/N/A ที่ยังว่าง (result=null) ในรายการที่ส่งมา
 * ไม่ทับข้อที่ตอบแล้ว ไม่แตะข้อตัวเลข/ข้อความ — ธุรกรรมเดียว + audit ครั้งเดียว (เดิมถ้าให้ client วนเรียกทีละข้อ
 * จะได้ audit/อีเวนต์ซ้ำหลายรอบและค้างครึ่ง ๆ กลาง ๆ ได้ถ้าเครือข่ายหลุด)
 */
export async function passPmItems(scheduleId: number, itemIds: number[]): Promise<ActionResult & { updatedIds?: number[] }> {
  try {
    const op = await requireCap("pm:update");
    const sch = await prisma.pmSchedule.findUnique({ where: { id: scheduleId }, select: { pmNo: true, status: true, deletedAt: true } });
    if (!sch || sch.deletedAt) return { success: false, error: "ไม่พบแผน PM นี้" };
    if (sch.status === "done") return { success: false, error: "งาน PM นี้ปิดแล้ว แก้ผลรายข้อไม่ได้" };
    const targets = await prisma.pmChecklistItem.findMany({
      where: { id: { in: itemIds }, scheduleId, kind: "passfail", result: null },
      select: { id: true },
    });
    if (targets.length === 0) return { success: true, updatedIds: [] };
    const ids = targets.map((t) => t.id);
    await prisma.$transaction([
      prisma.pmChecklistItem.updateMany({ where: { id: { in: ids } }, data: { result: "pass", checked: true, manualOverride: true } }),
      prisma.pmChecklistItemEvent.createMany({ data: ids.map((itemId) => ({ itemId, source: "manual" as const, checked: true, result: "pass" as const, actorEmail: op.email })) }),
      ...(sch.status === "pending" ? [prisma.pmSchedule.update({ where: { id: scheduleId }, data: { status: "in_progress" } })] : []),
    ]);
    await logAudit({ entity: "pm_schedule", entityId: scheduleId, entityRef: sch.pmNo, action: "update", byEmail: op.email, summary: `ตอบ "ผ่าน" ให้ ${ids.length} ข้อที่ยังไม่ตอบ` });
    revalidatePath("/pm");
    return { success: true, updatedIds: ids };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ทางเดิมของหน้าจอเก่า (ติ๊กถูก/ไม่ติ๊ก) — ใช้ได้เฉพาะข้อ ผ่าน/ไม่ผ่าน/N/A; ติ๊ก = ผ่าน, เอาติ๊กออก = ล้างคำตอบ */
export async function updatePmChecklistItem(itemId: number, checked: boolean): Promise<ActionResult> {
  const r = await savePmItemAnswer(itemId, { result: checked ? "pass" : null });
  return { success: r.success, error: r.error };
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

/**
 * ปิดงาน PM + บันทึกการตรวจประจำปีให้เครื่องนั้นอัตโนมัติ
 * ผลรวม (ผ่าน/ไม่ผ่าน) คำนวณฝั่ง server จากผลรายข้อเสมอ ไม่รับจาก client (ADR 0024):
 *  - ข้อบังคับยังไม่ตอบ → ปิดไม่ได้ ยกเว้นระบุ incompleteReason (ปิดทั้งที่ตรวจไม่ครบ → ผลรวม "ไม่ผ่าน")
 *  - มีข้อไม่ผ่าน/ตัวเลขนอกเกณฑ์ → ต้องมีหมายเหตุสาเหตุรายข้อก่อน
 */
export async function completePmSchedule(
  scheduleId: number,
  notes?: string,
  opts?: { incompleteReason?: string }
): Promise<ActionResult & { overall?: "ผ่าน" | "ไม่ผ่าน"; missingIds?: number[]; noteIds?: number[] }> {
  try {
    const { email } = await requireCap("pm:update");
    const completedDate = thTodayDate();
    const incompleteReason = opts?.incompleteReason?.trim() || "";
    let pmNo = "";
    let overall: "ผ่าน" | "ไม่ผ่าน" = "ผ่าน";
    await prisma.$transaction(async (tx) => {
      const current = await tx.pmSchedule.findUniqueOrThrow({
        where: { id: scheduleId },
        select: { status: true, notes: true, checklistItems: { orderBy: { sortOrder: "asc" } } },
      });
      if (current.status === "done") throw new Error("งาน PM นี้ปิดไปแล้ว");
      const closeItems: CloseItem[] = current.checklistItems.map((c) => ({
        id: c.id,
        label: c.label,
        kind: c.kind as PmItemKindValue,
        required: c.required,
        // งานเก่าที่ยังไม่มี result แต่ติ๊กไว้ (checked) นับเป็นผ่าน
        result: (c.result as PmItemResultValue | null) ?? (c.kind === "passfail" && c.checked ? "pass" : null),
        valueText: c.valueText,
        note: c.note,
      }));
      const ev = evaluateClose(closeItems);
      if (ev.missing.length > 0 && !incompleteReason) {
        throw new PmCloseBlocked(
          `ยังไม่ได้ตอบข้อบังคับ ${ev.missing.length} ข้อ: ${ev.missing.map((m) => m.label).join(", ")}`,
          ev.missing.map((m) => m.id),
          []
        );
      }
      if (ev.failedWithoutNote.length > 0) {
        throw new PmCloseBlocked(
          `ข้อที่ไม่ผ่านต้องระบุสาเหตุก่อนปิดงาน: ${ev.failedWithoutNote.map((m) => m.label).join(", ")}`,
          [],
          ev.failedWithoutNote.map((m) => m.id)
        );
      }
      overall = ev.overall;
      const baseNotes = notes !== undefined ? notes : current.notes ?? "";
      const finalNotes = incompleteReason ? [baseNotes.trim(), `ปิดงานทั้งที่ตรวจไม่ครบ: ${incompleteReason}`].filter(Boolean).join("\n") : baseNotes;
      const task = await tx.pmSchedule.update({
        where: { id: scheduleId },
        // closedByEmail เพิ่ม 2569-09-08 ผ่าน /wayfinder (T-E) — ใช้พิมพ์ลงใบบันทึกผล PM
        data: { status: "done", completedDate, notes: finalNotes || null, closedByEmail: email },
        include: {
          checklistItems: { select: { label: true, checked: true, kind: true, result: true, valueNumber: true, unit: true, note: true } },
          batch: { select: { fiscalYear: true } },
        },
      });
      pmNo = task.pmNo;
      await writeInspectionFromPm(tx, task, overall);
    });

    await logAudit({ entity: "pm_schedule", entityId: scheduleId, entityRef: pmNo, action: "update", byEmail: email, summary: `ปิดงาน PM — ผลตรวจ: ${overall}${incompleteReason ? " (ตรวจไม่ครบ)" : ""}` });
    revalidatePath("/pm");
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true, overall };
  } catch (e) {
    if (e instanceof PmCloseBlocked) return { success: false, error: e.message, missingIds: e.missingIds, noteIds: e.noteIds };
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
  templateId?: number | null;
  excludeTemplateItemIds?: number[];
  extraLabels?: string[];
  checklistLabels?: string[];
  assets: { assetId: number; deviceName: string; location?: string | null }[];
}): Promise<ActionResult & { created?: number }> {
  try {
    const { email } = await requireCap("pm:create");
    if (!PM_TYPE_MAP[input.deviceType]) return { success: false, error: "ประเภทงาน PM ไม่ถูกต้อง" };
    if (!input.title?.trim()) return { success: false, error: "กรุณาระบุชื่อรอบ PM" };
    if (!input.assets?.length) return { success: false, error: "กรุณาเลือกอย่างน้อย 1 เครื่อง" };
    if (!input.assignedToId) return { success: false, error: "กรุณาเลือกผู้รับผิดชอบ" };
    if (!input.scheduledDate) return { success: false, error: "กรุณาระบุวันที่ทำ PM" };
    const built = await buildChecklistRows(input);
    if ("error" in built) return { success: false, error: built.error };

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
      templateId: built.templateId,
      templateVersion: built.templateVersion,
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
      const checklist = created.flatMap((t) => built.rows.map((r, i) => ({ ...r, scheduleId: t.id, sortOrder: i })));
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

// ───────── สร้างรอบถัดไป (ADR 0024) ─────────

export type PmCopyRef = { kind: "schedule" | "batch"; id: number };

type CopyTask = {
  key: number;
  deviceType: PmDeviceType;
  categoryCode: string | null;
  deviceName: string;
  location: string | null;
  assetId: number | null;
  assetStatus: string | null;
  assignedToId: number | null;
  templateId: number | null;
  items: { kind: string; label: string; unit: string | null; minValue: number | null; maxValue: number | null; required: boolean; ruleKey: string | null }[];
};

type CopyContext = {
  isBatch: boolean;
  title: string;
  deviceType: PmDeviceType;
  categoryCode: string | null;
  departmentId: number | null;
  assignedToId: number | null;
  notes: string | null;
  sourceRef: string;
  sourceDue: Date;
  tasks: CopyTask[];
};

async function loadCopyContext(ref: PmCopyRef): Promise<CopyContext | null> {
  const taskInclude = {
    asset: { select: { status: true } },
    checklistItems: { orderBy: { sortOrder: "asc" as const } },
  };
  const mapTask = (t: {
    id: number; deviceType: PmDeviceType; categoryCode: string | null; deviceName: string; location: string | null; assetId: number | null;
    assignedToId: number | null; templateId: number | null; asset: { status: string } | null;
    checklistItems: { kind: string; label: string; unit: string | null; minValue: Prisma.Decimal | null; maxValue: Prisma.Decimal | null; required: boolean; ruleKey: string | null }[];
  }): CopyTask => ({
    key: t.id,
    deviceType: t.deviceType,
    categoryCode: t.categoryCode,
    deviceName: t.deviceName,
    location: t.location,
    assetId: t.assetId,
    assetStatus: t.asset?.status ?? null,
    assignedToId: t.assignedToId,
    templateId: t.templateId,
    items: t.checklistItems.map((i) => ({
      kind: i.kind,
      label: i.label,
      unit: i.unit,
      minValue: i.minValue == null ? null : Number(i.minValue),
      maxValue: i.maxValue == null ? null : Number(i.maxValue),
      required: i.required,
      ruleKey: i.ruleKey,
    })),
  });

  if (ref.kind === "batch") {
    const b = await prisma.pmBatch.findFirst({
      where: { id: ref.id, deletedAt: null },
      include: { tasks: { where: { deletedAt: null }, orderBy: { id: "asc" }, include: taskInclude } },
    });
    if (!b || b.tasks.length === 0) return null;
    return {
      isBatch: true, title: b.title, deviceType: b.deviceType, categoryCode: b.categoryCode, departmentId: b.departmentId,
      assignedToId: b.assignedToId, notes: b.notes, sourceRef: b.batchNo, sourceDue: b.scheduledDate, tasks: b.tasks.map(mapTask),
    };
  }
  const t = await prisma.pmSchedule.findFirst({ where: { id: ref.id, deletedAt: null }, include: taskInclude });
  if (!t) return null;
  return {
    isBatch: false, title: t.deviceName, deviceType: t.deviceType, categoryCode: t.categoryCode, departmentId: null,
    assignedToId: t.assignedToId, notes: t.notes, sourceRef: t.pmNo, sourceDue: t.dueDate, tasks: [mapTask(t)],
  };
}

type TplWithItems = Prisma.PmChecklistTemplateGetPayload<{ include: { items: true } }>;

/** ข้อตรวจของงานรอบใหม่: แม่แบบยังใช้งานอยู่ = เวอร์ชันล่าสุด (+ข้อที่เพิ่มเองรอบก่อนติดไปด้วย) · ไม่มี/ปิดแล้ว = คัดลอกข้อของรอบเดิม */
async function rowsForCopy(task: CopyTask, tplCache: Map<number, TplWithItems | null>) {
  if (task.templateId != null) {
    if (!tplCache.has(task.templateId)) {
      const tpl = await prisma.pmChecklistTemplate.findUnique({ where: { id: task.templateId }, include: { items: { orderBy: { sortOrder: "asc" } } } });
      tplCache.set(task.templateId, tpl);
    }
    const tpl = tplCache.get(task.templateId);
    if (tpl && tpl.isActive) {
      const tplLabels = new Set(tpl.items.map((i) => i.label));
      const extras = task.items.filter((i) => i.kind === "passfail" && !tplLabels.has(i.label)).map((i) => i.label);
      const rows = templateItemsToRows(
        tpl.items.map((i) => ({
          id: i.id, kind: i.kind as PmItemKindValue, label: i.label, unit: i.unit,
          minValue: i.minValue == null ? null : Number(i.minValue), maxValue: i.maxValue == null ? null : Number(i.maxValue), required: i.required, ruleKey: i.ruleKey,
        })),
        { extraLabels: extras }
      );
      return { rows: rows as NewChecklistRow[], templateId: tpl.id as number | null, templateVersion: tpl.version as number | null };
    }
  }
  return {
    rows: task.items.map((i) => ({ ...i, kind: i.kind as PmItemKindValue })) as NewChecklistRow[],
    templateId: null as number | null,
    templateVersion: null as number | null,
  };
}

async function planCopy(ctx: CopyContext) {
  const assetIds = ctx.tasks.map((t) => t.assetId).filter((x): x is number => x != null);
  const open = assetIds.length
    ? await prisma.pmSchedule.findMany({ where: { assetId: { in: assetIds }, status: { not: "done" }, deletedAt: null }, select: { assetId: true, pmNo: true } })
    : [];
  const openByAsset = new Map(open.map((o) => [o.assetId as number, o.pmNo]));
  const plan = planPmCopy(ctx.tasks, openByAsset);
  return { create: plan.create.map((c) => ctx.tasks.find((t) => t.key === c.key)!), skipped: plan.skipped };
}

/** ตัวอย่างก่อนสร้างรอบถัดไป — จะสร้างกี่งาน/ข้ามเครื่องไหนเพราะอะไร + วันที่แนะนำตามรอบของแม่แบบ (ไม่เขียนอะไรเลย) */
export async function previewPmCopy(ref: PmCopyRef): Promise<
  ActionResult & { title?: string; sourceRef?: string; isBatch?: boolean; suggestedDate?: string; sourceDate?: string; stepLabel?: string; fiscalYear?: number; willCreate?: string[]; skipped?: CopySkip[]; templateNote?: string }
> {
  try {
    await requireCap("pm:create");
    const ctx = await loadCopyContext(ref);
    if (!ctx) return { success: false, error: "ไม่พบงาน/รอบ PM ที่จะคัดลอก" };
    const plan = await planCopy(ctx);
    const tplIds = [...new Set(ctx.tasks.map((t) => t.templateId).filter((x): x is number => x != null))];
    const tpls = tplIds.length ? await prisma.pmChecklistTemplate.findMany({ where: { id: { in: tplIds } }, select: { code: true, cycle: true, isActive: true } }) : [];
    const first = tpls[0];
    const suggestedDate = suggestNextDate(ctx.sourceDue, first?.cycle);
    const templateNote = !first
      ? "ใช้รายการตรวจชุดเดียวกับรอบเดิม (ไม่ได้สร้างจากแม่แบบ)"
      : first.isActive
        ? `ใช้แม่แบบ ${first.code} เวอร์ชันล่าสุด (ข้อที่เพิ่มเองรอบก่อนจะติดไปด้วย)`
        : `แม่แบบ ${first.code} ถูกปิดใช้งานแล้ว — ใช้รายการตรวจชุดเดียวกับรอบเดิม`;
    return {
      success: true, title: ctx.title, sourceRef: ctx.sourceRef, isBatch: ctx.isBatch, suggestedDate,
      // วันของรอบเดิม (คอลัมน์ @db.Date = เที่ยงคืน UTC ของวันนั้น) และระยะห่างถึงวันที่แนะนำ — หน้าต่างแสดงคู่กันให้เห็นว่าเลื่อนไปเท่าไร
      sourceDate: ctx.sourceDue.toISOString().slice(0, 10), stepLabel: cycleStepLabel(first?.cycle),
      fiscalYear: currentFiscalYearBE(parseDateInput(suggestedDate) ?? new Date()),
      willCreate: plan.create.map((t) => t.deviceName), skipped: plan.skipped, templateNote,
    };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** สร้างรอบถัดไป: คัดลอกเครื่อง/ผู้รับผิดชอบ/ชนิดจากรอบเดิม ตั้งวันที่ใหม่ ใช้ข้อตรวจตาม previewPmCopy — กติกาข้ามตรงกับตัวอย่างเสมอ (planCopy ตัวเดียวกัน) */
export async function copyPmRound(ref: PmCopyRef, input: { dueDate: string; fiscalYear?: number }): Promise<ActionResult & { created?: number; skipped?: CopySkip[]; batchNo?: string }> {
  try {
    const { email } = await requireCap("pm:create");
    const due = parseDateInput(input.dueDate);
    if (!due) return { success: false, error: "กรุณาระบุวันที่กำหนดของรอบใหม่" };
    const ctx = await loadCopyContext(ref);
    if (!ctx) return { success: false, error: "ไม่พบงาน/รอบ PM ที่จะคัดลอก" };
    const plan = await planCopy(ctx);
    if (plan.create.length === 0) return { success: false, error: "ไม่มีงานที่สร้างได้ — ทุกเครื่องถูกข้าม", skipped: plan.skipped };
    const fiscalYear = input.fiscalYear && input.fiscalYear >= 2500 && input.fiscalYear <= 2700 ? input.fiscalYear : currentFiscalYearBE(due);

    const tplCache = new Map<number, TplWithItems | null>();
    const built = [] as { task: CopyTask; rows: NewChecklistRow[]; templateId: number | null; templateVersion: number | null }[];
    for (const t of plan.create) built.push({ task: t, ...(await rowsForCopy(t, tplCache)) });

    let batchNo: string | null = null;
    for (let attempt = 0; ; attempt++) {
      try {
        const pmSeqBase = await maxPmSeq();
        batchNo = ctx.isBatch ? batchNoOf((await maxBatchSeq()) + 1) : null;
        await prisma.$transaction(
          async (tx) => {
            const batch = ctx.isBatch
              ? await tx.pmBatch.create({
                  data: {
                    batchNo: batchNo!, title: ctx.title, deviceType: ctx.deviceType, categoryCode: ctx.categoryCode, departmentId: ctx.departmentId,
                    assignedToId: ctx.assignedToId, scheduledDate: due, fiscalYear, notes: ctx.notes,
                  },
                })
              : null;
            const taskData = built.map((b, i) => ({
              pmNo: pmNoOf(pmSeqBase + i + 1),
              batchId: batch?.id ?? null,
              deviceType: b.task.deviceType,
              categoryCode: b.task.categoryCode,
              deviceName: b.task.deviceName,
              location: b.task.location,
              assignedToId: b.task.assignedToId,
              dueDate: due,
              notes: null,
              assetId: b.task.assetId,
              templateId: b.templateId,
              templateVersion: b.templateVersion,
            }));
            await tx.pmSchedule.createMany({ data: taskData });
            const created = await tx.pmSchedule.findMany({ where: { pmNo: { in: taskData.map((t) => t.pmNo) } }, select: { id: true, pmNo: true } });
            const idByPmNo = new Map(created.map((c) => [c.pmNo, c.id]));
            const items = built.flatMap((b, i) => b.rows.map((r, idx) => ({ ...r, scheduleId: idByPmNo.get(taskData[i].pmNo)!, sortOrder: idx })));
            if (items.length) await tx.pmChecklistItem.createMany({ data: items });
          },
          { timeout: 30000 }
        );
        break;
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue; // เลข PM/รอบชน (สองคนกดพร้อมกัน) → คำนวณเลขใหม่แล้วลองอีก
        throw e;
      }
    }

    await logAudit({
      entity: ctx.isBatch ? "pm_batch" : "pm_schedule",
      entityRef: batchNo ?? ctx.sourceRef,
      action: "create",
      byEmail: email,
      summary: `สร้างรอบถัดไปจาก ${ctx.sourceRef}: ${ctx.title} (${built.length} งาน${plan.skipped.length ? `, ข้าม ${plan.skipped.length}` : ""})`,
    });
    revalidatePath("/pm");
    return { success: true, created: built.length, skipped: plan.skipped, batchNo: batchNo ?? undefined };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
