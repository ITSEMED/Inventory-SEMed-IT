export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { hasCap, requireStaff } from "@/lib/actions/_session";
import { ChangeRequestsClient } from "./change-requests-client";

/**
 * กล่องรวมคำขอแก้ไขโครงการ — ก่อนหน้านี้คำขอถูกยื่นได้แต่ไม่มีที่ให้ผู้อนุมัติเห็นรวมกัน
 * ต้องเดาว่าโครงการไหนมีคำขอค้างแล้วเข้าไปดูทีละโครงการ ซึ่งจริง ๆ คือไม่มีใครเห็นเลย
 */
export default async function BudgetProjectChangeRequestsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireStaff();
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [requests, canApprove] = await Promise.all([
    prisma.budgetProjectChangeRequest.findMany({
      where: { project: { fiscalYearBE: year } },
      orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
      include: { project: { select: { id: true, name: true, docStatus: true } } },
    }),
    hasCap("budget:approve"),
  ]);

  return (
    <PageShell title="คำขอแก้ไขโครงการ" subtitle={`รออนุมัติเปิดแก้แผนที่ล็อกแล้ว · ปีงบ ${year}`}>
      <BudgetSubnav year={year} />
      <ChangeRequestsClient
        canApprove={canApprove}
        rows={requests.map((r) => ({
          id: r.id,
          projectId: r.project.id,
          projectName: r.project.name,
          projectDocStatus: r.project.docStatus,
          reason: r.reason,
          status: r.status,
          requestedByEmail: r.requestedByEmail,
          requestedAt: r.requestedAt.toISOString(),
          decidedByEmail: r.decidedByEmail,
          decidedAt: r.decidedAt?.toISOString() ?? null,
          decisionNote: r.decisionNote,
        }))}
      />
    </PageShell>
  );
}
