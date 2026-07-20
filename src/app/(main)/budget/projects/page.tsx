export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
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
    <div className="flex flex-col">
      <TopBar title="แผนงานโครงการ (Gantt)" subtitle={`Timeline · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`} />
      <div className="flex-1 space-y-4 p-6">
        <BudgetSubnav year={year} />
        <ProjectsClient year={year} departments={departments} rows={rows} />
      </div>
    </div>
  );
}
