export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap, hasCap, getOperator } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { loadReplacementRows } from "@/lib/lifecycle/candidates";
import { resolveBudgetYear } from "@/lib/lifecycle/replacement-plan.pure";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { nxFontVars } from "@/styles/nx-fonts";
import { ReplacementClient } from "./replacement-client";

/** วางแผนเปลี่ยนเครื่อง — สเปก docs/superpowers/specs/2026-10-27-replacement-planner-design.md
 *  ปีของหมวดงบ = ปีปฏิทิน (currentBudgetYearBE) · ไม่ระบุ ?y= → ปีถัดไป (วางแผนล่วงหน้า) */
export default async function BudgetReplacementPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const nowYear = currentBudgetYearBE();
  const year = resolveBudgetYear(y, nowYear);

  const [data, budgetCategories, sites, canSend, canEditYear, op] = await Promise.all([
    loadReplacementRows({ budgetYearBE: year }),
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, nameTh: true, code: true } }),
    prisma.site.findMany({ where: { kind: "branch" }, orderBy: { id: "asc" }, select: { code: true, name: true } }),
    hasCap("budget:create"),
    hasCap("asset:update"),
    getOperator(),
  ]);

  return (
    <PageShell title="วางแผนเปลี่ยนเครื่อง" subtitle={`งบประมาณ IT · ปีงบ ${year} · เรียงตามความจำเป็นต้องเปลี่ยน`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <ReplacementClient
          year={year}
          minYear={nowYear}
          maxYear={nowYear + 2}
          planStatus={data.plans[year] ?? null}
          rows={data.rows}
          config={data.config}
          usefulLife={data.usefulLife}
          medians={data.medians}
          budgetCategories={budgetCategories}
          sites={sites}
          canSend={canSend}
          canEditYear={canEditYear}
          canEditConfig={op.isSystemAdmin}
        />
      </div>
    </PageShell>
  );
}
