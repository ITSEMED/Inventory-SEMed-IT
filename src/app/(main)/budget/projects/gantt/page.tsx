export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { currentFiscalYearBE } from "@/lib/utils";
import { getOperator, requireStaff } from "@/lib/actions/_session";
import { beToCe } from "@/lib/utils/project-weeks";
import { buildBudgetProjectPortfolioSpec } from "@/lib/export/budget-project-report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
import { ProjectsGanttClient } from "./projects-gantt-client";

export default async function BudgetProjectsGanttPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireStaff();
  const { y } = await searchParams;
  const year = Number(y) || currentFiscalYearBE();

  const [projects, op] = await Promise.all([
    prisma.budgetProject.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      include: {
        activities: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { weeks: { select: { slot: true } } } },
        _count: { select: { issues: true } },
      },
    }),
    getOperator(),
  ]);

  const now = new Date();
  const pdfSpec = buildBudgetProjectPortfolioSpec({
    fiscalYearBE: year,
    projects: projects.map((p) => ({
      id: p.id, name: p.name, team: p.team, picEmail: p.picEmail, status: p.status,
      budget: Number(p.budget), startDate: p.startDate.toISOString(), endDate: p.endDate.toISOString(),
      manualProgress: p.progress, issueCount: p._count.issues,
      activities: p.activities.map((a) => ({
        id: a.id, name: a.name, startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(),
        actualSlots: a.weeks.map((w) => w.slot),
      })),
    })),
    now,
    generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(now),
    preparedBy: op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined,
  });

  return (
    <PageShell title="Gantt Chart — โครงการและกิจกรรม" subtitle={`ภาพรวมรายสัปดาห์ · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <div className="flex justify-end"><PdfExportButton spec={pdfSpec} name={`budget-projects-portfolio-${year}`} label="ดาวน์โหลดรายงานภาพรวม (PDF)" /></div>
      <ProjectsGanttClient
        yearCe={beToCe(year)}
        nowMs={now.getTime()}
        projects={projects.map((p) => ({
          id: p.id,
          name: p.name,
          team: p.team,
          picEmail: p.picEmail,
          status: p.status,
          docStatus: p.docStatus,
          startDate: p.startDate.toISOString(),
          endDate: p.endDate.toISOString(),
          progress: p.progress,
          issueCount: p._count.issues,
          activities: p.activities.map((a) => ({
            id: a.id,
            name: a.name,
            startDate: a.startDate.toISOString(),
            targetDate: a.targetDate.toISOString(),
            actualSlots: a.weeks.map((w) => w.slot),
          })),
        }))}
      />
    </PageShell>
  );
}
