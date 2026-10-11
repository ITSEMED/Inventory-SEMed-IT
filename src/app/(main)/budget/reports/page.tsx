export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap, getOperator } from "@/lib/actions/_session";
import { currentBudgetYearBE, beToCe, elapsedThroughSlot } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { nxFontVars } from "@/styles/nx-fonts";
import { formatDate, TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";
import { getBudgetSummary } from "@/lib/budget-aggregate";
import { MK, aggregateBudgetSummary } from "@/lib/budget-aggregate-compute";
import { expenseNet } from "@/lib/budget-expense-totals";
import { buildBudgetFinancialSpec, buildBudgetBoardSpec } from "@/lib/export/budget-financial-spec";
import { NxBudgetReports, type BudgetReportsData } from "@/components/budget/nx-budget-reports";
import { projectProgress, projectTimelineRuns } from "@/lib/budget-project-progress";
import { estimatedRuns } from "@/lib/budget/dashboard-view.pure";
import { buildProjectExpenseCross, projectTotals } from "@/lib/budget-project-expense-cross";
import type { ExpenseStatus } from "@prisma/client";

// รายงานหน้านี้แบ่งตาม "ใครอ่าน" (ยืนยันกับผู้ใช้ผ่าน prototype ของ wayfinder ticket #42 — เลือก
// variant C จาก 3 แบบที่ทำเปรียบเทียบไว้) 3 โซน: บอร์ด/ผู้บริหาร · บัญชี/จัดซื้อ · ทีม IT เอง
// แต่ละโซนมีปุ่มส่งออกของตัวเอง ตรงกับที่ถามไว้ตอนเริ่ม ticket ว่า "รายงานคนละใบ หรือใบเดียวพอ"
//
// หน้าตา: ธีม nx แบบ A (docs/mockups/budget-admin-nx-minimal.html) — หน้านี้ดึงและคำนวณทั้งหมด แล้วส่งตัวเลข
// สำเร็จรูป (ตัวเลข/ข้อความล้วน ไม่มี Date) ให้ <NxBudgetReports> วาด

const CHANNEL: Record<string, string> = { transfer: "เงินโอน", cash: "เงินสด", cheque: "เช็ค", credit: "บัตรเครดิต" };
// Record<ExpenseStatus,...> แทนการเขียน `status === "paid" ? ... : "จองงบ"` ตรง ๆ — ถ้ามีสถานะที่ 3
// เพิ่มเข้ามาในอนาคต TypeScript จะฟ้องทันทีว่าคีย์ไม่ครบ แทนที่จะป้ายผิดเป็น "จองงบ" เงียบ ๆ ในไฟล์ Excel
const EXPENSE_STATUS_LABEL: Record<ExpenseStatus, string> = { committed: "จองงบ", paid: "จ่ายแล้ว" };
/** จำนวนแถวสูงสุดของไทม์ไลน์ในโซนบอร์ด และของตาราง "ยอดตามโครงการ" ในโซนบัญชี */
const TIMELINE_LIMIT = 6;
const PROJECT_TOTALS_LIMIT = 8;

export default async function BudgetReportsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const currentBE = currentBudgetYearBE();
  const parsed = Number(y);
  // clamp กัน ?y= ค่าประหลาด (เช่น 9999/0) โชว์หน้าว่างเปล่าโดยไม่บอกอะไร — ช่วงเดียวกับตัวเลือกใน
  // BudgetSubnav (currentBE+1 ลงมาถึง currentBE-3) บวกกันชนขอบอีก 2 ปีให้ดูปีเก่ากว่านั้นได้บ้าง
  const year = Number.isFinite(parsed) && parsed >= currentBE - 5 && parsed <= currentBE + 1 ? parsed : currentBE;

  const [categories, plan, expenses, op, priorSum, projects] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.budgetPlan.findUnique({ where: { fiscalYearBE: year }, include: { lines: { where: { deletedAt: null }, include: { category: true }, orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }] } } }),
    prisma.expense.findMany({ where: { fiscalYearBE: year, deletedAt: null }, include: { category: { select: { nameTh: true } }, vendor: { select: { name: true } }, project: { select: { id: true, name: true } } }, orderBy: [{ date: "asc" }] }),
    getOperator(),
    getBudgetSummary(year - 1),
    prisma.budgetProject.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: { id: true, name: true, status: true, startDate: true, endDate: true, progress: true, activities: { select: { id: true, name: true, startDate: true, targetDate: true, weeks: { select: { slot: true } } } } },
    }),
  ]);

  // สรุปแผน vs จ่ายจริงของปีนี้ — คำนวณตรงจาก categories/plan/expenses ที่ query ไว้ข้างบนแล้ว แทนการ
  // เรียก getBudgetSummary(year) ซึ่งจะยิง prisma.expense.findMany ปีเดียวกันซ้ำอีกรอบ (เดิมหน้านี้
  // ยิง 2 รอบมาตลอด — เก็บ getBudgetSummary(year-1) ไว้ตามเดิมเพราะเป็นข้อมูลคนละปีจริง ๆ)
  const sum = aggregateBudgetSummary({ year, planStatus: plan?.status ?? null, categories, planLines: plan?.lines ?? [], expenses });

  const now = new Date();
  const generatedAt = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(now);
  const preparedBy = op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined;

  // หมวดงบ x โครงการ (R7, wayfinder ticket #44) — คำนวณจาก expenses ชุดเดียวกับ sum ด้านบน
  // (net เดียวกับที่ตาราง/PDF อื่นในหน้านี้ใช้) ไม่ยิง query เพิ่ม
  const projectCross = buildProjectExpenseCross(expenses.map((e) => ({
    projectId: e.projectId, projectName: e.project?.name ?? null,
    categoryId: e.categoryId, categoryNameTh: e.category.nameTh,
    net: expenseNet({ baseAmount: Number(e.baseAmount), vatAmount: Number(e.vatAmount), whtAmount: Number(e.whtAmount) }),
  })));

  const projectTotalsRows = projectTotals(projectCross.byProject);

  const financialPdfSpec = buildBudgetFinancialSpec({ year, summary: sum, projectCross, generatedAt, preparedBy });
  const delayedProjects = projects.filter((p) => p.status === "delayed").length;
  const boardPdfSpec = buildBudgetBoardSpec({
    year, summary: sum, priorPlanTotal: priorSum.totals.plan,
    projects: { delayed: delayedProjects, total: projects.length },
    generatedAt, preparedBy,
  });

  const remaining = sum.totals.plan - sum.totals.obligated;
  const usedPct = sum.totals.plan ? Math.round((sum.totals.obligated / sum.totals.plan) * 100) : 0;
  const yoyPct = priorSum.totals.plan ? Math.round(((sum.totals.plan - priorSum.totals.plan) / priorSum.totals.plan) * 100) : null;

  const yearCe = beToCe(year);
  // แถบบนไทม์ไลน์ใช้สูตรเดียวกับแดชบอร์ด/Gantt รวม (ช่วงของกิจกรรมจริงจาก projectTimelineRuns ไม่ใช่เดือนเริ่ม–จบของโครงการ)
  const projectRows = projects.slice(0, TIMELINE_LIMIT).map((p) => {
    const startDate = p.startDate.toISOString(), endDate = p.endDate.toISOString();
    const progress = projectProgress({
      startDate, endDate, manualProgress: p.progress,
      activities: p.activities.map((a) => ({ id: a.id, name: a.name, startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(), actualSlots: a.weeks.map((w) => w.slot) })),
      yearCe, now,
    });
    const runs = projectTimelineRuns({ startDate, endDate, progress, yearCe });
    return {
      id: p.id, name: p.name, status: p.status as string,
      resultPct: progress.resultPct, planPct: progress.planPct, usesManual: progress.usesManual,
      planRuns: runs.planRuns,
      actualRuns: progress.usesManual ? estimatedRuns(runs.planRuns, progress.resultPct) : runs.actualRuns,
    };
  });
  const todayIso = todayISOInThailand(now);

  // datasets สำหรับตาราง/ส่งออก
  const catSheet = sum.categories.map((c) => ({
    หมวด: c.nameTh, งบ: c.plan, จองแล้ว: c.committed, จ่ายจริง: c.paid, คงเหลือ: c.plan - c.obligated,
    "% ใช้": c.plan ? Math.round((c.obligated / c.plan) * 100) : 0,
  }));
  const planLines = (plan?.lines ?? []).map((l) => ({
    รายการ: l.name, หมวด: l.category.nameTh, ประเภท: l.capex.toUpperCase(),
    รวมทั้งปี: MK.reduce((s, k) => s + Number(l[k]), 0),
  }));
  const expenseSheet = expenses.map((e) => ({
    เลขที่: e.docNo, วันที่: formatDate(e.date), รายการ: e.title, หมวด: e.category.nameTh,
    ผู้ขาย: e.vendorName ?? e.vendor?.name ?? "", ฐาน: Number(e.baseAmount), VAT: Number(e.vatAmount),
    "หัก ณ ที่จ่าย": Number(e.whtAmount), สุทธิ: expenseNet({ baseAmount: Number(e.baseAmount), vatAmount: Number(e.vatAmount), whtAmount: Number(e.whtAmount) }),
    ช่องทาง: CHANNEL[e.paymentChannel], สถานะ: EXPENSE_STATUS_LABEL[e.status],
  }));

  // ชีตส่งออกของหมวดงบ x โครงการ (R7) — โครงการ->หมวด กับ ไม่ผูกโครงการ->หมวด ก็พอสำหรับ Excel
  // (byCategory เป็นข้อมูลชุดเดียวกับ byProject สลับคอลัมน์แค่การอ่านบนจอ/PDF — ใน Excel คนเปิดเอง
  // เรียงคอลัมน์ที่ต้องการได้อยู่แล้ว ไม่ต้องมี sheet ซ้ำ)
  const projectCrossSheet = [
    ...projectCross.byProject.map((r) => ({ โครงการ: r.primaryName, หมวด: r.secondaryName, ยอดสุทธิ: r.amount })),
    ...projectCross.unlinked.map((r) => ({ โครงการ: "(ไม่ผูกโครงการ)", หมวด: r.categoryNameTh, ยอดสุทธิ: r.amount })),
  ];

  const vendorMap = new Map<string, { total: number; count: number }>();
  for (const e of expenseSheet) {
    const key = e.ผู้ขาย || "(ไม่ระบุผู้ขาย)";
    const row = vendorMap.get(key) ?? { total: 0, count: 0 };
    row.total += e.สุทธิ; row.count += 1;
    vendorMap.set(key, row);
  }
  const vendorBreakdown = [...vendorMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total);

  const data: BudgetReportsData = {
    year,
    planStatus: sum.planStatus,
    totals: { plan: sum.totals.plan, committed: sum.totals.committed, paid: sum.totals.paid, obligated: sum.totals.obligated, remaining, usedPct },
    priorPlan: priorSum.totals.plan,
    yoyPct,
    projectCount: projects.length,
    delayedProjects,
    nowSlot: yearCe === Number(todayIso.slice(0, 4)) ? elapsedThroughSlot(now, yearCe) : null,
    timeline: projectRows,
    categories: sum.categories.map((c) => ({
      id: c.id, name: c.nameTh, plan: c.plan, committed: c.committed, paid: c.paid,
      remaining: c.plan - c.obligated, usedPct: c.plan ? Math.round((c.obligated / c.plan) * 100) : 0,
    })),
    vendors: vendorBreakdown,
    cross: {
      linked: projectCross.totals.linked, unlinked: projectCross.totals.unlinked, grandTotal: projectCross.totals.grandTotal,
      unlinkedPct: projectCross.totals.grandTotal ? Math.round((projectCross.totals.unlinked / projectCross.totals.grandTotal) * 100) : 0,
      byProject: projectCross.byProject.map((r) => ({ primary: r.primaryName, secondary: r.secondaryName, amount: r.amount })),
      byCategory: projectCross.byCategory.map((r) => ({ primary: r.primaryName, secondary: r.secondaryName, amount: r.amount })),
      unlinkedRows: projectCross.unlinked.map((r) => ({ category: r.categoryNameTh, amount: r.amount })),
    },
    projectTotals: projectTotalsRows.slice(0, PROJECT_TOTALS_LIMIT).map((p) => ({ name: p.name, total: p.count })),
    projectTotalsCount: projectTotalsRows.length,
    planLines: planLines.map((l) => ({ name: l.รายการ, category: l.หมวด, capex: l.ประเภท, total: l.รวมทั้งปี })),
    expenses: expenses.map((e, i) => ({
      docNo: e.docNo, date: expenseSheet[i].วันที่, title: e.title, net: expenseSheet[i].สุทธิ,
      paid: e.status === "paid", statusLabel: EXPENSE_STATUS_LABEL[e.status],
    })),
  };

  return (
    <PageShell title="รายงาน & ส่งออก" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <NxBudgetReports
          data={data}
          boardSpec={boardPdfSpec}
          financialSpec={financialPdfSpec}
          fileBase={`budget-${year}`}
          sheets={[
            { name: "หมวด", rows: catSheet },
            { name: "แผนงบ", rows: planLines },
            { name: "เบิกจ่าย", rows: expenseSheet },
            { name: "โครงการ x หมวด", rows: projectCrossSheet },
          ]}
        />
      </div>
    </PageShell>
  );
}
