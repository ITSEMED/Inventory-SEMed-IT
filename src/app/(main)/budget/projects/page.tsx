import { TH_TIME_ZONE } from "@/lib/utils";
export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { getOperator, requireCap } from "@/lib/actions/_session";
import { buildBudgetProjectListSpec } from "@/lib/export/budget-project-report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
import { ProjectsClient } from "./projects-client";

const PROJECT_STATUSES = ["pending", "in_progress", "done", "delayed"] as const;

export default async function BudgetProjectsPage({ searchParams }: { searchParams: Promise<{ y?: string; status?: string }> }) {
  await requireCap("budget:view");
  const { y, status } = await searchParams;
  // ช่องจำนวนโครงการตามสถานะบนแดชบอร์ดงบ (/budget) ลิงก์มาพร้อม ?status= — ค่าที่ไม่รู้จักตกเป็น "ทั้งหมด"
  const initialFilter = PROJECT_STATUSES.find((s) => s === status) ?? "all";
  const year = Number(y) || currentBudgetYearBE();

  const [projects, departments, op] = await Promise.all([
    prisma.budgetProject.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      include: {
        department: { select: { name: true } },
        // เฉพาะสิ่งที่จำเป็นสำหรับคำนวณ %Result/%Plan ในรายงาน PDF — ไม่ดึงรายละเอียด/ปัญหา
        // ที่หน้ารายการนี้ไม่ได้ใช้ (ต่างจากหน้ารายละเอียดโครงการที่ดึงครบ)
        activities: { select: { id: true, name: true, startDate: true, targetDate: true, weeks: { select: { slot: true } } } },
      },
      orderBy: { startDate: "asc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    getOperator(),
  ]);

  const now = new Date();
  const pdfSpec = buildBudgetProjectListSpec({
    fiscalYearBE: year,
    rows: projects.map((p) => ({
      id: p.id, name: p.name, team: p.team, departmentName: p.department?.name ?? null, picEmail: p.picEmail,
      budget: Number(p.budget), startDate: p.startDate.toISOString(), endDate: p.endDate.toISOString(),
      manualProgress: p.progress, status: p.status,
      activities: p.activities.map((a) => ({
        id: a.id, name: a.name, startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(),
        actualSlots: a.weeks.map((w) => w.slot),
      })),
    })),
    now,
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(now),
    preparedBy: op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined,
  });

  const rows = projects.map((p) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    picEmail: p.picEmail,
    departmentId: p.departmentId,
    departmentName: p.department?.name ?? null,
    budget: Number(p.budget),
    startDate: p.startDate.toISOString(),
    endDate: p.endDate.toISOString(),
    progress: p.progress,
    status: p.status,
    docStatus: p.docStatus,
    note: p.note,
    // ส่งกิจกรรมไปด้วยเพื่อให้หน้ารายการคำนวณ %Result/%Plan จริงได้ ไม่ใช่เฉลี่ยจาก progress ที่กรอกมือ
    activities: p.activities.map((a) => ({
      id: a.id, name: a.name,
      startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(),
      actualSlots: a.weeks.map((w) => w.slot),
    })),
  }));

  return (
    <PageShell title="แผนงานโครงการ (Gantt)" subtitle={`Timeline · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <div className="flex justify-end"><PdfExportButton spec={pdfSpec} name={`budget-projects-list-${year}`} label="ดาวน์โหลดรายชื่อโครงการ (PDF)" /></div>
      <ProjectsClient key={initialFilter} year={year} departments={departments} rows={rows} nowMs={now.getTime()} initialFilter={initialFilter} />
    </PageShell>
  );
}
