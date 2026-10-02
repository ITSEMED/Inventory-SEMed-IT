export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { Card } from "@/components/ui/card";
import { Wallet, CircleCheck, TrendingUp, Clock, AlertTriangle, GanttChartSquare, ArrowRight } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { getBudgetSummary } from "@/lib/budget-aggregate";
import { CumulativeLine, CategoryDonut, ProjectPlanActualBars, ProjectStatusDonut } from "@/components/budget/budget-charts-lazy";
import { beToCe, currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { projectProgress, portfolioProgress, varianceLabel } from "@/lib/budget-project-progress";
import type { BudgetProjectStatus } from "@prisma/client";

const STATUS_LABEL: Record<string, string> = { draft: "ร่าง", submitted: "จัดทำ", reviewing: "ตรวจสอบ", approved: "อนุมัติแล้ว" };

const PROJECT_STATUS_LABEL: Record<BudgetProjectStatus, string> = {
  done: "เสร็จสิ้น", in_progress: "กำลังดำเนินการ", delayed: "ล่าช้า", pending: "รอเริ่ม/Pending",
};
/** สีแถบ timeline ย่อบนแดชบอร์ด — โทเคนเดียวกับที่ /budget/projects ใช้ (ไม่ import STATUS ของ
    projects-client.tsx มาโดยตรงเพราะไฟล์นั้นเป็น "use client" ทั้งไฟล์ ในขณะที่หน้านี้ต้องเป็น server
    component เพื่อ query prisma ตรง ๆ — คัดลอกแค่สีมาไว้ที่นี่แทน ไม่ใช่ logic) */
const PROJECT_STATUS_BAR: Record<BudgetProjectStatus, string> = {
  done: "hsl(var(--primary))", in_progress: "hsl(var(--primary))",
  pending: "hsl(var(--muted-foreground))", delayed: "hsl(var(--warm))",
};
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const monthIdxOf = (iso: string) => Math.max(0, Math.min(11, new Date(iso).getMonth()));
const TIMELINE_LIMIT = 8;
/** สีโดนัทสถานะโครงการ — ดึงจาก token ของธีม ไม่ hardcode hex (ui-conventions บังคับไว้) */
const PROJECT_STATUS_COLOR = [
  "hsl(var(--primary))",
  "hsl(var(--primary) / 0.55)",
  "hsl(var(--warm))",
  "hsl(var(--muted-foreground) / 0.5)",
];

function StatTile({ label, value, sub, icon: Icon, tone, negative }: { label: string; value: string; sub?: string; icon: typeof Wallet; tone: string; negative?: boolean }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`kpi-value mt-1 font-manrope tabular-nums ${negative ? "text-destructive" : "text-foreground"}`}>{value}</p>
          {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        </div>
        {/* ติดลบ = สีแดงเดียวกับคอลัมน์ "คงเหลือ" ในตารางด้านล่าง (บรรทัด 133) — เดิมการ์ดนี้ตายตัวสีอำพัน
            ไม่ว่ายอดจะติดลบหรือไม่ ทำให้ยอดขาดดุลจริงดูเหมือนสถานะปกติ (critique 2569-08-20) */}
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${negative ? "bg-destructive/10 text-destructive" : tone}`}><Icon className="h-4.5 w-4.5" /></span>
      </div>
    </Card>
  );
}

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
  const projTotal = projects.reduce((s, p) => s + Number(p.budget), 0);

  // ⚠️ ต้องใช้ projectProgress() ตัวเดียวกับหน้าโครงการ/Gantt/PDF — เดิมหน้านี้เฉลี่ยจาก p.progress
  // ที่กรอกมือ ทำให้แดชบอร์ดโชว์ 50% ขณะที่หน้าโครงการโชว์ 66% สำหรับโครงการเดียวกัน
  const now = new Date();
  const yearCe = beToCe(year);
  const projProgress = projects.map((p) => ({
    project: p,
    progress: projectProgress({
      startDate: p.startDate.toISOString(), endDate: p.endDate.toISOString(), manualProgress: p.progress,
      activities: p.activities.map((a) => ({
        id: a.id, name: a.name,
        startDate: a.startDate.toISOString(), targetDate: a.targetDate.toISOString(),
        actualSlots: a.weeks.map((w) => w.slot),
      })),
      yearCe, now,
    }),
  }));
  const portfolio = portfolioProgress(projProgress.map((x) => x.progress));
  const projStatusCount = (s: BudgetProjectStatus) => projects.filter((p) => p.status === s).length;
  const projectBars = projProgress.map((x) => ({
    name: x.project.name, planPct: x.progress.planPct, actualPct: x.progress.resultPct,
  }));
  const projectStatusDonut = (Object.keys(PROJECT_STATUS_LABEL) as BudgetProjectStatus[])
    .map((s, i) => ({ name: PROJECT_STATUS_LABEL[s], value: projStatusCount(s), color: PROJECT_STATUS_COLOR[i] }))
    .filter((d) => d.value > 0);

  // sum.totals.committed = เฉพาะยอดยังไม่จ่าย (ไม่รวม paid — ดู budget-expense-totals.ts) ตั้งแต่
  // ticket #14 แล้ว "คงเหลือ"/"% ใช้"/เกินงบ ต้องเทียบกับ obligated (committed+paid) ไม่ใช่ committed เดี่ยว ๆ
  const remaining = sum.totals.plan - sum.totals.obligated;
  const usedPct = sum.totals.plan ? Math.round((sum.totals.obligated / sum.totals.plan) * 100) : 0;
  const committedPct = sum.totals.plan ? Math.round((sum.totals.committed / sum.totals.plan) * 100) : 0;
  const paidPct = sum.totals.plan ? Math.round((sum.totals.paid / sum.totals.plan) * 100) : 0;
  const overBudget = sum.categories.filter((c) => c.plan > 0 && c.obligated > c.plan);
  const monthData = sum.planByMonth.map((plan, i) => ({ plan, actual: sum.paidByMonth[i] }));
  const donut = sum.categories.map((c) => ({ name: c.nameTh, value: c.plan, color: c.color }));

  return (
    <PageShell title="Dashboard งบประมาณ" subtitle={`ภาพรวมงบ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
        <BudgetSubnav year={year} />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label={`งบตามแผน (${STATUS_LABEL[sum.planStatus ?? "draft"]})`} value={formatCurrency(sum.totals.plan)} sub={`ปีงบ ${year}`} icon={Wallet} tone="bg-primary/10 text-primary" />
          <StatTile label="จองแล้ว (ยังไม่จ่าย)" value={formatCurrency(sum.totals.committed)} sub={`${committedPct}% ของงบ`} icon={CircleCheck} tone="bg-violet/10 text-violet" />
          <StatTile label="จ่ายจริง" value={formatCurrency(sum.totals.paid)} sub={`${paidPct}% ของงบ`} icon={TrendingUp} tone="bg-primary/10 text-primary" />
          <StatTile label="คงเหลือ" value={formatCurrency(remaining)} sub={`ใช้ไปแล้ว ${usedPct}% ของงบ`} icon={Clock} tone="bg-warm/10 text-warm" negative={remaining < 0} />
        </div>

        {/* ── โครงการ ── แยกจากยอดงบด้านบน (กันนับซ้ำ; ค่าใช้จ่ายจริงนับจากเบิกจ่าย)
            ตัวเลขทุกตัวในบล็อกนี้มาจาก projectProgress()/portfolioProgress() ชุดเดียวกับหน้า
            /budget/projects, /budget/projects/gantt และรายงาน PDF — ห้ามคำนวณเองซ้ำที่นี่ */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <h2 className="font-manrope text-sm font-semibold text-foreground">
            โครงการปีงบ {year} <span className="ml-1 text-xs font-normal text-muted-foreground">({projects.length} โครงการ · งบรวม {formatCurrency(projTotal)})</span>
          </h2>
          <Link href={`/budget/projects?y=${year}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            ดูแผนงานโครงการทั้งหมด <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>

        {projects.length === 0 ? (
          <Card className="p-5 text-center text-xs text-muted-foreground">ยังไม่มีโครงการในปีงบนี้</Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
              <StatTile label="กำลังดำเนินการ" value={String(projStatusCount("in_progress"))} sub="On-going" icon={GanttChartSquare} tone="bg-primary/10 text-primary" />
              <StatTile label="เสร็จสิ้น" value={String(projStatusCount("done"))} sub="Complete 100%" icon={CircleCheck} tone="bg-primary/10 text-primary" />
              <StatTile label="ล่าช้ากว่าแผน" value={String(projStatusCount("delayed"))} sub={projStatusCount("delayed") > 0 ? "ต้องมี Countermeasure" : "ไม่มีรายการ"} icon={AlertTriangle} tone="bg-warm/10 text-warm" />
              <StatTile label="รอเริ่ม / Pending" value={String(projStatusCount("pending"))} sub="ยังไม่ kick-off" icon={Clock} tone="bg-violet/10 text-violet" />
              <StatTile
                label="% Result เฉลี่ย (Actual)"
                value={`${portfolio.avgResultPct}%`}
                sub={`แผน ${portfolio.avgPlanPct}% · ${varianceLabel(portfolio.tone, portfolio.variancePct)}`}
                icon={TrendingUp}
                tone={portfolio.tone === "behind" ? "bg-warm/10 text-warm" : "bg-primary/10 text-primary"}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
              <Card className="p-5">
                <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">สถานะโครงการ</h2>
                <ProjectStatusDonut data={projectStatusDonut} />
              </Card>
              <Card className="p-5">
                <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">Plan vs Actual รายโครงการ (%)</h2>
                <ProjectPlanActualBars data={projectBars} />
                <p className="mt-2 text-2xs text-muted-foreground">
                  แผน = ควรได้เท่าไหร่ ณ วันนี้ · ผลจริง = ทำได้จริง (เกิน 100% ได้เมื่อทำนอกช่วงที่วางแผนไว้)
                </p>
              </Card>
            </div>

            {/* Timeline ย่อรายเดือน — เวอร์ชันย่อของตารางที่ /budget/projects (ไม่ใช่ตารางรายสัปดาห์เต็ม
                เพราะแดชบอร์ดควรกวาดตาได้ไว ไม่ใช่ที่กรอกผลงาน) แคปไว้ {TIMELINE_LIMIT} โครงการแรก
                (เรียงตามวันเริ่ม) ไม่งั้นแดชบอร์ดยาวเกินไปถ้ามีโครงการเยอะ */}
            <Card className="overflow-hidden p-0">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <h2 className="font-manrope text-sm font-semibold text-foreground">Timeline โครงการ (รายเดือน)</h2>
                <Link href={`/budget/projects?y=${year}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                  ดูทั้งหมด <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <div className="min-w-[640px]">
                  <div className="flex border-b border-border text-2xs text-muted-foreground">
                    <div className="w-[220px] shrink-0 px-4 py-2 font-medium">โครงการ</div>
                    <div className="grid flex-1 grid-cols-12">{MONTHS_SHORT.map((m) => <div key={m} className="border-l border-border/40 px-1 py-2 text-center">{m}</div>)}</div>
                  </div>
                  {projProgress.slice(0, TIMELINE_LIMIT).map(({ project: p, progress }) => {
                    const s = monthIdxOf(p.startDate.toISOString()), e = monthIdxOf(p.endDate.toISOString());
                    const start = Math.min(s, e), span = Math.abs(e - s) + 1;
                    const color = PROJECT_STATUS_BAR[p.status];
                    return (
                      <div key={p.id} className="flex items-center border-b border-border/40 last:border-0">
                        <div className="w-[220px] shrink-0 px-4 py-2">
                          <Link href={`/budget/projects/${p.id}`} className="block truncate text-xs font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                            {p.name}
                          </Link>
                        </div>
                        <div className="relative grid flex-1 grid-cols-12 py-2.5">
                          {MONTHS_SHORT.map((_, i) => <div key={i} className="h-5 border-l border-border/30" />)}
                          <div
                            className="absolute top-1/2 flex h-4 -translate-y-1/2 items-center overflow-hidden rounded-full"
                            style={{ left: `${(start / 12) * 100}%`, width: `${(span / 12) * 100}%`, background: `${color.replace(")", " / 0.2)")}` }}
                            title={`${p.name} · ทำจริง ${progress.resultPct}% · แผน ${progress.planPct}%`}
                          >
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, progress.resultPct)}%`, background: color }} />
                            {/* title attribute เมาส์เท่านั้น — คีย์บอร์ด/screen reader ไม่มีทางรู้ % จากแถบนี้
                                (audit เชิง a11y 2569-08-22) */}
                            <span className="sr-only">ทำจริง {progress.resultPct}% · แผน {progress.planPct}%</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {projects.length > TIMELINE_LIMIT && (
                <p className="border-t border-border px-5 py-2 text-2xs text-muted-foreground">
                  แสดง {TIMELINE_LIMIT} จาก {projects.length} โครงการ (เรียงตามวันเริ่ม) — ดูที่เหลือได้ที่หน้ารายการโครงการ
                </p>
              )}
            </Card>
          </>
        )}

        {/* minmax(0, ...) กัน bare fr ดันล้นแนวนอนถ้าเนื้อหาข้างในไม่ยอมหด — DESIGN.md §5 */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card className="p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">งบสะสม: แผน vs จ่ายจริง (รายเดือน)</h2>
            <CumulativeLine data={monthData} />
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 font-manrope text-sm font-semibold text-foreground">สัดส่วนงบตามหมวด</h2>
            <CategoryDonut data={donut} />
            <div className="mt-3 space-y-1.5">
              {sum.categories.filter((c) => c.plan > 0).map((c) => (
                <div key={c.id} className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.nameTh}</span>
                  <span className="tabular-nums text-foreground">{formatCurrency(c.plan)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="overflow-hidden p-0">
            <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">สรุปการใช้งบตามหมวด</h2>
            {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); เดิมไม่มี overflow-x-auto เลย */}
            <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr><th className="px-4 py-2 font-medium">หมวด</th><th className="px-4 py-2 text-right font-medium">งบ</th><th className="px-4 py-2 text-right font-medium">จองแล้ว</th><th className="px-4 py-2 text-right font-medium">จ่ายจริง</th><th className="px-4 py-2 text-right font-medium">คงเหลือ</th><th className="px-4 py-2 text-right font-medium">% ใช้</th></tr>
              </thead>
              <tbody>
                {sum.categories.map((c) => {
                  const rem = c.plan - c.obligated; const p = c.plan ? Math.round((c.obligated / c.plan) * 100) : 0;
                  return (
                    <tr key={c.id} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.nameTh}</span></td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(c.plan)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(c.committed)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(c.paid)}</td>
                      <td className={`px-4 py-2 text-right tabular-nums ${rem < 0 ? "text-destructive" : "text-foreground"}`}>{formatCurrency(rem)}</td>
                      <td className={`px-4 py-2 text-right tabular-nums ${p > 100 ? "text-destructive" : "text-muted-foreground"}`}>{p}%</td>
                    </tr>
                  );
                })}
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
                      <div><p className="text-muted-foreground">งบ</p><p className="tabular-nums text-foreground">{formatCurrency(c.plan)}</p></div>
                      <div><p className="text-muted-foreground">คงเหลือ</p><p className={`tabular-nums ${rem < 0 ? "text-destructive" : "text-foreground"}`}>{formatCurrency(rem)}</p></div>
                      <div><p className="text-muted-foreground">จองแล้ว</p><p className="tabular-nums text-foreground">{formatCurrency(c.committed)}</p></div>
                      <div><p className="text-muted-foreground">จ่ายจริง</p><p className="tabular-nums text-foreground">{formatCurrency(c.paid)}</p></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">การแจ้งเตือน</h2>
            {overBudget.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] px-3 py-3 text-xs text-primary">
                <CircleCheck className="h-4 w-4" /> ทุกหมวดยังอยู่ในกรอบงบ
              </div>
            ) : (
              <div className="space-y-2">
                {overBudget.map((c) => (
                  <Link key={c.id} href={`/budget/expenses?y=${year}`} className="flex items-start gap-2 rounded-xl border border-warm/25 bg-warm/[0.06] px-3 py-2.5 text-xs transition-colors hover:bg-warm/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warm" aria-hidden />
                    <span>
                      <span className="font-semibold text-foreground">หมวด {c.nameTh} ใช้เกินงบ</span>
                      <span className="block text-muted-foreground">ใช้ไปแล้ว {formatCurrency(c.obligated)} / งบ {formatCurrency(c.plan)} ({Math.round((c.obligated / c.plan) * 100)}%)</span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
    </PageShell>
  );
}
