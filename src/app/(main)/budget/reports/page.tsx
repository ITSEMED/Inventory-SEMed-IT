export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireStaff, getOperator } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { Card } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/utils";
import { getBudgetSummary, getYearlyPlanTotals } from "@/lib/budget-aggregate";
import { expenseNet } from "@/lib/budget-expense-totals";
import { buildBudgetFinancialSpec } from "@/lib/export/budget-financial-spec";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
import { BudgetExport } from "@/components/budget/budget-export";
import { projectProgress } from "@/lib/budget-project-progress";
import { beToCe } from "@/lib/utils/project-weeks";
// ⚠️ PROTOTYPE (wayfinder ticket #42) — ลบ 2 import นี้ทิ้งพร้อม case "variant" ด้านล่างหลังตัดสินใจแล้ว
import { PrototypeSwitcher } from "./_prototype-switcher";
import { VariantA, VariantB, VariantC, type ReportsPrototypeData } from "./_prototype-variants";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;
const CHANNEL: Record<string, string> = { transfer: "เงินโอน", cash: "เงินสด", cheque: "เช็ค", credit: "บัตรเครดิต" };
const monthIdxOf = (iso: string) => Math.max(0, Math.min(11, new Date(iso).getMonth()));

export default async function BudgetReportsPage({ searchParams }: { searchParams: Promise<{ y?: string; variant?: string }> }) {
  await requireStaff();
  const { y, variant } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [sum, plan, expenses, op, prior, yearly, projects] = await Promise.all([
    getBudgetSummary(year),
    prisma.budgetPlan.findUnique({ where: { fiscalYearBE: year }, include: { lines: { where: { deletedAt: null }, include: { category: true }, orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }] } } }),
    prisma.expense.findMany({ where: { fiscalYearBE: year, deletedAt: null }, include: { category: { select: { nameTh: true } }, vendor: { select: { name: true } } }, orderBy: [{ date: "asc" }] }),
    getOperator(),
    // ⚠️ PROTOTYPE — 3 query ด้านล่าง (prior/yearly/projects) ใช้แค่ตอน ?variant= เท่านั้น ลบทิ้งพร้อมกัน
    variant ? getBudgetSummary(year - 1) : Promise.resolve(null),
    variant ? getYearlyPlanTotals(year, 4) : Promise.resolve([]),
    variant
      ? prisma.budgetProject.findMany({
          where: { fiscalYearBE: year, deletedAt: null },
          orderBy: [{ startDate: "asc" }, { id: "asc" }],
          select: { id: true, name: true, status: true, budget: true, progress: true, startDate: true, endDate: true, activities: { select: { id: true, name: true, startDate: true, targetDate: true, weeks: { select: { slot: true } } } } },
        })
      : Promise.resolve([]),
  ]);

  const now = new Date();
  const pdfSpec = buildBudgetFinancialSpec({
    year, summary: sum,
    generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(now),
    preparedBy: op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined,
  });

  const grand = { plan: sum.totals.plan, committed: sum.totals.committed, paid: sum.totals.paid, obligated: sum.totals.obligated };

  // datasets for export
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
    ช่องทาง: CHANNEL[e.paymentChannel], สถานะ: e.status === "paid" ? "จ่ายแล้ว" : "จองงบ",
  }));

  // ⚠️ PROTOTYPE (wayfinder ticket #42) — ลบบล็อกนี้ทั้งหมดพร้อม if(variant) ด้านล่างหลังตัดสินใจแล้ว
  let prototypeData: ReportsPrototypeData | null = null;
  if (variant) {
    const now = new Date();
    const yearCe = beToCe(year);
    const vendorMap = new Map<string, { total: number; count: number }>();
    for (const e of expenseSheet) {
      const key = e.ผู้ขาย || "(ไม่ระบุผู้ขาย)";
      const row = vendorMap.get(key) ?? { total: 0, count: 0 };
      row.total += e.สุทธิ; row.count += 1;
      vendorMap.set(key, row);
    }
    prototypeData = {
      year,
      totals: sum.totals,
      priorTotals: { plan: prior?.totals.plan ?? 0 },
      yearly,
      planByMonth: sum.planByMonth,
      paidByMonth: sum.paidByMonth,
      categories: sum.categories,
      planLines: (plan?.lines ?? []).map((l) => ({ id: l.id, name: l.name, categoryNameTh: l.category.nameTh, capex: l.capex, total: MK.reduce((s, k) => s + Number(l[k]), 0) })),
      expenses: expenseSheet.map((e) => ({ docNo: e.เลขที่, date: e.วันที่, title: e.รายการ, categoryNameTh: e.หมวด, vendorName: e.ผู้ขาย, net: e.สุทธิ, status: e.สถานะ })),
      vendorBreakdown: [...vendorMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.total - a.total).slice(0, 12),
      projects: projects.map((p) => {
        const progress = projectProgress({
          startDate: p.startDate.toISOString(), endDate: p.endDate.toISOString(), manualProgress: p.progress,
          activities: p.activities.map((a) => ({ id: a.id, name: a.name, startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(), actualSlots: a.weeks.map((w) => w.slot) })),
          yearCe, now,
        });
        return { id: p.id, name: p.name, status: p.status, startMonth: monthIdxOf(p.startDate.toISOString()), endMonth: monthIdxOf(p.endDate.toISOString()), planPct: progress.planPct, resultPct: progress.resultPct };
      }),
    };
  }

  if (prototypeData) {
    return (
      <PageShell title="รายงาน & ส่งออก" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ตัวอย่าง (ticket #42)`}>
        <BudgetSubnav year={year} />
        {variant === "B" && <VariantB d={prototypeData} />}
        {variant === "C" && <VariantC d={prototypeData} />}
        {variant !== "B" && variant !== "C" && <VariantA d={prototypeData} />}
        <PrototypeSwitcher />
      </PageShell>
    );
  }

  return (
    <PageShell title="รายงาน & ส่งออก" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
        <BudgetSubnav year={year} />

        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="font-manrope text-sm font-semibold text-foreground">ส่งออกข้อมูล</h2>
            <p className="text-xs text-muted-foreground">PDF สำหรับยื่นบอร์ด/ISO · CSV รองรับภาษาไทย (UTF-8 BOM) · Excel รวมทุกรายงานในไฟล์เดียว 3 ชีต</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PdfExportButton spec={pdfSpec} name={`budget-financial-${year}`} label="ดาวน์โหลดรายงาน PDF" />
            <BudgetExport
              fileBase={`budget-${year}`}
              sheets={[
                { name: "หมวด", rows: catSheet },
                { name: "แผนงบ", rows: planLines },
                { name: "เบิกจ่าย", rows: expenseSheet },
              ]}
            />
          </div>
        </Card>

        <Card className="overflow-hidden p-0">
          <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">สรุปการใช้งบตามหมวด</h2>
          {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr><th className="px-4 py-3 font-medium">หมวด</th><th className="px-4 py-3 text-right font-medium">งบอนุมัติ</th><th className="px-4 py-3 text-right font-medium">จองแล้ว</th><th className="px-4 py-3 text-right font-medium">จ่ายจริง</th><th className="px-4 py-3 text-right font-medium">คงเหลือ</th><th className="px-4 py-3 text-right font-medium">% ใช้</th></tr>
              </thead>
              <tbody>
                {sum.categories.map((c) => {
                  const rem = c.plan - c.obligated; const p = c.plan ? Math.round((c.obligated / c.plan) * 100) : 0;
                  return (
                    <tr key={c.id} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2.5"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.nameTh}</span></td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(c.plan)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{formatCurrency(c.committed)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{formatCurrency(c.paid)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${rem < 0 ? "text-destructive" : "text-foreground"}`}>{formatCurrency(rem)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${p > 100 ? "text-destructive" : "text-muted-foreground"}`}>{p}%</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-primary/30 bg-primary/[0.06] font-bold text-foreground">
                  <td className="px-4 py-3">รวม</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(grand.plan)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(grand.committed)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(grand.paid)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-primary">{formatCurrency(grand.plan - grand.obligated)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{grand.plan ? Math.round((grand.obligated / grand.plan) * 100) : 0}%</td>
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
                <span className="tabular-nums text-primary">{formatCurrency(grand.plan - grand.obligated)}</span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-2 text-2xs">
                <div><p className="text-muted-foreground">งบอนุมัติ</p><p className="tabular-nums text-foreground">{formatCurrency(grand.plan)}</p></div>
                <div><p className="text-muted-foreground">% ใช้</p><p className="tabular-nums text-foreground">{grand.plan ? Math.round((grand.obligated / grand.plan) * 100) : 0}%</p></div>
                <div><p className="text-muted-foreground">จองแล้ว</p><p className="tabular-nums text-foreground">{formatCurrency(grand.committed)}</p></div>
                <div><p className="text-muted-foreground">จ่ายจริง</p><p className="tabular-nums text-foreground">{formatCurrency(grand.paid)}</p></div>
              </div>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="overflow-hidden p-0">
            <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">แผนงบรายการ ({planLines.length})</h2>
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
            <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">เบิกจ่าย ({expenseSheet.length})</h2>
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
    </PageShell>
  );
}
