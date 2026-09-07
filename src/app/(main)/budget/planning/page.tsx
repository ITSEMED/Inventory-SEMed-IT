export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireStaff, hasCap } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { PlanningClient } from "./planning-client";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;

export default async function BudgetPlanningPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireStaff();
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [categories, plan, canApprove] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.budgetPlan.findUnique({
      where: { fiscalYearBE: year },
      include: { lines: { where: { deletedAt: null }, include: { category: true }, orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }] } },
    }),
    hasCap("budget:approve"),
  ]);

  // คำขอแก้ไขที่ยังรอพิจารณา (wayfinder ticket #13 — แผนที่ล็อกแล้วต้องยื่นคำขอก่อนถึงแก้ได้)
  const pendingChangeRow = plan
    ? await prisma.budgetPlanChangeRequest.findFirst({
        where: { planId: plan.id, status: "pending" },
        select: { reason: true, requestedByEmail: true, requestedAt: true },
      })
    : null;

  const lines = (plan?.lines ?? []).map((l) => ({
    id: l.id,
    categoryId: l.categoryId,
    name: l.name,
    capex: l.capex,
    months: Object.fromEntries(MK.map((k) => [k, Number(l[k])])) as Record<(typeof MK)[number], number>,
  }));

  return (
    <PageShell title="วางแผนงบประมาณ" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <PlanningClient
        year={year}
        status={plan?.status ?? "draft"}
        canApprove={canApprove}
        pendingChange={pendingChangeRow ? { reason: pendingChangeRow.reason, requestedByEmail: pendingChangeRow.requestedByEmail, requestedAt: pendingChangeRow.requestedAt.toISOString() } : null}
        categories={categories.map((c) => ({ id: c.id, code: c.code, nameTh: c.nameTh, color: c.color, sortOrder: c.sortOrder }))}
        lines={lines}
      />
    </PageShell>
  );
}
