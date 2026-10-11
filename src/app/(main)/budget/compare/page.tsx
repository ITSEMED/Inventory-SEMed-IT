export const dynamic = "force-dynamic";

import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { requireCap } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import { todayISOInThailand } from "@/lib/utils";
import { getBudgetSummary, getYearlyPlanTotals } from "@/lib/budget-aggregate";
import { monthIndexForYear } from "@/lib/budget/dashboard-view.pure";
import { NxBudgetCompare, type BudgetCompareData } from "@/components/budget/nx-budget-compare";

/** เปรียบเทียบงบประมาณ — ธีม nx แบบ A (docs/mockups/budget-money-nx-minimal.html · รายละเอียด docs/handoff-budget.md) */
export default async function BudgetComparePage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [sum, prior, yearly] = await Promise.all([
    getBudgetSummary(year),
    getBudgetSummary(year - 1),
    getYearlyPlanTotals(year, 4),
  ]);

  const data: BudgetCompareData = {
    year,
    nowMonth: monthIndexForYear(year, todayISOInThailand()),
    planByMonth: sum.planByMonth,
    paidByMonth: sum.paidByMonth,
    yearly,
    categories: sum.categories.map((c) => ({
      id: c.id, name: c.nameTh, plan: c.plan,
      prevPlan: prior.categories.find((p) => p.id === c.id)?.plan ?? 0,
    })),
  };

  return (
    <PageShell title="เปรียบเทียบงบประมาณ" subtitle={`รายเดือน · รายปี · ตามหมวด — ปีงบ ${year}`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <NxBudgetCompare data={data} />
      </div>
    </PageShell>
  );
}
