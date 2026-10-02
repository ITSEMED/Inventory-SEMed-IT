export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireCap, getOperator } from "@/lib/actions/_session";
import { currentBudgetYearBE, beToCe } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { BackLink } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { formatCurrency, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { getBudgetSummary } from "@/lib/budget-aggregate";
import { MK, aggregateBudgetSummary } from "@/lib/budget-aggregate-compute";
import { expenseNet } from "@/lib/budget-expense-totals";
import { buildBudgetFinancialSpec, buildBudgetBoardSpec } from "@/lib/export/budget-financial-spec";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
import { BudgetExport } from "@/components/budget/budget-export";
import { projectProgress } from "@/lib/budget-project-progress";
import { buildProjectExpenseCross, projectTotals } from "@/lib/budget-project-expense-cross";
import { Wallet, TrendingUp, Building2, ArrowRight, Users, FolderKanban } from "lucide-react";
import type { ExpenseStatus } from "@prisma/client";

// รายงานหน้านี้แบ่งตาม "ใครอ่าน" (ยืนยันกับผู้ใช้ผ่าน prototype ของ wayfinder ticket #42 — เลือก
// variant C จาก 3 แบบที่ทำเปรียบเทียบไว้) 3 โซน: บอร์ด/ผู้บริหาร · บัญชี/จัดซื้อ · ทีม IT เอง
// แต่ละโซนมีปุ่มส่งออกของตัวเอง ตรงกับที่ถามไว้ตอนเริ่ม ticket ว่า "รายงานคนละใบ หรือใบเดียวพอ"

const CHANNEL: Record<string, string> = { transfer: "เงินโอน", cash: "เงินสด", cheque: "เช็ค", credit: "บัตรเครดิต" };
// Record<ExpenseStatus,...> แทนการเขียน `status === "paid" ? ... : "จองงบ"` ตรง ๆ — ถ้ามีสถานะที่ 3
// เพิ่มเข้ามาในอนาคต TypeScript จะฟ้องทันทีว่าคีย์ไม่ครบ แทนที่จะป้ายผิดเป็น "จองงบ" เงียบ ๆ ในไฟล์ Excel
const EXPENSE_STATUS_LABEL: Record<ExpenseStatus, string> = { committed: "จองงบ", paid: "จ่ายแล้ว" };
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const monthIdxOf = (iso: string) => Math.max(0, Math.min(11, new Date(iso).getMonth()));
// สีแถบ timeline ย่อ — โทเคนเดียวกับที่ /budget dashboard ใช้ (คัดลอกแค่สีมาไว้ที่นี่ ไม่ใช่ logic
// เพราะไฟล์ต้นทางเป็น server component เหมือนกันแต่คนละไฟล์ ไม่มีจุดกลางให้ import ตรง ๆ)
const PROJECT_STATUS_BAR: Record<string, string> = {
  done: "hsl(var(--primary))", in_progress: "hsl(var(--primary))",
  pending: "hsl(var(--muted-foreground))", delayed: "hsl(var(--warm))",
};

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
  const projectRows = projects.map((p) => ({
    id: p.id, name: p.name, status: p.status,
    startMonth: monthIdxOf(p.startDate.toISOString()), endMonth: monthIdxOf(p.endDate.toISOString()),
    progress: projectProgress({
      startDate: p.startDate.toISOString(), endDate: p.endDate.toISOString(), manualProgress: p.progress,
      activities: p.activities.map((a) => ({ id: a.id, name: a.name, startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(), actualSlots: a.weeks.map((w) => w.slot) })),
      yearCe, now,
    }),
  }));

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

  return (
    <PageShell title="รายงาน & ส่งออก" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
        <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
        <BudgetSubnav year={year} />

        {/* ============ โซนบอร์ด / ผู้บริหาร ============ */}
        <Card className="overflow-hidden border-primary/30 p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/20 bg-primary/[0.06] px-5 py-3">
            <h2 className="flex items-center gap-2 font-manrope text-sm font-bold text-primary"><Users className="h-4 w-4" aria-hidden /> สำหรับบอร์ด / ผู้บริหาร</h2>
            <PdfExportButton spec={boardPdfSpec} name={`budget-board-${year}`} label="ดาวน์โหลดสรุปสำหรับบอร์ด (PDF)" />
          </div>
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
            <StatTile label="งบตามแผน" value={formatCurrency(sum.totals.plan)} sub={`ปีงบ ${year}`} icon={Wallet} accent={STAT_TILE_ACCENTS.primary} />
            <StatTile label="ใช้ไปแล้ว" value={`${usedPct}%`} sub={formatCurrency(sum.totals.obligated)} icon={TrendingUp} accent={usedPct > 100 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.emerald} />
            <StatTile label="เทียบปีก่อน" value={yoyPct === null ? "—" : `${yoyPct > 0 ? "+" : ""}${yoyPct}%`} sub={formatCurrency(priorSum.totals.plan)} icon={TrendingUp} accent={STAT_TILE_ACCENTS.sky} />
            <StatTile label="โครงการ" value={String(projects.length)} sub={delayedProjects > 0 ? `${delayedProjects} ล่าช้า` : "ปีงบนี้"} icon={Building2} accent={STAT_TILE_ACCENTS.violet} />
          </div>
          {projectRows.length > 0 && (
            <div className="border-t border-border">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <h3 className="text-xs font-semibold text-foreground">ไทม์ไลน์โครงการ</h3>
                <div className="flex flex-wrap gap-3 text-2xs">
                  <Link href={`/budget/projects?y=${year}`} className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">รายชื่อโครงการ (PDF)</Link>
                  <Link href={`/budget/projects/gantt?y=${year}`} className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">Gantt รวม (PDF)</Link>
                </div>
              </div>
              <div className="overflow-x-auto px-5 pb-4">
                <div className="min-w-[560px]">
                  <div className="flex border-b border-border text-2xs text-muted-foreground">
                    <div className="w-[200px] shrink-0 py-1.5 font-medium">โครงการ</div>
                    <div className="grid flex-1 grid-cols-12">{MONTHS_SHORT.map((m) => <div key={m} className="border-l border-border/40 px-1 py-1.5 text-center">{m}</div>)}</div>
                  </div>
                  {projectRows.slice(0, 6).map((p) => {
                    const start = Math.min(p.startMonth, p.endMonth), span = Math.abs(p.endMonth - p.startMonth) + 1;
                    const color = PROJECT_STATUS_BAR[p.status] ?? "hsl(var(--muted-foreground))";
                    return (
                      <div key={p.id} className="flex items-center border-b border-border/30 last:border-0">
                        <div className="w-[200px] shrink-0 py-1.5">
                          <Link href={`/budget/projects/${p.id}?y=${year}`} className="block truncate text-2xs font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{p.name}</Link>
                        </div>
                        <div className="relative grid flex-1 grid-cols-12 py-1.5">
                          {MONTHS_SHORT.map((_, i) => <div key={i} className="h-3.5 border-l border-border/25" />)}
                          <div
                            className="absolute top-1/2 flex h-3 -translate-y-1/2 items-center overflow-hidden rounded-full"
                            style={{ left: `${(start / 12) * 100}%`, width: `${(span / 12) * 100}%`, background: `${color.replace(")", " / 0.2)")}` }}
                            title={`${p.name} · ทำจริง ${p.progress.resultPct}% · แผน ${p.progress.planPct}%`}
                          >
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, p.progress.resultPct)}%`, background: color }} />
                            <span className="sr-only">ทำจริง {p.progress.resultPct}% · แผน {p.progress.planPct}%</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {projects.length > 6 && (
                  <Link href={`/budget/projects?y=${year}`} className="mt-2 inline-flex items-center gap-1 text-2xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                    ดูทั้งหมด {projects.length} โครงการ <ArrowRight className="h-3 w-3" aria-hidden />
                  </Link>
                )}
              </div>
            </div>
          )}
        </Card>

        {/* ============ โซนบัญชี / จัดซื้อ ============ */}
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-5 py-3">
            <h2 className="flex items-center gap-2 font-manrope text-sm font-bold text-foreground"><Building2 className="h-4 w-4" aria-hidden /> สำหรับบัญชี / จัดซื้อ</h2>
            <div className="flex flex-wrap items-center gap-2">
              <PdfExportButton spec={financialPdfSpec} name={`budget-financial-${year}`} label="รายงาน PDF ฉบับเต็ม" />
              <BudgetExport
                fileBase={`budget-${year}`}
                sheets={[
                  { name: "หมวด", rows: catSheet },
                  { name: "แผนงบ", rows: planLines },
                  { name: "เบิกจ่าย", rows: expenseSheet },
                  { name: "โครงการ x หมวด", rows: projectCrossSheet },
                ]}
              />
            </div>
          </div>

          {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr><th className="px-5 py-3 font-medium">หมวด</th><th className="px-4 py-3 text-right font-medium">งบอนุมัติ</th><th className="px-4 py-3 text-right font-medium">จองแล้ว</th><th className="px-4 py-3 text-right font-medium">จ่ายจริง</th><th className="px-4 py-3 text-right font-medium">คงเหลือ</th><th className="px-4 py-3 text-right font-medium">% ใช้</th></tr>
              </thead>
              <tbody>
                {sum.categories.map((c) => {
                  const rem = c.plan - c.obligated; const p = c.plan ? Math.round((c.obligated / c.plan) * 100) : 0;
                  return (
                    <tr key={c.id} className="border-b border-border/50 last:border-0">
                      <td className="px-5 py-2.5"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.nameTh}</span></td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(c.plan)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{formatCurrency(c.committed)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{formatCurrency(c.paid)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${rem < 0 ? "text-destructive" : "text-foreground"}`}>{formatCurrency(rem)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${p > 100 ? "text-destructive" : "text-muted-foreground"}`}>{p}%</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-primary/30 bg-primary/[0.06] font-bold text-foreground">
                  <td className="px-5 py-3">รวม</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(sum.totals.plan)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(sum.totals.committed)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(sum.totals.paid)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-primary">{formatCurrency(remaining)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{usedPct}%</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* การ์ด (<sm) */}
          <div className="space-y-2 p-3 sm:hidden">
            {sum.categories.map((c) => {
              const rem = c.plan - c.obligated; const p = c.plan ? Math.round((c.obligated / c.plan) * 100) : 0;
              return (
                <div key={c.id} className="space-y-1.5 rounded-xl border border-border p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.nameTh}</span>
                    <span className={`tabular-nums ${p > 100 ? "text-destructive" : "text-muted-foreground"}`}>{p}%</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-2xs">
                    <div><p className="text-muted-foreground">งบอนุมัติ</p><p className="tabular-nums text-foreground">{formatCurrency(c.plan)}</p></div>
                    <div><p className="text-muted-foreground">คงเหลือ</p><p className={`tabular-nums ${rem < 0 ? "text-destructive" : "text-foreground"}`}>{formatCurrency(rem)}</p></div>
                    <div><p className="text-muted-foreground">จองแล้ว</p><p className="tabular-nums text-foreground">{formatCurrency(c.committed)}</p></div>
                    <div><p className="text-muted-foreground">จ่ายจริง</p><p className="tabular-nums text-foreground">{formatCurrency(c.paid)}</p></div>
                  </div>
                </div>
              );
            })}
            <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-3 text-xs">
              <div className="flex items-center justify-between font-bold text-foreground">
                <span>รวม</span>
                <span className="tabular-nums text-primary">{formatCurrency(remaining)}</span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-2 text-2xs">
                <div><p className="text-muted-foreground">งบอนุมัติ</p><p className="tabular-nums text-foreground">{formatCurrency(sum.totals.plan)}</p></div>
                <div><p className="text-muted-foreground">% ใช้</p><p className="tabular-nums text-foreground">{usedPct}%</p></div>
                <div><p className="text-muted-foreground">จองแล้ว</p><p className="tabular-nums text-foreground">{formatCurrency(sum.totals.committed)}</p></div>
                <div><p className="text-muted-foreground">จ่ายจริง</p><p className="tabular-nums text-foreground">{formatCurrency(sum.totals.paid)}</p></div>
              </div>
            </div>
          </div>

          {vendorBreakdown.length > 0 && (
            <div className="border-t border-border p-5">
              <h3 className="mb-2 text-xs font-semibold text-foreground">ยอดจ่ายตามผู้ขาย ({vendorBreakdown.length})</h3>
              <div className="max-h-[280px] overflow-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr><th className="px-3 py-2 font-medium">ผู้ขาย</th><th className="px-3 py-2 text-right font-medium">จำนวนใบ</th><th className="px-3 py-2 text-right font-medium">ยอดสุทธิ</th></tr></thead>
                  <tbody>
                    {vendorBreakdown.map((v) => (
                      <tr key={v.name} className="border-b border-border/40 last:border-0">
                        <td className="px-3 py-1.5 text-foreground">{v.name}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{v.count} ใบ</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(v.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* หมวดงบ x โครงการ (R7, wayfinder ticket #44) — สรุปย่อที่นี่ (top 8 + ยอดไม่ผูกโครงการ)
              รายละเอียดเต็มทุกโครงการ/ทุกหมวดอยู่ที่โซนทีม IT ด้านล่าง ตามที่ยืนยันกับผู้ใช้ */}
          {projectCross.totals.grandTotal > 0 && (
            <div className="border-t border-border p-5">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <FolderKanban className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> ยอดตามโครงการ
              </h3>
              <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-muted-foreground">
                <span>ผูกโครงการ: <span className="font-semibold tabular-nums text-foreground">{formatCurrency(projectCross.totals.linked)}</span></span>
                <span>ไม่ผูกโครงการ (งานประจำ): <span className="font-semibold tabular-nums text-foreground">{formatCurrency(projectCross.totals.unlinked)}</span> ({Math.round((projectCross.totals.unlinked / projectCross.totals.grandTotal) * 100)}%)</span>
              </div>
              {projectTotalsRows.length > 0 && (
                <div className="max-h-[220px] overflow-auto rounded-lg border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr><th className="px-3 py-2 font-medium">โครงการ</th><th className="px-3 py-2 text-right font-medium">ยอดสุทธิ</th></tr></thead>
                    <tbody>
                      {projectTotalsRows.slice(0, 8).map((p) => (
                        <tr key={p.name} className="border-b border-border/40 last:border-0">
                          <td className="px-3 py-1.5 text-foreground">{p.name}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(p.count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {projectTotalsRows.length > 8 && (
                <p className="mt-2 text-2xs text-muted-foreground">
                  แสดง 8 จาก {projectTotalsRows.length} โครงการ — ดูรายละเอียดเต็มทุกโครงการ×หมวด ที่โซน &quot;สำหรับทีม IT เอง&quot; ด้านล่าง หรือดาวน์โหลด Excel
                </p>
              )}
            </div>
          )}
        </Card>

        {/* ============ โซนทีม IT เอง ============ */}
        <Card className="overflow-hidden p-0">
          <div className="border-b border-border bg-muted/30 px-5 py-3">
            <h2 className="flex items-center gap-2 font-manrope text-sm font-bold text-foreground"><Wallet className="h-4 w-4" aria-hidden /> สำหรับทีม IT เอง (ดูในระบบตรง ๆ ไม่ต้องส่งออก)</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-2">
            <Card className="overflow-hidden p-0">
              <h3 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">แผนงบรายการ ({planLines.length})</h3>
              <div className="max-h-[360px] overflow-auto">
                <table className="w-full min-w-[360px] text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr><th className="px-4 py-2 font-medium">รายการ</th><th className="px-4 py-2 font-medium">หมวด</th><th className="px-4 py-2 text-right font-medium">รวมทั้งปี</th></tr></thead>
                  <tbody>
                    {planLines.length === 0 ? <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">ยังไม่มีแผนงบ</td></tr> :
                      planLines.map((l, i) => <tr key={i} className="border-b border-border/50 last:border-0"><td className="px-4 py-2 text-foreground">{l.รายการ}</td><td className="px-4 py-2 text-muted-foreground">{l.หมวด}</td><td className="px-4 py-2 text-right tabular-nums">{formatCurrency(l.รวมทั้งปี)}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card className="overflow-hidden p-0">
              <h3 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">เบิกจ่าย ({expenseSheet.length})</h3>
              <div className="max-h-[360px] overflow-auto">
                <table className="w-full min-w-[440px] text-left text-xs">
                  <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr><th className="px-4 py-2 font-medium">เลขที่</th><th className="px-4 py-2 font-medium">วันที่</th><th className="px-4 py-2 text-right font-medium">สุทธิ</th><th className="px-4 py-2 font-medium">สถานะ</th></tr></thead>
                  <tbody>
                    {expenseSheet.length === 0 ? <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">ยังไม่มีเบิกจ่าย</td></tr> :
                      expenseSheet.map((e, i) => <tr key={i} className="border-b border-border/50 last:border-0"><td className="px-4 py-2 font-mono text-primary">{e.เลขที่}</td><td className="px-4 py-2 text-muted-foreground">{e.วันที่}</td><td className="px-4 py-2 text-right tabular-nums">{formatCurrency(e.สุทธิ)}</td><td className="px-4 py-2 text-muted-foreground">{e.สถานะ}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* หมวดงบ x โครงการ (R7, wayfinder #44) — รายละเอียดเต็ม ไม่ cap จำนวนแถว ตรงข้ามกับ
              โซนบัญชีด้านบนที่ตัดเหลือ top 8 (ยืนยันกับผู้ใช้: "สรุปย่อในบัญชี + รายละเอียดเต็มในทีม IT") */}
          {projectCross.totals.grandTotal > 0 && (
            <Card className="mx-4 mb-4 overflow-hidden p-0">
              <h3 className="flex items-center gap-1.5 border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">
                <FolderKanban className="h-4 w-4 text-muted-foreground" aria-hidden /> หมวดงบ × โครงการ (รายละเอียดเต็ม)
              </h3>
              <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                <div>
                  <p className="px-5 pt-4 text-2xs font-medium text-muted-foreground">โครงการนี้กินงบหมวดไหนบ้าง</p>
                  <div className="max-h-[320px] overflow-auto p-4 pt-2">
                    <table className="w-full min-w-[360px] text-left text-xs">
                      <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr><th className="px-2 py-2 font-medium">โครงการ</th><th className="px-2 py-2 font-medium">หมวด</th><th className="px-2 py-2 text-right font-medium">ยอดสุทธิ</th></tr></thead>
                      <tbody>
                        {projectCross.byProject.length === 0 ? <tr><td colSpan={3} className="px-2 py-8 text-center text-muted-foreground">ยังไม่มีค่าใช้จ่ายที่ผูกโครงการในปีนี้</td></tr> :
                          projectCross.byProject.map((r, i) => (
                            <tr key={i} className="border-b border-border/50 last:border-0">
                              <td className="px-2 py-1.5 text-foreground">{r.primaryName}</td>
                              <td className="px-2 py-1.5 text-muted-foreground">{r.secondaryName}</td>
                              <td className="px-2 py-1.5 text-right tabular-nums">{formatCurrency(r.amount)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div>
                  <p className="px-5 pt-4 text-2xs font-medium text-muted-foreground">หมวดนี้ไหลไปโครงการไหนบ้าง (เทียบกับที่ไม่ผูกโครงการ)</p>
                  <div className="max-h-[320px] overflow-auto p-4 pt-2">
                    <table className="w-full min-w-[360px] text-left text-xs">
                      <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr><th className="px-2 py-2 font-medium">หมวด</th><th className="px-2 py-2 font-medium">โครงการ</th><th className="px-2 py-2 text-right font-medium">ยอดสุทธิ</th></tr></thead>
                      <tbody>
                        {projectCross.byCategory.map((r, i) => (
                          <tr key={`c${i}`} className="border-b border-border/50 last:border-0">
                            <td className="px-2 py-1.5 text-foreground">{r.primaryName}</td>
                            <td className="px-2 py-1.5 text-muted-foreground">{r.secondaryName}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{formatCurrency(r.amount)}</td>
                          </tr>
                        ))}
                        {projectCross.unlinked.map((r, i) => (
                          <tr key={`u${i}`} className="border-b border-border/50 bg-muted/20 last:border-0">
                            <td className="px-2 py-1.5 text-foreground">{r.categoryNameTh}</td>
                            <td className="px-2 py-1.5 text-muted-foreground">(ไม่ผูกโครงการ)</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{formatCurrency(r.amount)}</td>
                          </tr>
                        ))}
                        {projectCross.byCategory.length === 0 && projectCross.unlinked.length === 0 && (
                          <tr><td colSpan={3} className="px-2 py-8 text-center text-muted-foreground">ไม่มีข้อมูล</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </Card>
    </PageShell>
  );
}
