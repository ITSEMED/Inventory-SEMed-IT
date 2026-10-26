import type { AccessApproverKind, AccessRequestKind, AccessRequestStatus, AccessStepDecision, AccessStepMode } from "@prisma/client";
import { todayISOInThailand } from "@/lib/utils";

/**
 * ป้ายและสีของสถานะคำขอสิทธิ์ + รูปแถวของหน้ารายการ — แหล่งเดียวของหน้า /access-requests ทั้งชุด
 * (รายการ, รอฉันอนุมัติ, รายละเอียด) ไฟล์ธรรมดา ไม่มี "use client"/"server-only" ใช้ได้ทั้งสองฝั่ง
 */
export const ACCESS_STATUS_LABEL: Record<AccessRequestStatus, string> = {
  draft: "ร่าง", pending: "รออนุมัติ", rejected: "ไม่อนุมัติ", approved: "อนุมัติแล้ว",
  provisioning: "IT กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิกแล้ว",
};

/** สีสถานะของธีม nx — ใช้ได้เฉพาะใน `.nasx` (ค่าเป็นตัวแปร `--nx-*`) และต้องมีข้อความกำกับเสมอ */
export const ACCESS_STATUS_TONE: Record<AccessRequestStatus, string> = {
  draft: "var(--nx-muted)", pending: "var(--nx-info)", rejected: "var(--nx-crit)", approved: "var(--nx-warn)",
  provisioning: "var(--nx-warn)", completed: "var(--nx-ok)", cancelled: "var(--nx-muted)",
};

export const ACCESS_KIND_SHORT: Record<AccessRequestKind, string> = { grant: "ขอสิทธิ์", modify: "แก้ไขสิทธิ์", revoke: "ยกเลิกสิทธิ์" };

/** อนุมัติครบทุกขั้นแล้ว งานอยู่ที่ IT (approved = ครบแล้วแต่ยังไม่มีใครเริ่มเช็คลิสต์) */
export function isAccessWithIt(status: AccessRequestStatus): boolean {
  return status === "approved" || status === "provisioning";
}

export function isAccessOpen(status: AccessRequestStatus): boolean {
  return status === "pending" || isAccessWithIt(status);
}

export type AccessListRow = {
  id: number;
  requestNo: string;
  kind: AccessRequestKind;
  status: AccessRequestStatus;
  fullName: string;
  departmentName: string | null;
  /** วันที่ยื่นตามเวลาไทย (YYYY-MM-DD) — ใช้ทั้งแสดงผลและนับวันที่ค้าง */
  createdKey: string;
  createdAt: string;
  /** รหัสย่อของระบบที่ขอ (ตัวพิมพ์ใหญ่) และชื่อเต็มสำหรับ title */
  systemCodes: string[];
  systemLabels: string[];
  steps: AccessStepDecision[];
  /** ขั้นที่รออยู่ (เฉพาะใบที่ยังรออนุมัติ) — waitFor = ชื่อคนที่ใบรออยู่ ถ้าระบุตัวไม่ได้ใช้ชื่อขั้นแทน */
  current: { stepNo: number; label: string; mode: AccessStepMode; waitFor: string; headMissing: boolean } | null;
  rejected: { stepNo: number; by: string | null; note: string | null } | null;
  tasksDone: number;
  tasksTotal: number;
  noticeAt: string | null;
  /** ย้ายไปเป็นคำร้อง IT แล้ว (ยื่นผิดช่อง) — status เป็น cancelled แต่ป้ายแสดง "ย้ายไปคำร้อง IT" */
  moved: boolean;
};

type RowSource = {
  id: number; requestNo: string; kind: AccessRequestKind; status: AccessRequestStatus;
  firstName: string; lastName: string; departmentName: string | null; departmentId: number | null;
  supervisorEmployeeId: number | null; createdAt: Date; noticeIssuedAt: Date | null;
  department: { name: string } | null;
  systems: { labelSnapshot: string; option: { code: string; isOther: boolean } }[];
  steps: { stepNo: number; label: string; decision: AccessStepDecision; mode: AccessStepMode; approverKind: AccessApproverKind; printedName: string | null; decidedByName: string | null; note: string | null }[];
  tasks: { doneAt: Date | null }[];
  movedToRequestId: number | null;
};

/**
 * แปลงแถวจากฐานข้อมูลเป็นแถวของหน้ารายการ — คืนเฉพาะข้อความ/ตัวเลข (ผ่าน unstable_cache ได้)
 * `deptHead` = แผนก → หัวหน้าแผนก ใช้บอกว่าขั้น "หัวหน้าแผนก" ของใบนี้ยังไม่มีคนให้ส่งหา
 * (กติกาเดียวกับ resolveStepApproverTarget: ผู้บังคับบัญชาที่ระบุในใบมาก่อน แล้วค่อยหัวหน้าแผนก)
 * `waitNames` = id คำขอ → ชื่อคนที่ใบรออยู่ (loadWaitNames ใน access-request-wait-names.ts) ไม่มี = ใช้ชื่อขั้นแทน
 */
export function toAccessListRow(r: RowSource, deptHead: Map<number, number | null>, waitNames: Map<number, string>): AccessListRow {
  const steps = [...r.steps].sort((a, b) => a.stepNo - b.stepNo);
  const cur = r.status === "pending" ? steps.find((s) => s.decision === "pending") : undefined;
  const rej = steps.find((s) => s.decision === "rejected");
  const headMissing = !!cur && cur.approverKind === "department_head"
    && !(r.supervisorEmployeeId ?? (r.departmentId != null ? deptHead.get(r.departmentId) : null));
  return {
    id: r.id,
    requestNo: r.requestNo,
    kind: r.kind,
    status: r.status,
    fullName: `${r.firstName} ${r.lastName}`.trim(),
    departmentName: r.department?.name ?? r.departmentName,
    createdKey: todayISOInThailand(r.createdAt),
    createdAt: r.createdAt.toISOString(),
    systemCodes: r.systems.map((s) => (s.option.isOther ? "อื่นๆ" : s.option.code.toUpperCase())),
    systemLabels: r.systems.map((s) => s.labelSnapshot),
    steps: steps.map((s) => s.decision),
    current: cur ? { stepNo: cur.stepNo, label: cur.label, mode: cur.mode, waitFor: waitNames.get(r.id) ?? cur.printedName ?? cur.label, headMissing } : null,
    rejected: rej ? { stepNo: rej.stepNo, by: rej.decidedByName, note: rej.note } : null,
    tasksDone: r.tasks.filter((t) => t.doneAt != null).length,
    tasksTotal: r.tasks.length,
    noticeAt: r.noticeIssuedAt ? r.noticeIssuedAt.toISOString() : null,
    moved: r.movedToRequestId != null,
  };
}

/** ฟิลด์ที่ toAccessListRow ต้องใช้ — ใช้เป็น `select` ของ prisma.accessRequest.findMany */
export const ACCESS_LIST_SELECT = {
  id: true, requestNo: true, kind: true, status: true, firstName: true, lastName: true,
  departmentName: true, departmentId: true, supervisorEmployeeId: true, createdAt: true, noticeIssuedAt: true,
  department: { select: { name: true } },
  systems: { select: { labelSnapshot: true, option: { select: { code: true, isOther: true } } } },
  steps: { select: { stepNo: true, label: true, decision: true, mode: true, approverKind: true, printedName: true, decidedByName: true, note: true, capability: true, appUserId: true, employeeId: true } },
  tasks: { select: { doneAt: true } },
  movedToRequestId: true,
} as const;

/** ขั้นที่ใบกำลังรออยู่ (สำหรับส่งเข้า loadWaitNames) — null = ไม่ใช่ใบที่รออนุมัติ */
export function currentWaitStep<S extends { stepNo: number; decision: AccessStepDecision }>(r: { status: AccessRequestStatus; steps: S[] }): S | null {
  if (r.status !== "pending") return null;
  return [...r.steps].sort((a, b) => a.stepNo - b.stepNo).find((s) => s.decision === "pending") ?? null;
}

/** จำนวนวันระหว่างวันที่สองค่า (YYYY-MM-DD) — a − b */
export function dayKeyDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}
