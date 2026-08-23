import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { getOperator } from "@/lib/actions/_session";
import { toDecideStep, buildAppActor } from "@/lib/access-request-approvers";
import { canDecideStep, activeStepNo } from "@/lib/access-request-flow";
import { AccessRequestsTable, type AccessRequestRow } from "../access-requests-table";

export const dynamic = "force-dynamic";

export default async function AccessRequestQueuePage() {
  const op = await getOperator();
  if (!op.role) {
    return (
      <PageShell subnav={<AccessSubnav />} title="รอฉันอนุมัติ" subtitle="คำขอสิทธิ์ที่รอการตัดสินใจของคุณ">
        <p className="text-sm text-muted-foreground">คุณไม่มีสิทธิ์เข้าถึงหน้านี้</p>
      </PageShell>
    );
  }

  const pendingRequests = await prisma.accessRequest.findMany({
    where: { status: "pending", deletedAt: null },
    include: {
      department: { select: { name: true } },
      steps: { orderBy: { stepNo: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });

  const actor = await buildAppActor(op.email, op.role);

  // โหลดหัวหน้าแผนกทุกแผนกครั้งเดียวล่วงหน้า แทนให้ toDecideStep query ตาราง department ซ้ำต่อคำขอ/ต่อขั้น
  // (N คำขอ × M ขั้นแบบ department_head = N×M query เดิม — ตารางแผนกมีไม่กี่สิบแถว โหลดทีเดียวถูกกว่ามาก)
  const departments = await prisma.department.findMany({ select: { id: true, headEmployeeId: true } });
  const deptHeadMap = new Map(departments.map((d) => [d.id, d.headEmployeeId]));

  const mine = (
    await Promise.all(
      pendingRequests.map(async (r) => {
        const activeNo = activeStepNo(r.steps);
        if (activeNo == null) return null;
        const step = r.steps.find((s) => s.stepNo === activeNo)!;
        const priorSteps = await Promise.all(r.steps.filter((s) => s.stepNo < activeNo).map((s) => toDecideStep(s, r, deptHeadMap)));
        const decideStep = await toDecideStep(step, r, deptHeadMap);
        const gate = canDecideStep({ step: decideStep, priorSteps, requestStatus: r.status, approve: true, actor });
        return gate.ok ? r : null;
      }),
    )
  ).filter((r): r is NonNullable<typeof r> => r != null);

  const rows: AccessRequestRow[] = mine.map((r) => ({
    id: r.id,
    requestNo: r.requestNo,
    kind: r.kind,
    status: r.status,
    fullName: `${r.firstName} ${r.lastName}`,
    departmentName: r.department?.name ?? r.departmentName,
    createdAt: r.createdAt.toISOString(),
    stepsTotal: r.steps.length,
    stepsDone: r.steps.filter((s) => s.decision === "approved").length,
  }));

  return (
    <PageShell subnav={<AccessSubnav />} title="รอฉันอนุมัติ" subtitle={rows.length > 0 ? `${rows.length} รายการรอการตัดสินใจของคุณ` : "ไม่มีคำขอรอการอนุมัติของคุณ"}>
      <AccessRequestsTable rows={rows} />
    </PageShell>
  );
}
