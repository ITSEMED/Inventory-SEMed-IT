import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { toDecideStep, buildAppActor, resolveStepApproverTarget } from "@/lib/access-request-approvers";
import { canDecideStep, accessRequestKindLabel } from "@/lib/access-request-flow";
import { AccessRequestDetailView } from "./access-request-detail-view";
import { capabilityHolderNames, joinNames } from "@/lib/access-request-wait-names";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { listApprovalLinks } from "@/lib/actions/access-approval-links";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { addBusinessDays } from "@/lib/business-hours";
import { getSignedUrl } from "@/lib/media";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** แยกออกจาก component เพื่อเลี่ยง lint กัน Date.now()/impure call ตรง ๆ ใน render (react-hooks/purity)
 *  ตามแบบ currentTimeMs() ใน vendors/[vendorId]/page.tsx — server component เรียกครั้งเดียวต่อ request */
function currentTimeMs(): number {
  return Date.now();
}

export default async function AccessRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const denied = await viewGate("access:view");
  if (denied) return denied;
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id)) notFound();

  const op = await getOperator();
  if (!op.isActive) notFound();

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
      movedToRequest: { select: { id: true, requestNo: true } },
    },
  });
  if (!req) notFound();

  // actor/hasCap ทั้ง 3 ตัว/deptHeadMap ไม่ขึ้นต่อกันเลย — เดิมรอ actor ก่อน แล้วค่อยรอ hasCap เป็นกลุ่ม
  // ยิงคู่ขนานทั้งหมด — deptHeadMap โหลดหัวหน้าแผนกทุกแผนกล่วงหน้าครั้งเดียว แทนให้ toDecideStep query
  // ตาราง department ซ้ำต่อขั้น (เดียวกับที่ queue/page.tsx ทำไว้แล้ว หน้านี้เดิมไม่ได้ทำตาม)
  const selectedSystemIds = req.systems.map((s) => s.systemOptionId);
  const [actor, [canIssueLink, canProvision, canRevealSecret], departments, systemOptions, requesterSignatureUrl] = await Promise.all([
    buildAppActor(op),
    Promise.all([
      hasCap("access:update"),
      hasCap("access:provision"),
      hasCap("access:password:reveal"),
    ]),
    prisma.department.findMany({ select: { id: true, headEmployeeId: true } }),
    // แก้รายการระบบทีหลังได้ (updateAccessRequestSystems) — ต้องมีตัวเลือกให้ครบ รวมระบบที่ถูกปิดใช้งาน
    // ไปแล้วแต่ยังติ๊กอยู่ในใบนี้ด้วย ไม่งั้นตัวเลือกหายจากช่องแก้ไขทั้งที่ยังเลือกอยู่จริง
    prisma.accessSystemOption.findMany({
      where: { OR: [{ isActive: true }, { id: { in: selectedSystemIds } }] },
      include: { variants: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } },
      orderBy: { sortOrder: "asc" },
    }),
    // ลายเซ็นผู้ขอ — อัปโหลดจริงตอนส่งฟอร์มสาธารณะแต่ไม่เคยมีหน้าไหนอ่านเลย (ดู B2 ใน
    // vectorized-marinating-thimble.md)
    getSignedUrl(req.requesterSignaturePath),
  ]);
  const deptHeadMap = new Map(departments.map((d) => [d.id, d.headEmployeeId]));

  // ลิงก์อนุมัติเฉพาะกิจต้องสิทธิ์เดียวกับที่ออกลิงก์ (access:write) — ไม่มีสิทธิ์ก็ไม่ต้องยิง query
  // ไม่ขึ้นกับ decideStep ด้านล่างเลย ยิงคู่ขนานไปพร้อมกันได้
  const [approvalLinks, decideSteps, targets] = await Promise.all([
    canIssueLink ? listApprovalLinks(id) : Promise.resolve([]),
    // คำนวณ decideStep ของทุกขั้นครั้งเดียว (เดิมคำนวณซ้ำ — ขั้นที่ N recompute ขั้นก่อนหน้าทั้งหมด
    // ทุกครั้ง กลายเป็น O(ขั้น²)) แล้วหยิบมาทำ priorSteps ด้วยการ filter แทนคำนวณซ้ำ
    Promise.all(req.steps.map((s) => toDecideStep(s, req, deptHeadMap))),
    Promise.all(req.steps.map((s) => resolveStepApproverTarget(s, req, deptHeadMap))),
  ]);
  const decideStepByStepNo = new Map(req.steps.map((s, i) => [s.stepNo, decideSteps[i]]));

  // ชื่อผู้ที่ "ควรจะ" อนุมัติขั้นที่ยังไม่ตัดสินใจ (ต่างจาก decidedByName ที่มีเฉพาะขั้นที่ทำไปแล้ว) —
  // ใช้โชว์ใต้ step tracker ว่าขั้นที่ยังไม่ถึง/กำลังรออยู่คือใคร ไม่ต้องรอให้เขากดก่อนถึงจะรู้ (ผู้ใช้ขอ
  // 2569-08-26) เก็บเป็น batch query เดียว ไม่ query ต่อขั้น เพราะสูงสุดแค่ 4 ขั้นต่อคำขอ
  const approverEmployeeIds = [...new Set(targets.map((t) => t.approverEmployeeId).filter((v): v is number => v != null))];
  const approverAppUserIds = [...new Set(targets.map((t) => t.approverAppUserId).filter((v): v is number => v != null))];
  // ขั้นแบบ "ใครก็ได้ที่มีสิทธิ์นี้" ไม่มีเจ้าของเจาะจง — โชว์ชื่อคนที่ถือสิทธิ์จริงแทนที่จะเว้นว่าง
  const capHolders = await capabilityHolderNames(req.steps.filter((s) => s.approverKind === "capability" && s.decision === "pending" && s.capability).map((s) => s.capability!));
  const [approverEmployees, approverAppUsers] = await Promise.all([
    approverEmployeeIds.length ? prisma.employee.findMany({ where: { id: { in: approverEmployeeIds } }, select: { id: true, fullName: true } }) : Promise.resolve([]),
    approverAppUserIds.length ? prisma.appUser.findMany({ where: { id: { in: approverAppUserIds } }, select: { id: true, fullName: true, email: true } }) : Promise.resolve([]),
  ]);
  const employeeNameById = new Map(approverEmployees.map((e) => [e.id, e.fullName]));
  const appUserNameById = new Map(approverAppUsers.map((u) => [u.id, u.fullName ?? u.email]));

  // ป้าย KPI M1 (เปิดสิทธิ์พนักงานใหม่ทันภายในเกณฑ์วันทำการ) — คำนวณเองที่นี่เพื่อไม่ต้องดึง
  // BusinessHoursProvider เข้ามาที่ client view แค่สำหรับบรรทัดเดียว ตรรกะเดียวกับ kpi/load.ts
  // (computeOnboardingOntime) แต่ตัดมาเฉพาะใบนี้ใบเดียว — เกณฑ์วันทำการอ่านจาก KpiMetric.onboardingWindowDays
  // ตัวเดียวกับที่ /kpi/onboarding_ontime ใช้ (แก้ที่นั่นมีผลกับป้ายนี้ทันที ไม่ hardcode ซ้ำ)
  let m1: { approvedAt: string | null; completedAt: string | null; dueAt: string | null; ontime: boolean | null } | null = null;
  if (req.kind === "grant") {
    const [bh, onboardingMetric] = await Promise.all([
      loadBusinessHours(),
      prisma.kpiMetric.findFirst({ where: { autoSourceKey: "onboarding_ontime" }, select: { onboardingWindowDays: true } }),
    ]);
    const windowDays = onboardingMetric?.onboardingWindowDays ?? 1;
    const decidedSteps = req.steps.filter((s) => s.decidedAt && s.decision === "approved").map((s) => s.decidedAt!);
    const stepsPending = req.steps.some((s) => !s.decidedAt);
    const approvedAt = !stepsPending && decidedSteps.length === req.steps.length && decidedSteps.length > 0
      ? new Date(Math.max(...decidedSteps.map((d) => d.getTime())))
      : null;
    const doneAts = req.tasks.map((t) => t.doneAt);
    const completedAt = req.tasks.length > 0 && doneAts.every(Boolean)
      ? new Date(Math.max(...doneAts.map((d) => d!.getTime())))
      : null;
    if (approvedAt) {
      const dueAt = addBusinessDays(approvedAt, windowDays, bh.config);
      const ontime = completedAt ? completedAt.getTime() <= dueAt.getTime() : (currentTimeMs() > dueAt.getTime() ? false : null);
      m1 = { approvedAt: approvedAt.toISOString(), completedAt: completedAt?.toISOString() ?? null, dueAt: dueAt.toISOString(), ontime };
    }
  }

  const stepViews = req.steps.map((step, i) => {
    const priorSteps = req.steps.filter((s) => s.stepNo < step.stepNo).map((s) => decideStepByStepNo.get(s.stepNo)!);
    const decideStep = decideSteps[i];
    const gate = canDecideStep({ step: decideStep, priorSteps, requestStatus: req.status, approve: true, actor });
    const target = targets[i];
    const approverName = target.approverEmployeeId != null ? (employeeNameById.get(target.approverEmployeeId) ?? null)
      : target.approverAppUserId != null ? (appUserNameById.get(target.approverAppUserId) ?? null)
      : step.approverKind === "capability" && step.decision === "pending" && step.capability ? (joinNames(capHolders.get(step.capability) ?? []) || null)
      : null;
    return {
      step,
      canDecide: gate.ok,
      unresolvedDepartmentHead: step.approverKind === "department_head" && target.approverEmployeeId == null,
      approverName,
    };
  });

  return (
    <PageShell subnav={<AccessSubnav />} title={`${accessRequestKindLabel(req.kind)} ${req.requestNo}`} subtitle={`${req.firstName} ${req.lastName}${req.department ? ` · ${req.department.name}` : ""}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AccessRequestDetailView
            req={req} stepViews={stepViews} canIssueLink={canIssueLink} canProvision={canProvision} canRevealSecret={canRevealSecret}
            approvalLinks={approvalLinks} systemOptions={systemOptions} m1={m1} requesterSignatureUrl={requesterSignatureUrl}
          />
        </div>
      </div>
    </PageShell>
  );
}
