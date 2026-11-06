"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { isPeriodInFuture, type KpiCadence } from "@/lib/kpi/definitions";
import { periodLabelTh } from "@/lib/logs-display.pure";

type ActionResult = { success: boolean; error?: string };

/**
 * บันทึกผล KPI รายงวด
 *
 * ทุก action ในไฟล์นี้มี guard เสมอ (`requireCap`) — ไฟล์ "use server" ทุก export คือ RPC endpoint
 * ที่เบราว์เซอร์เรียกตรงได้ ถ้าไม่มี guard = ใครก็แก้ตัวเลข KPI ได้ (มีเทสต์ ui-conventions คุมอยู่)
 */

/** งวดที่ถูกล็อกแล้วห้ามแก้ — ยกเว้นแอดมินที่ปลดล็อกก่อน */
async function assertUnlocked(metricId: number, periodYear: number, periodMonth: number) {
  const lock = await prisma.kpiPeriodLock.findUnique({
    where: { metricId_periodYear_periodMonth: { metricId, periodYear, periodMonth } },
  });
  if (lock && !lock.unlockedAt) {
    throw new Error("งวดนี้ส่งรายงานแล้วและถูกล็อกไว้ — ให้แอดมินปลดล็อกก่อนจึงจะแก้ได้");
  }
}

/** งวดอนาคตกรอกไม่ได้ — กันพิมพ์ผิดช่องเดือนในตารางที่กว้าง 12 คอลัมน์ */
function assertNotFuture(cadence: KpiCadence, periodYear: number, periodMonth: number) {
  if (isPeriodInFuture({ year: periodYear, month: periodMonth }, cadence, new Date())) {
    throw new Error("ยังไม่ถึงงวดนี้ กรอกล่วงหน้าไม่ได้");
  }
}

export async function saveKpiEntry(input: {
  metricId: number;
  periodYear: number;
  periodMonth: number;
  inputKey: string;
  /** null = ล้างค่าที่เคยกรอกไว้ (ต่างจาก 0 ที่แปลว่า "มีค่าและเป็นศูนย์จริง") */
  value: number | null;
}): Promise<ActionResult> {
  const op = await requireCap("kpi:update");
  try {
    const metric = await prisma.kpiMetric.findUnique({
      where: { id: input.metricId },
      select: { name: true, cadence: true, deletedAt: true, autoSourceKey: true, inputs: { select: { key: true, label: true } } },
    });
    if (!metric || metric.deletedAt) return { success: false, error: "ไม่พบ KPI นี้" };
    // KPI ที่คำนวณอัตโนมัติ ห้ามกรอกมือทับ — computePeriod จะเมินค่าที่กรอกไว้อยู่ดี (ชนะโดยสูตร
    // อัตโนมัติเสมอสำหรับงวดที่ไม่ได้ล็อก) การปล่อยให้กรอกได้จะทำให้กด "บันทึกสำเร็จ" แต่ตัวเลขที่
    // เห็นจริงไม่เปลี่ยนตาม ซึ่งสร้างความสับสนโดยไม่จำเป็น
    if (metric.autoSourceKey) {
      return { success: false, error: "KPI ข้อนี้คำนวณอัตโนมัติจากระบบ กรอกมือทับไม่ได้" };
    }
    assertNotFuture(metric.cadence, input.periodYear, input.periodMonth);
    await assertUnlocked(input.metricId, input.periodYear, input.periodMonth);

    const where = {
      metricId_periodYear_periodMonth_inputKey: {
        metricId: input.metricId,
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        inputKey: input.inputKey,
      },
    };
    // ค่าเดิมก่อนเขียน — ใส่ในแถว audit ให้ย้อนดูได้ว่าใครเปลี่ยนจากอะไรเป็นอะไร (ตัวเลขนี้คือหลักฐานของใบ ISO)
    const before = await prisma.kpiEntry.findUnique({ where, select: { valueNum: true } });
    if (input.value === null) {
      await prisma.kpiEntry.deleteMany({
        where: {
          metricId: input.metricId,
          periodYear: input.periodYear,
          periodMonth: input.periodMonth,
          inputKey: input.inputKey,
        },
      });
    } else {
      await prisma.kpiEntry.upsert({
        where,
        create: { ...where.metricId_periodYear_periodMonth_inputKey, valueNum: input.value, updatedByEmail: op.email },
        update: { valueNum: input.value, updatedByEmail: op.email },
      });
    }
    const oldText = before ? String(Number(before.valueNum)) : "ว่าง";
    const newText = input.value === null ? "ว่าง (ล้างค่า)" : String(input.value);
    if (oldText !== newText) {
      await logAudit({
        entity: "kpi",
        entityId: input.metricId,
        entityRef: `${input.periodYear}-${input.periodMonth}`,
        action: "update",
        summary: `กรอกผล ${metric.name} งวด ${periodLabelTh(input.periodYear, input.periodMonth)} · ช่อง “${metric.inputs.find((i) => i.key === input.inputKey)?.label ?? input.inputKey}”: ${oldText} → ${newText}`,
        byEmail: op.email,
      });
    }
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

const NOTE_FIELD_LABELS = [
  ["verifierName", "ผู้ตรวจสอบ"], ["reasonNotMet", "สาเหตุที่ไม่ถึงเป้า"], ["rootCause", "สาเหตุราก"], ["correctiveAction", "การแก้ไข"],
  ["owner", "ผู้รับผิดชอบ"], ["dueDate", "กำหนดเสร็จ"], ["fixStatus", "สถานะการแก้ไข"], ["remark", "หมายเหตุ"],
] as const;

export async function saveKpiNote(input: {
  metricId: number;
  periodYear: number;
  periodMonth: number;
  verifierName?: string | null;
  reasonNotMet?: string | null;
  rootCause?: string | null;
  correctiveAction?: string | null;
  owner?: string | null;
  dueDate?: string | null;
  fixStatus?: string | null;
  remark?: string | null;
}): Promise<ActionResult> {
  const op = await requireCap("kpi:update");
  try {
    await assertUnlocked(input.metricId, input.periodYear, input.periodMonth);
    const key = { metricId: input.metricId, periodYear: input.periodYear, periodMonth: input.periodMonth };
    const [metric, old] = await Promise.all([
      prisma.kpiMetric.findUnique({ where: { id: input.metricId }, select: { name: true } }),
      prisma.kpiPeriodNote.findUnique({ where: { metricId_periodYear_periodMonth: key } }),
    ]);
    const data = {
      verifierName: input.verifierName?.trim() || null,
      reasonNotMet: input.reasonNotMet?.trim() || null,
      rootCause: input.rootCause?.trim() || null,
      correctiveAction: input.correctiveAction?.trim() || null,
      owner: input.owner?.trim() || null,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      fixStatus: input.fixStatus?.trim() || null,
      remark: input.remark?.trim() || null,
      updatedByEmail: op.email,
    };
    await prisma.kpiPeriodNote.upsert({
      where: {
        metricId_periodYear_periodMonth: {
          metricId: input.metricId,
          periodYear: input.periodYear,
          periodMonth: input.periodMonth,
        },
      },
      create: {
        metricId: input.metricId,
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        ...data,
      },
      update: data,
    });
    // บอกว่าแก้ช่องไหน (ไม่ใส่เนื้อหา — ข้อความยาวและอาจมีข้อมูลภายใน ดูเนื้อหาเต็มได้ที่ใบ KPI) · ไม่เปลี่ยนอะไร = ไม่ลง
    const dueOld = old?.dueDate ? old.dueDate.toISOString().slice(0, 10) : null;
    const dueNew = input.dueDate ? new Date(input.dueDate).toISOString().slice(0, 10) : null;
    const changed = NOTE_FIELD_LABELS.filter(([k]) =>
      k === "dueDate" ? dueOld !== dueNew : ((old?.[k] as string | null | undefined) ?? null) !== (data[k] as string | null),
    ).map(([, label]) => label);
    if (changed.length > 0) {
      await logAudit({
        entity: "kpi",
        entityId: input.metricId,
        entityRef: `${input.periodYear}-${input.periodMonth}`,
        action: "update",
        summary: `${old ? "แก้" : "เขียน"}คำอธิบาย ${metric?.name ?? "KPI"} งวด ${input.periodYear}-${input.periodMonth} · ${changed.join(", ")}`,
        byEmail: op.email,
      });
    }
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

/**
 * ล็อกงวด = "ส่งรายงานแล้ว" พร้อมเก็บ snapshot ค่าที่รายงานจริง
 *
 * snapshot มาจากผู้เรียก (หน้าเว็บที่คำนวณด้วย compute.ts แล้ว) ไม่ได้คำนวณซ้ำที่นี่ เพื่อให้ค่าที่
 * ล็อกคือค่าที่คนกดเห็นบนจอตอนนั้นจริง ๆ ไม่ใช่ค่าที่คำนวณใหม่อีกรอบแล้วอาจต่างไปเพราะข้อมูลขยับ
 */
export async function lockKpiPeriod(input: {
  metricId: number;
  periodYear: number;
  periodMonth: number;
  snapshot: { inputs: Record<string, number | null>; value: number | null };
}): Promise<ActionResult> {
  const op = await requireCap("kpi:update");
  try {
    const key = {
      metricId: input.metricId,
      periodYear: input.periodYear,
      periodMonth: input.periodMonth,
    };
    await prisma.kpiPeriodLock.upsert({
      where: { metricId_periodYear_periodMonth: key },
      create: { ...key, snapshotJson: input.snapshot, lockedByEmail: op.email },
      // ล็อกซ้ำหลังปลดล็อก = เก็บ snapshot ใหม่และล้างร่องรอยการปลดล็อกครั้งก่อน
      // (ประวัติการปลดล็อกยังอยู่ใน AuditLog — ตรงนั้นคือหลักฐานที่ลบไม่ได้)
      update: {
        snapshotJson: input.snapshot,
        lockedAt: new Date(),
        lockedByEmail: op.email,
        unlockedAt: null,
        unlockedByEmail: null,
        unlockReason: null,
      },
    });
    await logAudit({
      entity: "kpi",
      entityId: input.metricId,
      entityRef: `${input.periodYear}-${input.periodMonth}`,
      action: "update",
      summary: `ล็อกงวด ${periodLabelTh(input.periodYear, input.periodMonth)} · ค่าที่รายงาน ${input.snapshot.value ?? "—"}`,
      byEmail: op.email,
    });
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ล็อกไม่สำเร็จ" };
  }
}

/** ปลดล็อก — แอดมินเท่านั้น และ**ต้องกรอกเหตุผล** เพราะเป็นการเปิดให้แก้บันทึกที่ส่ง QMR ไปแล้ว */
export async function unlockKpiPeriod(input: {
  metricId: number;
  periodYear: number;
  periodMonth: number;
  reason: string;
}): Promise<ActionResult> {
  const op = await requireCap("kpi:admin");
  const reason = input.reason?.trim();
  if (!reason) return { success: false, error: "ต้องกรอกเหตุผลที่ปลดล็อก" };
  try {
    await prisma.kpiPeriodLock.update({
      where: {
        metricId_periodYear_periodMonth: {
          metricId: input.metricId,
          periodYear: input.periodYear,
          periodMonth: input.periodMonth,
        },
      },
      data: { unlockedAt: new Date(), unlockedByEmail: op.email, unlockReason: reason },
    });
    await logAudit({
      entity: "kpi",
      entityId: input.metricId,
      entityRef: `${input.periodYear}-${input.periodMonth}`,
      action: "update",
      summary: `ปลดล็อกงวด ${periodLabelTh(input.periodYear, input.periodMonth)} · เหตุผล: ${reason}`,
      byEmail: op.email,
    });
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ปลดล็อกไม่สำเร็จ" };
  }
}

/** แก้นิยาม KPI (ข้อความหัวใบ/เป้าหมาย/ช่วงที่ใช้งาน) — แอดมินเท่านั้น เพราะกระทบบันทึก ISO ย้อนหลัง */
const KPI_METRIC_EDITABLE = [
  "name", "objective", "indicator", "formula", "targetText", "targetValue", "verifierName", "approverName", "approverTitle",
  "effectiveFromYear", "effectiveFromMonth", "effectiveToYear", "effectiveToMonth", "onboardingWindowDays",
] as const;

export async function updateKpiMetric(input: {
  id: number;
  name?: string;
  objective?: string | null;
  indicator?: string | null;
  formula?: string | null;
  targetText?: string | null;
  targetValue?: number | null;
  verifierName?: string | null;
  approverName?: string | null;
  approverTitle?: string | null;
  effectiveFromYear?: number | null;
  effectiveFromMonth?: number | null;
  effectiveToYear?: number | null;
  effectiveToMonth?: number | null;
  /** เกณฑ์ "ทันเวลา" ของ M1 เป็นวันทำการ — null = กลับไปใช้ค่าเริ่มต้น 1 วันทำการ */
  onboardingWindowDays?: number | null;
}): Promise<ActionResult> {
  const op = await requireCap("kpi:admin");
  if (input.onboardingWindowDays != null && (!Number.isInteger(input.onboardingWindowDays) || input.onboardingWindowDays < 1)) {
    return { success: false, error: "เกณฑ์วันทำการต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป" };
  }
  // ตรวจช่วงบังคับใช้ฝั่ง server — เดิมส่ง input เข้า Prisma ตรง ๆ: ปีที่พิมพ์เป็น พ.ศ. (2569) บันทึกผ่านแล้ว KPI ข้อนั้น
  // กลายเป็น "ยังไม่บังคับใช้" เงียบ ๆ ทุกงวด · ปีเก็บเป็น ค.ศ. เสมอ (หน้าจอรับ พ.ศ. แล้วแปลงก่อนส่ง)
  const yearOk = (y: number | null | undefined) => y == null || (Number.isInteger(y) && y >= 2020 && y <= 2100);
  const monthOk = (m: number | null | undefined) => m == null || (Number.isInteger(m) && m >= 1 && m <= 12);
  if (!yearOk(input.effectiveFromYear) || !yearOk(input.effectiveToYear)) {
    return { success: false, error: "ปีของช่วงบังคับใช้ต้องอยู่ระหว่าง พ.ศ. 2563–2643" };
  }
  if (!monthOk(input.effectiveFromMonth) || !monthOk(input.effectiveToMonth)) {
    return { success: false, error: "เดือนของช่วงบังคับใช้ต้องเป็น 1–12" };
  }
  if ((input.effectiveFromMonth != null && input.effectiveFromYear == null) || (input.effectiveToMonth != null && input.effectiveToYear == null)) {
    return { success: false, error: "ระบุเดือนแล้วต้องระบุปีด้วย" };
  }
  if (input.effectiveFromYear != null && input.effectiveToYear != null) {
    const from = input.effectiveFromYear * 12 + (input.effectiveFromMonth ?? 1);
    const to = input.effectiveToYear * 12 + (input.effectiveToMonth ?? 12);
    if (from > to) return { success: false, error: "วันเริ่มบังคับใช้ต้องไม่หลังวันสิ้นสุด" };
  }
  if (input.targetValue != null && !Number.isFinite(input.targetValue)) {
    return { success: false, error: "ค่าเป้าหมายต้องเป็นตัวเลข" };
  }
  if (input.name !== undefined && !input.name.trim()) return { success: false, error: "ชื่อ KPI ห้ามว่าง" };
  try {
    const { id } = input;
    // หยิบเฉพาะคอลัมน์ที่อนุญาต — action เป็น endpoint ที่เรียกตรงได้ ชนิดของ TypeScript กันคีย์เกินตอนรันจริงไม่ได้
    const data: Prisma.KpiMetricUpdateInput = {};
    for (const k of KPI_METRIC_EDITABLE) {
      if (input[k] !== undefined) (data as Record<string, unknown>)[k] = input[k];
    }
    await prisma.kpiMetric.update({ where: { id }, data });
    await logAudit({
      entity: "kpi",
      entityId: id,
      action: "update",
      summary: `แก้นิยาม KPI: ${Object.keys(data).join(", ")}`,
      byEmail: op.email,
    });
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

/**
 * แผนกที่ถือว่าเป็น "แผนก IT" สำหรับนับ KPI Y1 (โครงการพัฒนาที่ปิดจบสำเร็จ) — เก็บใน AppSetting
 * เป็น comma-separated department id (`kpi_project_department_ids`) ไม่ตั้งค่า = สูตร Y1 คืน
 * unavailable เสมอ ไม่เดา (ระบบมีทั้งแผนก "สารสนเทศ" และ "เทคโนโลยีสารสนเทศ" ที่ชื่อคล้ายกัน)
 */
export async function saveKpiProjectDepartments(departmentIds: number[]): Promise<ActionResult> {
  const op = await requireCap("kpi:admin");
  try {
    const value = departmentIds.filter((n) => Number.isInteger(n) && n > 0).join(",");
    await prisma.appSetting.upsert({
      where: { key: "kpi_project_department_ids" },
      update: { value: value || null },
      create: { key: "kpi_project_department_ids", value: value || null },
    });
    await logAudit({
      entity: "kpi",
      action: "update",
      summary: `ตั้งค่าแผนก IT สำหรับ KPI Y1: ${value || "(ล้างค่า)"}`,
      byEmail: op.email,
    });
    revalidatePath("/kpi");
    revalidatePath("/kpi/settings");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}
