import "server-only";
import { prisma } from "@/lib/prisma";
import type { AccessApproverKind, UserRole } from "@prisma/client";
import type { DecideActor, DecideStep } from "@/lib/access-request-flow";
import { operatorCaps, type Operator } from "@/lib/actions/_session";

/**
 * ชั้น lookup (มี Prisma/IO) — แปลง `AccessRequestStep` ดิบเป็น `DecideStep` ที่ `canDecideStep()`
 * (pure, access-request-flow.ts) เข้าใจ โดย resolve "เป้าหมายของขั้นนี้" ตามชนิดผู้อนุมัติ
 *
 * department_head: `AccessRequest.supervisorEmployeeId ?? Department.headEmployeeId` — ถ้า resolve
 * ไม่ได้ (ยังไม่ตั้งหัวหน้าแผนก) คืน `approverEmployeeId: null` ซึ่งทำให้ทาง "app" ตัดสินใจไม่ได้เลย
 * (ไม่มีใคร employeeId ตรงกับ null) แต่ทาง "link" ยังออกได้ถ้า allowMagicLink — ตั้งใจให้ค้างแบบ
 * มองเห็นได้ ไม่ reroute ไปหาคนอื่นเงียบ ๆ (ดู §2 ในแผนงาน)
 */
export async function resolveStepApproverTarget(step: {
  approverKind: AccessApproverKind;
  appUserId: number | null;
  employeeId: number | null;
}, request: {
  supervisorEmployeeId: number | null;
  departmentId: number | null;
}, deptHeadMap?: Map<number, number | null>): Promise<{ approverEmployeeId: number | null; approverAppUserId: number | null }> {
  if (step.approverKind === "app_user") {
    return { approverEmployeeId: null, approverAppUserId: step.appUserId };
  }
  if (step.approverKind === "employee") {
    return { approverEmployeeId: step.employeeId, approverAppUserId: null };
  }
  if (step.approverKind === "department_head") {
    if (request.supervisorEmployeeId) {
      return { approverEmployeeId: request.supervisorEmployeeId, approverAppUserId: null };
    }
    if (!request.departmentId) return { approverEmployeeId: null, approverAppUserId: null };
    // deptHeadMap = แผนที่หัวหน้าแผนกที่โหลดมาครั้งเดียวล่วงหน้า (เช่นหน้าคิวอนุมัติที่วน N คำขอ) —
    // กัน query ตาราง department ซ้ำต่อคำขอ/ต่อขั้น ไม่มี map ส่งมา = query ตรง ๆ เหมือนเดิม (ที่เดียว)
    if (deptHeadMap) return { approverEmployeeId: deptHeadMap.get(request.departmentId) ?? null, approverAppUserId: null };
    const dept = await prisma.department.findUnique({
      where: { id: request.departmentId },
      select: { headEmployeeId: true },
    });
    return { approverEmployeeId: dept?.headEmployeeId ?? null, approverAppUserId: null };
  }
  // capability — ไม่มีเป้าหมายเจาะจงคน ใครมี cap นี้ก็อนุมัติได้
  return { approverEmployeeId: null, approverAppUserId: null };
}

/** แปลง AccessRequestStep แถวจาก DB + request ให้เป็น DecideStep พร้อมส่งเข้า canDecideStep() */
export async function toDecideStep(
  step: {
    stepNo: number;
    decision: DecideStep["decision"];
    approverKind: AccessApproverKind;
    capability: string | null;
    mode: DecideStep["mode"];
    allowMagicLink: boolean;
    appUserId: number | null;
    employeeId: number | null;
  },
  request: { supervisorEmployeeId: number | null; departmentId: number | null },
  deptHeadMap?: Map<number, number | null>,
): Promise<DecideStep> {
  const target = await resolveStepApproverTarget(step, request, deptHeadMap);
  return {
    stepNo: step.stepNo,
    decision: step.decision,
    approverKind: step.approverKind,
    capability: step.capability,
    mode: step.mode,
    allowMagicLink: step.allowMagicLink,
    approverEmployeeId: target.approverEmployeeId,
    approverAppUserId: target.approverAppUserId,
  };
}

/** ตัวตนของผู้ล็อกอินอยู่ในรูปแบบที่ canDecideStep() ต้องการ (via: "app") — ดึง cap จริงของ role
 *  ผ่าน operatorCaps() ตัวเดียวกับที่ requireCap() ใช้ (แคชร่วมกัน ไม่ยิงซ้ำ) */
export async function buildAppActor(op: Pick<Operator, "email" | "role" | "isSystemAdmin" | "roleIds">): Promise<DecideActor> {
  const { email, role } = op;
  if (!email || !role) return { email: null, employeeId: null, appUserId: null, caps: new Set(), via: "app", tokenStepNo: null };
  const [appUser, caps] = await Promise.all([
    prisma.appUser.findUnique({ where: { email }, select: { id: true, employeeId: true } }),
    operatorCaps(op),
  ]);
  return {
    email,
    employeeId: appUser?.employeeId ?? null,
    appUserId: appUser?.id ?? null,
    caps,
    via: "app",
    tokenStepNo: null,
  };
}
