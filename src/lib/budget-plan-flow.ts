import type { BudgetDocStatus } from "@prisma/client";
import { canTransitionTo, PROJECT_DOC_STEPS, buildProjectDocSteps } from "./budget-project-flow";

/**
 * ตรรกะขั้นตอนเอกสารของแผนงบประมาณรายปี — pure ไม่มี Prisma/IO
 *
 * มิเรอร์ `budget-project-flow.ts` ทุกประการ (คนละ Prisma model แต่ใช้ enum `BudgetDocStatus`
 * เดียวกัน ขั้นตอน 4 ขั้นเดียวกันเป๊ะ) — `canTransitionTo`/`PROJECT_DOC_STEPS`/`buildProjectDocSteps`
 * ไม่มีอะไรเฉพาะโครงการเลยจริง ๆ (แค่ผูก generic กับ `BudgetDocStatus`) จึง import กลับมาใช้ตรง ๆ
 * แทนการก็อปโค้ดซ้ำ — มีแค่ `planStamp()`/`isPlanLocked()` ที่แยกเพราะชื่อ field คนละชุด
 * (preparedByEmail ฯลฯ อยู่บน BudgetPlan ไม่ใช่ BudgetProject)
 *
 * แก้ S4 (wayfinder ticket #13): เดิม `setBudgetPlanStatus` เขียน
 * `approvedByEmail: null, approvedAt: null` ทุกครั้งที่ตีกลับสถานะไม่ใช่ approved — ล้างประวัติ
 * "ใครอนุมัติงบปีนี้ เมื่อไหร่" ทิ้งถาวร ขัดกับกฎเดียวกับที่ `projectStamp()` ใช้อยู่แล้ว
 */

export type PlanStampable = {
  preparedAt?: Date | null;
  reviewedAt?: Date | null;
  approvedAt?: Date | null;
};

export function planStamp(
  next: BudgetDocStatus,
  existing: PlanStampable,
  now: Date,
  byEmail: string | null,
): Record<string, unknown> {
  if (next === "submitted" && !existing.preparedAt) return { preparedAt: now, preparedByEmail: byEmail };
  if (next === "reviewing" && !existing.reviewedAt) return { reviewedAt: now, reviewedByEmail: byEmail };
  if (next === "approved" && !existing.approvedAt) return { approvedAt: now, approvedByEmail: byEmail };
  return {};
}

/** แผนที่อนุมัติแล้ว = ล็อก แก้ตรง ๆ ไม่ได้ ต้องยื่นคำขอแก้ไขก่อน (เหมือน isProjectLocked) */
export function isPlanLocked(status: BudgetDocStatus): boolean {
  return status === "approved";
}

export { canTransitionTo, PROJECT_DOC_STEPS as PLAN_DOC_STEPS, buildProjectDocSteps as buildPlanDocSteps };
