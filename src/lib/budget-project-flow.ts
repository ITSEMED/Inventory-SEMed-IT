import type { BudgetDocStatus } from "@prisma/client";

/**
 * ตรรกะขั้นตอนเอกสารของโครงการ — pure ไม่มี Prisma/IO
 *
 * คู่ขนานกับ `procurement-flow.ts` และยึดหลักเดียวกันเป๊ะ: **ไม่เขียนทับเวลาที่เคยประทับไว้**
 * ย้อนสถานะกลับไปกลับมาต้องไม่ลบประวัติว่าใครเคยจัดทำ/ตรวจสอบไว้เมื่อไหร่ — เหตุการณ์นั้นเกิดไปแล้ว
 * การกดปุ่มตีกลับไม่ได้ทำให้มันไม่เคยเกิด
 *
 * (เขียนแยกจาก procurementStamp เพราะคนละ enum คนละชุดคอลัมน์ ใช้ซ้ำตรง ๆ ไม่ได้ — แต่กฎเดียวกัน)
 */

export type ProjectStampable = {
  preparedAt?: Date | null;
  reviewedAt?: Date | null;
  approvedAt?: Date | null;
};

export function projectStamp(
  next: BudgetDocStatus,
  existing: ProjectStampable,
  now: Date,
  byEmail: string | null,
): Record<string, unknown> {
  if (next === "submitted" && !existing.preparedAt) return { preparedAt: now, preparedByEmail: byEmail };
  if (next === "reviewing" && !existing.reviewedAt) return { reviewedAt: now, reviewedByEmail: byEmail };
  if (next === "approved" && !existing.approvedAt) return { approvedAt: now, approvedByEmail: byEmail };
  return {};
}

/**
 * แผนที่อนุมัติแล้ว = ล็อก แก้ตรง ๆ ไม่ได้ ต้องยื่นคำขอแก้ไขก่อน
 * (คนที่มีสิทธิ์ budget:approve ยังแก้ได้ — เท่ากับเปิดแผนกลับไปแก้เอง แบบเดียวกับ assertPlanEditable
 * ของแผนงบรายปีใน actions/budget.ts)
 */
export function isProjectLocked(docStatus: BudgetDocStatus): boolean {
  return docStatus === "approved";
}

export const PROJECT_DOC_STEPS: { key: BudgetDocStatus; label: string }[] = [
  { key: "draft", label: "ร่าง" },
  { key: "submitted", label: "จัดทำ" },
  { key: "reviewing", label: "ตรวจสอบ" },
  { key: "approved", label: "อนุมัติ" },
];

const STEP_INDEX: Record<BudgetDocStatus, number> = { draft: 0, submitted: 1, reviewing: 2, approved: 3 };

/**
 * เดินหน้าได้ทีละขั้นเท่านั้น แต่ถอยกลับได้อิสระ (ตีกลับไปขั้นไหนก็ได้)
 *
 * ถ้าไม่คุม จะกระโดด draft → reviewing ได้ แล้ว projectStamp จะประทับ reviewedBy/reviewedAt
 * ลงเอกสารที่ไม่เคยผ่านการจัดทำ — และเพราะ stamp ไม่เขียนทับของเดิม ชื่อผู้ตรวจปลอมนั้นจะติดถาวร
 * ลบไม่ได้อีกเลย (จุดที่ทำให้ audit trail เชื่อถือไม่ได้ทั้งใบ)
 */
export function canTransitionTo(current: BudgetDocStatus, next: BudgetDocStatus): boolean {
  if (current === next) return true;
  const delta = STEP_INDEX[next] - STEP_INDEX[current];
  return delta < 0 || delta === 1;
}

export type DocStepState = "done" | "active" | "todo";
export type DocStep = { key: BudgetDocStatus; label: string; state: DocStepState };

/** ขั้นที่ผ่านแล้ว = done · ขั้นปัจจุบัน = active · ที่เหลือ = todo (โมเดลเดียวกับ buildProcSteps) */
export function buildProjectDocSteps(docStatus: BudgetDocStatus): DocStep[] {
  const at = STEP_INDEX[docStatus];
  return PROJECT_DOC_STEPS.map((s, i) => ({
    ...s,
    state: i < at ? "done" : i === at ? "active" : "todo",
  }));
}

/**
 * ใครกดช่อง Actual ได้บ้าง — ผู้รับผิดชอบกิจกรรม (P.I.C) ต้องกรอกผลงานตัวเองได้ แม้ไม่มีสิทธิ์
 * budget:write (ไม่งั้นต้องวิ่งไปขอ IT กรอกให้ทุกสัปดาห์ ซึ่งไม่มีใครทำจริง)
 *
 * แต่ถ้าแผนถูกล็อก (อนุมัติแล้ว) ต้องมีสิทธิ์อนุมัติเท่านั้น — กันคนแก้ผลงานย้อนหลังในเอกสารที่ปิดแล้ว
 */
export function canMarkActual(input: {
  docStatus: BudgetDocStatus;
  operatorEmail: string | null;
  activityPicEmail: string | null;
  projectPicEmail: string | null;
  hasWriteCap: boolean;
  hasApproveCap: boolean;
}): boolean {
  if (isProjectLocked(input.docStatus)) return input.hasApproveCap;
  if (input.hasWriteCap) return true;
  const email = input.operatorEmail?.toLowerCase() ?? null;
  if (!email) return false;
  return email === input.activityPicEmail?.toLowerCase() || email === input.projectPicEmail?.toLowerCase();
}
