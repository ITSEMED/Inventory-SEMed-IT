export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { currentFiscalYearBE } from "@/lib/utils";
import { PlanningClient } from "./planning-client";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;

export default async function BudgetPlanningPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const { y } = await searchParams;
  const year = Number(y) || currentFiscalYearBE();

  const [categories, plan] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.budgetPlan.findUnique({
      where: { fiscalYearBE: year },
      include: { lines: { include: { category: true }, orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }] } },
    }),
  ]);

  const lines = (plan?.lines ?? []).map((l) => ({
    id: l.id,
    categoryId: l.categoryId,
    name: l.name,
    capex: l.capex,
    months: Object.fromEntries(MK.map((k) => [k, Number(l[k])])) as Record<(typeof MK)[number], number>,
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="วางแผนงบประมาณ" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`} />
      <div className="flex-1 space-y-4 p-6">
        <BudgetSubnav year={year} />
        <PlanningClient
          year={year}
          status={plan?.status ?? "draft"}
          categories={categories.map((c) => ({ id: c.id, code: c.code, nameTh: c.nameTh, color: c.color, sortOrder: c.sortOrder }))}
          lines={lines}
        />
      </div>
    </div>
  );
}
