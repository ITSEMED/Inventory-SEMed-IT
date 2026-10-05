import "server-only";
import { prisma } from "@/lib/prisma";
import type { Operator } from "@/lib/actions/_session";
import { toDecideStep, buildAppActor } from "@/lib/access-request-approvers";
import { canDecideStep, activeStepNo } from "@/lib/access-request-flow";

/**
 * id ของคำขอที่ "รอผู้ใช้คนนี้ตัดสินใจ" — ขั้นที่กำลังรออยู่เป็นขั้นที่เขากดได้ตาม canDecideStep()
 * ผูกกับตัวผู้ใช้ จึงต้องเรียกนอก unstable_cache เสมอ · ใช้ทั้งหน้ารายการ (ป้าย "รอฉันอนุมัติ" + ปุ่มพิจารณา)
 * และหน้า /access-requests/queue
 */
export async function getMyPendingAccessRequestIds(op: Pick<Operator, "email" | "isActive" | "isSystemAdmin" | "roleIds">): Promise<number[]> {
  if (!op.isActive) return [];
  // โหลดหัวหน้าแผนกทุกแผนกครั้งเดียว แทนให้ toDecideStep query ตาราง department ซ้ำต่อคำขอ/ต่อขั้น
  const [pending, actor, departments] = await Promise.all([
    prisma.accessRequest.findMany({
      where: { status: "pending", deletedAt: null },
      select: { id: true, status: true, supervisorEmployeeId: true, departmentId: true, steps: { orderBy: { stepNo: "asc" } } },
    }),
    buildAppActor(op),
    prisma.department.findMany({ select: { id: true, headEmployeeId: true } }),
  ]);
  const deptHeadMap = new Map(departments.map((d) => [d.id, d.headEmployeeId]));
  const mine = await Promise.all(
    pending.map(async (r) => {
      const activeNo = activeStepNo(r.steps);
      if (activeNo == null) return null;
      const decideSteps = await Promise.all(r.steps.filter((s) => s.stepNo <= activeNo).map((s) => toDecideStep(s, r, deptHeadMap)));
      const gate = canDecideStep({ step: decideSteps[decideSteps.length - 1], priorSteps: decideSteps.slice(0, -1), requestStatus: r.status, approve: true, actor });
      return gate.ok ? r.id : null;
    }),
  );
  return mine.filter((id): id is number => id != null);
}
