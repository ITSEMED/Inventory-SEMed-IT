"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { isPeriodInFuture, type KpiCadence } from "@/lib/kpi/definitions";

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
      select: { cadence: true, deletedAt: true, autoSourceKey: true },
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
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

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
      summary: `ล็อกงวด ${input.periodYear}-${input.periodMonth} · ค่าที่รายงาน ${input.snapshot.value ?? "—"}`,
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
      summary: `ปลดล็อกงวด ${input.periodYear}-${input.periodMonth} · เหตุผล: ${reason}`,
      byEmail: op.email,
    });
    revalidatePath("/kpi");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ปลดล็อกไม่สำเร็จ" };
  }
}

/** แก้นิยาม KPI (ข้อความหัวใบ/เป้าหมาย/ช่วงที่ใช้งาน) — แอดมินเท่านั้น เพราะกระทบบันทึก ISO ย้อนหลัง */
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
  try {
    const { id, ...data } = input;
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
