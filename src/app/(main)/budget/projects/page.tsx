export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { currentFiscalYearBE } from "@/lib/utils";
import { ProjectsClient } from "./projects-client";

export default async function BudgetProjectsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const { y } = await searchParams;
  const year = Number(y) || currentFiscalYearBE();

  const [projects, departments] = await Promise.all([
    prisma.budgetProject.findMany({ where: { fiscalYearBE: year }, include: { department: { select: { name: true } } }, orderBy: { startDate: "asc" } }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const rows = projects.map((p) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    departmentId: p.departmentId,
    departmentName: p.department?.name ?? null,
    budget: Number(p.budget),
    startDate: p.startDate.toISOString(),
    endDate: p.endDate.toISOString(),
    progress: p.progress,
    status: p.status,
    note: p.note,
  }));

  return (
    <PageShell title="แผนงานโครงการ (Gantt)" subtitle={`Timeline · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <ProjectsClient year={year} departments={departments} rows={rows} />
    </PageShell>
  );
}
