import { TH_TIME_ZONE } from "@/lib/utils";
export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { hasCap, requireCap } from "@/lib/actions/_session";
import { getOperator } from "@/lib/actions/_session";
import { beToCe } from "@/lib/utils/project-weeks";
import { expenseNet, isCommittedExpense, isPaidExpense } from "@/lib/budget-expense-totals";
import { buildBudgetProjectSpec } from "@/lib/export/budget-project-report-specs";
import { activityProgress } from "@/lib/budget-project-progress";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
import { ProjectCsvExportButton } from "@/components/budget/project-csv-export-button";
import { getSignedUrls } from "@/lib/media";
import { ProjectBoard } from "./project-board";

export default async function BudgetProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCap("budget:view");
  const { id } = await params;
  const projectId = Number(id);
  if (!Number.isFinite(projectId)) notFound();

  const project = await prisma.budgetProject.findUnique({
    where: { id: projectId, deletedAt: null },
    include: {
      department: { select: { name: true } },
      activities: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: { weeks: { select: { slot: true, doneByEmail: true, doneAt: true } } },
      },
      issues: { orderBy: [{ status: "asc" }, { id: "desc" }] },
      changeRequests: { orderBy: { id: "desc" }, take: 5 },
      expenses: { where: { deletedAt: null }, select: { id: true, status: true, baseAmount: true, vatAmount: true, whtAmount: true } },
      attachments: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!project) notFound();

  const [canWrite, canApprove, op, departments, signedAttachments] = await Promise.all([
    hasCap("budget:update"),
    hasCap("budget:approve"),
    getOperator(),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    getSignedUrls(project.attachments.map((a) => a.filePath)),
  ]);

  // สูตร net + นิยาม committed/paid มาจาก src/lib/budget-expense-totals.ts ที่เดียวกับ
  // budget-aggregate.ts เสมอ (รวมสูตรแล้วตาม wayfinder ticket #14 — ก่อนหน้านี้ไฟล์นี้กับ
  // budget-aggregate.ts มีนิยาม "committed" ต่างกัน ตอนนี้ตรงกันแล้ว: committed = เฉพาะยังไม่จ่าย)
  const committed = project.expenses.filter(isCommittedExpense).reduce((s, e) => s + expenseNet(e), 0);
  const paid = project.expenses.filter(isPaidExpense).reduce((s, e) => s + expenseNet(e), 0);

  const now = new Date();
  const pdfSpec = buildBudgetProjectSpec({
    id: project.id,
    name: project.name, team: project.team, picEmail: project.picEmail, departmentName: project.department?.name ?? null,
    fiscalYearBE: project.fiscalYearBE, startDate: project.startDate.toISOString(), endDate: project.endDate.toISOString(),
    manualProgress: project.progress, status: project.status, docStatus: project.docStatus,
    activities: project.activities.map((a) => ({
      id: a.id, name: a.name, detail: a.detail, picEmail: a.picEmail,
      startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(),
      actualSlots: a.weeks.map((w) => w.slot),
    })),
    issues: project.issues.map((i) => ({
      problem: i.problem, countermeasure: i.countermeasure, status: i.status,
      startDate: i.startDate?.toISOString() ?? null, targetDate: i.targetDate?.toISOString() ?? null,
      responsibleEmail: i.responsibleEmail,
    })),
    spend: { budget: Number(project.budget), committed, paid },
    // PDCA — ครบทั้ง 3 ช่องบังคับก่อนอนุมัติเมื่อ status=done (setProjectDocStatus) จึงเช็คแค่ summary
    // ตัวเดียวพอว่ากรอกแล้วหรือยัง (wayfinder ticket #17)
    closure: project.closureSummary ? {
      summary: project.closureSummary, issues: project.closureIssues ?? "-", nextStep: project.closureNextStep ?? "-",
      closedByEmail: project.closedByEmail, closedAt: project.closedAt?.toISOString() ?? null,
    } : null,
    now,
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(now),
    preparedBy: op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined,
  });

  const yearCe = beToCe(project.fiscalYearBE);
  const csvRows = project.activities.map((a) => {
    const ap = activityProgress(
      { id: a.id, name: a.name, startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(), actualSlots: a.weeks.map((w) => w.slot) },
      yearCe, now,
    );
    return {
      name: a.name, picEmail: a.picEmail,
      startDate: a.startDate.toISOString().slice(0, 10), targetDate: a.targetDate.toISOString().slice(0, 10),
      planPct: ap.planPct, actualPct: ap.resultPct,
      statusLabel: ap.needsReview ? "ต้องตรวจสอบ" : ap.complete ? "เสร็จตามแผน" : ap.actualCount > 0 ? "กำลังทำ" : "ยังไม่เริ่ม",
    };
  });

  return (
    <PageShell
      title={project.name}
      subtitle={`โครงการ · ปีงบ ${project.fiscalYearBE}${project.department?.name ? ` · ${project.department.name}` : ""}`}
    >
      <BudgetSubnav year={project.fiscalYearBE} />
      <div className="flex justify-end gap-2">
        <ProjectCsvExportButton projectName={project.name} rows={csvRows} />
        <PdfExportButton spec={pdfSpec} name={`budget-project-${project.id}`} />
      </div>
      <ProjectBoard
        nowMs={now.getTime()}
        yearCe={yearCe}
        canWrite={canWrite}
        canApprove={canApprove}
        operatorEmail={op.email}
        departments={departments}
        project={{
          id: project.id,
          name: project.name,
          team: project.team,
          picEmail: project.picEmail,
          departmentId: project.departmentId,
          departmentName: project.department?.name ?? null,
          fiscalYearBE: project.fiscalYearBE,
          budget: Number(project.budget),
          startDate: project.startDate.toISOString(),
          endDate: project.endDate.toISOString(),
          progress: project.progress,
          status: project.status,
          docStatus: project.docStatus,
          preparedByEmail: project.preparedByEmail,
          preparedAt: project.preparedAt?.toISOString() ?? null,
          reviewedByEmail: project.reviewedByEmail,
          reviewedAt: project.reviewedAt?.toISOString() ?? null,
          approvedByEmail: project.approvedByEmail,
          approvedAt: project.approvedAt?.toISOString() ?? null,
          note: project.note,
          closureSummary: project.closureSummary,
          closureIssues: project.closureIssues,
          closureNextStep: project.closureNextStep,
          closedByEmail: project.closedByEmail,
          closedAt: project.closedAt?.toISOString() ?? null,
        }}
        attachments={project.attachments.map((a) => ({
          id: a.id, fileName: a.fileName, contentType: a.contentType, url: signedAttachments[a.filePath] ?? null,
        }))}
        activities={project.activities.map((a) => ({
          id: a.id,
          name: a.name,
          detail: a.detail,
          picEmail: a.picEmail,
          startDate: a.startDate.toISOString(),
          targetDate: a.targetDate.toISOString(),
          actualSlots: a.weeks.map((w) => w.slot),
          weekMeta: Object.fromEntries(a.weeks.map((w) => [w.slot, { doneByEmail: w.doneByEmail, doneAt: w.doneAt.toISOString() }])),
          isMilestone: a.isMilestone,
          dependsOnActivityId: a.dependsOnActivityId,
        }))}
        issues={project.issues.map((i) => ({
          id: i.id,
          problem: i.problem,
          countermeasure: i.countermeasure,
          status: i.status,
          startDate: i.startDate?.toISOString() ?? null,
          targetDate: i.targetDate?.toISOString() ?? null,
          responsibleEmail: i.responsibleEmail,
        }))}
        changeRequests={project.changeRequests.map((c) => ({
          id: c.id,
          reason: c.reason,
          status: c.status,
          requestedByEmail: c.requestedByEmail,
          requestedAt: c.requestedAt.toISOString(),
          decisionNote: c.decisionNote,
        }))}
        spend={{ budget: Number(project.budget), committed, paid }}
      />
    </PageShell>
  );
}
