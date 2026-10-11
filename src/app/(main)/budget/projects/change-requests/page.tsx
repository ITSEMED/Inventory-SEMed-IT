export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { hasCap, requireCap } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { ChangeRequestsClient, type ChangeRequestRow } from "./change-requests-client";

/**
 * กล่องรวมคำขอแก้ไขงบประมาณที่ล็อกแล้ว — ทั้งโครงการและแผนงบรายปี (wayfinder ticket #13 เพิ่ม
 * แผนงบเข้ามารวมในหน้าเดียวกัน — เดิมมีแค่โครงการ) ก่อนหน้านี้คำขอถูกยื่นได้แต่ไม่มีที่ให้ผู้อนุมัติ
 * เห็นรวมกัน ต้องเดาว่าโครงการ/แผนไหนมีคำขอค้างแล้วเข้าไปดูทีละอัน ซึ่งจริง ๆ คือไม่มีใครเห็นเลย
 */
export default async function BudgetProjectChangeRequestsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [projectRequests, planRequests, canApprove] = await Promise.all([
    prisma.budgetProjectChangeRequest.findMany({
      where: { project: { fiscalYearBE: year } },
      orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
      include: { project: { select: { id: true, name: true, docStatus: true } } },
    }),
    prisma.budgetPlanChangeRequest.findMany({
      where: { plan: { fiscalYearBE: year } },
      orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
      include: { plan: { select: { fiscalYearBE: true, status: true } } },
    }),
    hasCap("budget:approve"),
  ]);

  const rows: ChangeRequestRow[] = [
    ...projectRequests.map((r): ChangeRequestRow => ({
      id: r.id,
      kind: "project",
      targetId: r.project.id,
      targetLabel: r.project.name,
      targetHref: `/budget/projects/${r.project.id}`,
      docStatus: r.project.docStatus,
      reason: r.reason,
      status: r.status,
      requestedByEmail: r.requestedByEmail,
      requestedAt: r.requestedAt.toISOString(),
      decidedByEmail: r.decidedByEmail,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      decisionNote: r.decisionNote,
    })),
    ...planRequests.map((r): ChangeRequestRow => ({
      id: r.id,
      kind: "plan",
      targetId: r.plan.fiscalYearBE,
      targetLabel: `แผนงบปีงบ ${r.plan.fiscalYearBE}`,
      targetHref: `/budget/planning?y=${r.plan.fiscalYearBE}`,
      docStatus: r.plan.status,
      reason: r.reason,
      status: r.status,
      requestedByEmail: r.requestedByEmail,
      requestedAt: r.requestedAt.toISOString(),
      decidedByEmail: r.decidedByEmail,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      decisionNote: r.decisionNote,
    })),
  ].sort((a, b) => (a.status === b.status ? +new Date(b.requestedAt) - +new Date(a.requestedAt) : a.status === "pending" ? -1 : 1));

  return (
    <PageShell title="คำขอแก้ไข" subtitle={`รออนุมัติเปิดแก้เอกสารที่ล็อกแล้ว (โครงการ/แผนงบ) · ปีงบ ${year}`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <ChangeRequestsClient canApprove={canApprove} rows={rows} year={year} />
      </div>
    </PageShell>
  );
}
