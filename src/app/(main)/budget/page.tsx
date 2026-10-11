export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { NxBudgetDashboard } from "@/components/budget/nx-budget-dashboard";
import { nxFontVars } from "@/styles/nx-fonts";
import { todayISOInThailand } from "@/lib/utils";
import { getBudgetSummary } from "@/lib/budget-aggregate";
import { expenseNet } from "@/lib/budget-expense-totals";
import { beToCe, currentBudgetYearBE, elapsedThroughSlot } from "@/lib/utils/project-weeks";
import { projectProgress, portfolioProgress, projectTimelineRuns, varianceLabel } from "@/lib/budget-project-progress";
import { estimatedRuns, monthIndexForYear, type BudgetDashboardData } from "@/lib/budget/dashboard-view.pure";

/**
 * แดชบอร์ดงบประมาณ — ธีม nx แบบ A "เส้นงบ" (docs/mockups/budget-nx-minimal.html · รายละเอียด docs/handoff-budget.md)
 * หน้านี้ดึงและคำนวณ แล้วส่งตัวเลขสำเร็จรูปให้ <NxBudgetDashboard> วาด
 */
export default async function BudgetDashboardPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();
  const [sum, projects] = await Promise.all([
    getBudgetSummary(year),
    prisma.budgetProject.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: {
        id: true, name: true, budget: true, progress: true, status: true, startDate: true, endDate: true,
        activities: { select: { id: true, name: true, startDate: true, targetDate: true, weeks: { select: { slot: true } } } },
      },
    }),
  ]);
  const projectIds = projects.map((p) => p.id);
  // ของที่ผูกกับโครงการของปีนี้: ยอดเบิกจ่าย · ปัญหาที่ยังไม่ปิด · คำขอแก้ไขที่รอพิจารณา
  const [projectExpenses, openIssues, pendingChangeRequests] = projectIds.length === 0 ? [[], [], 0] as const : await Promise.all([
    prisma.expense.findMany({ where: { projectId: { in: projectIds }, deletedAt: null }, select: { projectId: true, baseAmount: true, vatAmount: true, whtAmount: true } }),
    prisma.budgetProjectIssue.groupBy({ by: ["projectId"], where: { projectId: { in: projectIds }, status: { not: "closed" } }, _count: { _all: true } }),
    prisma.budgetProjectChangeRequest.count({ where: { projectId: { in: projectIds }, status: "pending" } }),
  ]);
  const spentBy = new Map<number, number>();
  for (const e of projectExpenses) if (e.projectId != null) spentBy.set(e.projectId, (spentBy.get(e.projectId) ?? 0) + expenseNet(e));
  const issuesBy = new Map(openIssues.map((i) => [i.projectId, i._count._all]));

  // ⚠️ ต้องใช้ projectProgress() ตัวเดียวกับหน้าโครงการ/Gantt/PDF — เดิมหน้านี้เฉลี่ยจาก p.progress
  // ที่กรอกมือ ทำให้แดชบอร์ดโชว์ 50% ขณะที่หน้าโครงการโชว์ 66% สำหรับโครงการเดียวกัน
  const now = new Date();
  const yearCe = beToCe(year);
  const rows = projects.map((p) => {
    const startDate = p.startDate.toISOString(), endDate = p.endDate.toISOString();
    const progress = projectProgress({
      startDate, endDate, manualProgress: p.progress,
      activities: p.activities.map((a) => ({
        id: a.id, name: a.name,
        startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(),
        actualSlots: a.weeks.map((w) => w.slot),
      })),
      yearCe, now,
    });
    // แถบบนแกน 12 เดือนใช้สูตรเดียวกับหน้า Gantt รวม (ช่วงของกิจกรรมจริง ไม่ใช่วันเริ่ม–จบของโครงการ)
    const runs = projectTimelineRuns({ startDate, endDate, progress, yearCe });
    return { p, progress, runs };
  });
  const portfolio = portfolioProgress(rows.map((r) => r.progress));

  // sum.totals.committed = เฉพาะยอดยังไม่จ่าย (ไม่รวม paid — ดู budget-expense-totals.ts) ตั้งแต่ ticket #14
  // "คงเหลือ"/"% ใช้"/เกินงบ เทียบกับ committed + paid เสมอ (คิดใน dashboard-view.pure.ts)
  const todayIso = todayISOInThailand(now);
  const data: BudgetDashboardData = {
    year,
    planStatus: sum.planStatus,
    nowMonth: monthIndexForYear(year, todayIso),
    nowSlot: yearCe === Number(todayIso.slice(0, 4)) ? elapsedThroughSlot(now, yearCe) : null,
    planByMonth: sum.planByMonth,
    committedByMonth: sum.committedByMonth,
    paidByMonth: sum.paidByMonth,
    categories: sum.categories.map((c) => ({ id: c.id, name: c.nameTh, plan: c.plan, committed: c.committed, paid: c.paid })),
    projects: rows.map(({ p, progress, runs }) => ({
      id: p.id, name: p.name, budget: Number(p.budget), spent: spentBy.get(p.id) ?? 0, status: p.status,
      resultPct: progress.resultPct, planPct: progress.planPct, tone: progress.tone,
      label: varianceLabel(progress.tone, progress.variancePct),
      usesManual: progress.usesManual, activitiesTotal: progress.activitiesTotal, activitiesDone: progress.activitiesDone,
      openIssues: issuesBy.get(p.id) ?? 0,
      planRuns: runs.planRuns,
      actualRuns: progress.usesManual ? estimatedRuns(runs.planRuns, progress.resultPct) : runs.actualRuns,
    })),
    pendingChangeRequests,
    portfolio: { avgResultPct: portfolio.avgResultPct, avgPlanPct: portfolio.avgPlanPct, variancePct: portfolio.variancePct },
  };

  return (
    <PageShell title="Dashboard งบประมาณ" subtitle={`ภาพรวมงบ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <NxBudgetDashboard data={data} />
      </div>
    </PageShell>
  );
}
