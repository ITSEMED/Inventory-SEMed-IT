import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { toDecideStep, buildAppActor, resolveStepApproverTarget } from "@/lib/access-request-approvers";
import { canDecideStep, accessRequestKindLabel } from "@/lib/access-request-flow";
import { AccessRequestDetailView } from "./access-request-detail-view";
import { BackLink } from "@/components/ui/back-link";

export const dynamic = "force-dynamic";

export default async function AccessRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) notFound();

  const op = await getOperator();
  if (!op.role) notFound();

  const req = await prisma.accessRequest.findUnique({
    where: { id },
    include: {
      employee: { select: { id: true, fullName: true } },
      supervisor: { select: { id: true, fullName: true } },
      department: { select: { id: true, name: true } },
      systems: { include: { option: true } },
      steps: { orderBy: { stepNo: "asc" } },
      tasks: { orderBy: { sortOrder: "asc" } },
      accounts: true,
    },
  });
  if (!req) notFound();

  const actor = await buildAppActor(op.email, op.role);
  const [canIssueLink, canProvision, canRevealSecret] = await Promise.all([
    hasCap("access:write"),
    hasCap("access:provision"),
    hasCap("access:password:reveal"),
  ]);

  const stepViews = await Promise.all(
    req.steps.map(async (step) => {
      const priorSteps = await Promise.all(req.steps.filter((s) => s.stepNo < step.stepNo).map((s) => toDecideStep(s, req)));
      const decideStep = await toDecideStep(step, req);
      const gate = canDecideStep({ step: decideStep, priorSteps, requestStatus: req.status, approve: true, actor });
      const target = await resolveStepApproverTarget(step, req);
      return {
        step,
        canDecide: gate.ok,
        unresolvedDepartmentHead: step.approverKind === "department_head" && target.approverEmployeeId == null,
      };
    }),
  );

  return (
    <PageShell subnav={<AccessSubnav />} title={`${accessRequestKindLabel(req.kind)} ${req.requestNo}`} subtitle={`${req.firstName} ${req.lastName}${req.department ? ` · ${req.department.name}` : ""}`}>
      <div className="flex justify-end">
        <BackLink href="/access-requests" label="กลับรายการคำขอ" />
      </div>
      <AccessRequestDetailView req={req} stepViews={stepViews} canIssueLink={canIssueLink} canProvision={canProvision} canRevealSecret={canRevealSecret} />
    </PageShell>
  );
}
