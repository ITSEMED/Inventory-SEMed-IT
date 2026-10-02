export const dynamic = "force-dynamic";

import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { requireCap } from "@/lib/actions/_session";
import { Card } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { getBudgetSummary, getYearlyPlanTotals } from "@/lib/budget-aggregate";
import { PlanActualBars, YearlyBars } from "@/components/budget/budget-charts-lazy";

const MONTHS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-manrope text-xl font-bold tabular-nums text-foreground">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}

export default async function BudgetComparePage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [sum, prior, yearly] = await Promise.all([
    getBudgetSummary(year),
    getBudgetSummary(year - 1),
    getYearlyPlanTotals(year, 4),
  ]);

  const monthData = sum.planByMonth.map((plan, i) => ({ plan, actual: sum.paidByMonth[i] }));
  const maxMonth = sum.paidByMonth.indexOf(Math.max(...sum.paidByMonth));
  const nonZero = sum.paidByMonth.map((v, i) => ({ v, i })).filter((x) => x.v > 0);
  const minMonth = nonZero.length ? nonZero.reduce((a, b) => (b.v < a.v ? b : a)).i : -1;
  const avgPlan = sum.totals.plan / 12;
  const pct = sum.totals.plan ? Math.round((sum.totals.paid / sum.totals.plan) * 100) : 0;

  return (
    <PageShell title="เปรียบเทียบงบประมาณ" subtitle={`รายเดือน · รายปี · ตามหมวด — ปีงบ ${year}`}>
        <BudgetSubnav year={year} />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="เดือนจ่ายสูงสุด" value={maxMonth >= 0 && sum.paidByMonth[maxMonth] > 0 ? MONTHS[maxMonth] : "—"} sub={maxMonth >= 0 ? formatCurrency(sum.paidByMonth[maxMonth]) : undefined} />
          <Tile label="เดือนจ่ายต่ำสุด" value={minMonth >= 0 ? MONTHS[minMonth] : "—"} sub={minMonth >= 0 ? formatCurrency(sum.paidByMonth[minMonth]) : undefined} />
          <Tile label="เฉลี่ยแผน/เดือน" value={formatCurrency(avgPlan)} />
          <Tile label="จ่ายจริงรวม" value={formatCurrency(sum.totals.paid)} sub={`${pct}% ของแผน`} />
        </div>

        {/* minmax(0, ...) — bare fr มี min-width เป็น auto (min-content) ทำให้คอลัมน์ยอมหดได้ไม่สุดถ้าเนื้อหา
            ข้างในไม่ยอมหด (กราฟ/ตารางกว้าง) กลายเป็นดันทั้งหน้าล้นแนวนอน ดู DESIGN.md §5 */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card className="p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">งบแผน vs จ่ายจริง รายเดือน</h2>
            <PlanActualBars data={monthData} />
          </Card>
          <Card className="overflow-hidden p-0">
            <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">ตารางรายเดือน</h2>
            <div className="max-h-[300px] overflow-y-auto" tabIndex={0} role="group" aria-label="ตารางรายเดือน">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground">
                  <tr><th className="px-4 py-2 font-medium">เดือน</th><th className="px-4 py-2 text-right font-medium">แผน</th><th className="px-4 py-2 text-right font-medium">จ่ายจริง</th><th className="px-4 py-2 text-right font-medium">%</th></tr>
                </thead>
                <tbody>
                  {monthData.map((m, i) => {
                    const p = m.plan ? Math.round((m.actual / m.plan) * 100) : 0;
                    return (
                      <tr key={i} className="border-b border-border/50 last:border-0">
                        <td className="px-4 py-2 text-muted-foreground">{MONTHS[i]}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{m.plan ? formatCurrency(m.plan) : "–"}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-foreground">{m.actual ? formatCurrency(m.actual) : "–"}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{m.plan ? `${p}%` : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <h2 className="pt-2 font-manrope text-sm font-semibold text-foreground">เปรียบเทียบรายปี</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="mb-3 text-xs font-semibold text-muted-foreground">งบรวมย้อนหลัง {yearly.length} ปี</h3>
            <YearlyBars data={yearly} />
          </Card>
          <Card className="overflow-hidden p-0">
            <h3 className="border-b border-border px-5 py-4 text-xs font-semibold text-muted-foreground">แยกหมวด {year - 1} vs {year}</h3>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-xs">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr><th className="px-4 py-2 font-medium">หมวด</th><th className="px-4 py-2 text-right font-medium">แผน {year - 1}</th><th className="px-4 py-2 text-right font-medium">แผน {year}</th><th className="px-4 py-2 text-right font-medium">เปลี่ยน</th></tr>
              </thead>
              <tbody>
                {sum.categories.map((c) => {
                  const prev = prior.categories.find((p) => p.id === c.id)?.plan ?? 0;
                  const diff = prev ? Math.round(((c.plan - prev) / prev) * 100) : (c.plan > 0 ? 100 : 0);
                  return (
                    <tr key={c.id} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.nameTh}</span></td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{prev ? formatCurrency(prev) : "–"}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-foreground">{c.plan ? formatCurrency(c.plan) : "–"}</td>
                      <td className={`px-4 py-2 text-right tabular-nums ${diff > 0 ? "text-primary" : diff < 0 ? "text-destructive" : "text-muted-foreground"}`}>{prev || c.plan ? `${diff > 0 ? "+" : ""}${diff}%` : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </Card>
        </div>
    </PageShell>
  );
}
