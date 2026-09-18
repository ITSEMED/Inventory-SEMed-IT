"use client";

// ⚠️ PROTOTYPE — throwaway. 3 ตัวอย่างหน้า /budget/reports (wayfinder ticket #42) อ่านอย่างเดียว
// ไม่มีการ mutate ใด ๆ — ห้ามโปรโมทไฟล์นี้เข้า production ตรง ๆ (ต้องเขียนใหม่ให้ผ่านมาตรฐานจริงก่อน)

import { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";
import { STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { formatCurrency } from "@/lib/utils";
import { Wallet, CircleCheck, TrendingUp, Clock, Users, Building2, ArrowRight } from "lucide-react";
import { PlanActualBars, YearlyBars } from "@/components/budget/budget-charts-lazy";

const MONTHS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

export type ReportsPrototypeData = {
  year: number;
  totals: { plan: number; committed: number; paid: number; obligated: number };
  priorTotals: { plan: number };
  yearly: { year: number; plan: number }[];
  planByMonth: number[];
  paidByMonth: number[];
  categories: { id: number; nameTh: string; color: string; plan: number; committed: number; paid: number; obligated: number }[];
  planLines: { id: number; name: string; categoryNameTh: string; total: number; capex: string }[];
  expenses: { docNo: string; date: string; title: string; categoryNameTh: string; vendorName: string; net: number; status: string }[];
  vendorBreakdown: { name: string; total: number; count: number }[];
  projects: { id: number; name: string; status: string; startMonth: number; endMonth: number; planPct: number; resultPct: number }[];
};

const remainingOf = (d: ReportsPrototypeData) => d.totals.plan - d.totals.obligated;
const usedPctOf = (d: ReportsPrototypeData) => (d.totals.plan ? Math.round((d.totals.obligated / d.totals.plan) * 100) : 0);
const yoyDeltaPct = (d: ReportsPrototypeData) => (d.priorTotals.plan ? Math.round(((d.totals.plan - d.priorTotals.plan) / d.priorTotals.plan) * 100) : null);

const PROJECT_STATUS_BAR: Record<string, string> = {
  done: "hsl(var(--primary))", in_progress: "hsl(var(--primary))",
  pending: "hsl(var(--muted-foreground))", delayed: "hsl(var(--warm))",
};

function MiniProjectTimeline({ projects, year }: { projects: ReportsPrototypeData["projects"]; year: number }) {
  if (projects.length === 0) return <p className="px-4 py-6 text-center text-xs text-muted-foreground">ยังไม่มีโครงการในปีงบนี้</p>;
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="flex border-b border-border text-2xs text-muted-foreground">
          <div className="w-[200px] shrink-0 px-3 py-1.5 font-medium">โครงการ</div>
          <div className="grid flex-1 grid-cols-12">{MONTHS.map((m) => <div key={m} className="border-l border-border/40 px-1 py-1.5 text-center">{m}</div>)}</div>
        </div>
        {projects.slice(0, 6).map((p) => {
          const start = Math.min(p.startMonth, p.endMonth), span = Math.abs(p.endMonth - p.startMonth) + 1;
          const color = PROJECT_STATUS_BAR[p.status] ?? "hsl(var(--muted-foreground))";
          return (
            <div key={p.id} className="flex items-center border-b border-border/30 last:border-0">
              <div className="w-[200px] shrink-0 px-3 py-1.5">
                <Link href={`/budget/projects/${p.id}?y=${year}`} className="block truncate text-2xs font-medium text-foreground hover:text-primary hover:underline">{p.name}</Link>
              </div>
              <div className="relative grid flex-1 grid-cols-12 py-1.5">
                {MONTHS.map((_, i) => <div key={i} className="h-3.5 border-l border-border/25" />)}
                <div className="absolute top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-full" style={{ left: `${(start / 12) * 100}%`, width: `${(span / 12) * 100}%`, background: `${color.replace(")", " / 0.2)")}` }} title={`${p.name} · ทำจริง ${p.resultPct}% · แผน ${p.planPct}%`}>
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, p.resultPct)}%`, background: color }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CategoryTable({ categories, dense }: { categories: ReportsPrototypeData["categories"]; dense?: boolean }) {
  const grand = categories.reduce((s, c) => ({ plan: s.plan + c.plan, committed: s.committed + c.committed, paid: s.paid + c.paid, obligated: s.obligated + c.obligated }), { plan: 0, committed: 0, paid: 0, obligated: 0 });
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr><th className="px-4 py-2.5 font-medium">หมวด</th><th className="px-4 py-2.5 text-right font-medium">งบอนุมัติ</th>{!dense && <th className="px-4 py-2.5 text-right font-medium">จองแล้ว</th>}<th className="px-4 py-2.5 text-right font-medium">จ่ายจริง</th><th className="px-4 py-2.5 text-right font-medium">คงเหลือ</th><th className="px-4 py-2.5 text-right font-medium">% ใช้</th></tr>
        </thead>
        <tbody>
          {categories.map((c) => {
            const rem = c.plan - c.obligated, p = c.plan ? Math.round((c.obligated / c.plan) * 100) : 0;
            return (
              <tr key={c.id} className="border-b border-border/50 last:border-0">
                <td className="px-4 py-2"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: c.color }} />{c.nameTh}</span></td>
                <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(c.plan)}</td>
                {!dense && <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(c.committed)}</td>}
                <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{formatCurrency(c.paid)}</td>
                <td className={`px-4 py-2 text-right tabular-nums ${rem < 0 ? "text-destructive" : "text-foreground"}`}>{formatCurrency(rem)}</td>
                <td className={`px-4 py-2 text-right tabular-nums ${p > 100 ? "text-destructive" : "text-muted-foreground"}`}>{p}%</td>
              </tr>
            );
          })}
          <tr className="border-t-2 border-primary/30 bg-primary/[0.06] font-bold text-foreground">
            <td className="px-4 py-2.5">รวม</td>
            <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(grand.plan)}</td>
            {!dense && <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(grand.committed)}</td>}
            <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(grand.paid)}</td>
            <td className="px-4 py-2.5 text-right tabular-nums text-primary">{formatCurrency(grand.plan - grand.obligated)}</td>
            <td className="px-4 py-2.5 text-right tabular-nums">{grand.plan ? Math.round((grand.obligated / grand.plan) * 100) : 0}%</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ============================== VARIANT A — ภาพเดียวจบสำหรับผู้บริหาร ==============================
   ทุกอย่างอยู่ในหน้าเดียวไหลต่อกันตามลำดับความสำคัญ: ตัวเลขสรุป → กราฟรายเดือน → หมวด → โครงการ →
   รายละเอียดดิบ (พับเก็บ) — ไม่มีการนำทางเพิ่ม อ่านจากบนลงล่างจบในตัว เหมาะกับพิมพ์ทั้งหน้าตรง ๆ */
export function VariantA({ d }: { d: ReportsPrototypeData }) {
  const monthData = d.planByMonth.map((plan, i) => ({ plan, actual: d.paidByMonth[i] }));
  const delta = yoyDeltaPct(d);
  const [showDetail, setShowDetail] = useState(false);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatTile label="งบตามแผน" value={formatCurrency(d.totals.plan)} sub={`ปีงบ ${d.year}`} icon={Wallet} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="จองแล้ว" value={formatCurrency(d.totals.committed)} sub="ยังไม่จ่าย" icon={Clock} accent={STAT_TILE_ACCENTS.violet} />
        <StatTile label="จ่ายจริง" value={formatCurrency(d.totals.paid)} sub={`${d.totals.plan ? Math.round((d.totals.paid / d.totals.plan) * 100) : 0}% ของแผน`} icon={CircleCheck} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile label="คงเหลือ" value={formatCurrency(remainingOf(d))} sub={`ใช้ไป ${usedPctOf(d)}%`} icon={TrendingUp} accent={remainingOf(d) < 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.amber} />
        <StatTile label="เทียบปีก่อน" value={delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta}%`} sub={`ปีก่อน ${formatCurrency(d.priorTotals.plan)}`} icon={TrendingUp} accent={STAT_TILE_ACCENTS.sky} />
        <StatTile label="โครงการ" value={String(d.projects.length)} sub="โครงการปีนี้" icon={Building2} accent={STAT_TILE_ACCENTS.violet} />
      </div>

      <Card className="p-4">
        <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">งบแผน vs จ่ายจริง รายเดือน</h2>
        <PlanActualBars data={monthData} />
      </Card>

      <Card className="overflow-hidden p-0">
        <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">สรุปการใช้งบตามหมวด</h2>
        <CategoryTable categories={d.categories} />
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="font-manrope text-sm font-semibold text-foreground">โครงการปีนี้ ({d.projects.length})</h2>
          <Link href={`/budget/projects?y=${d.year}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">ดูทั้งหมด <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        <MiniProjectTimeline projects={d.projects} year={d.year} />
      </Card>

      <Card className="overflow-hidden p-0">
        <button type="button" onClick={() => setShowDetail((v) => !v)} className="flex w-full items-center justify-between px-5 py-4 text-left">
          <h2 className="font-manrope text-sm font-semibold text-foreground">รายละเอียดดิบ (แผนงบ/เบิกจ่าย/ผู้ขาย)</h2>
          <span className="text-xs text-primary">{showDetail ? "ซ่อน" : "แสดง"}</span>
        </button>
        {showDetail && (
          <div className="border-t border-border p-5 text-xs text-muted-foreground">
            แผนงบรายการ {d.planLines.length} รายการ · เบิกจ่าย {d.expenses.length} ใบ · ผู้ขาย {d.vendorBreakdown.length} ราย
            (ตัวอย่างนี้ไม่ได้ลงรายละเอียดดิบซ้ำกับที่มีอยู่แล้วในหน้าปัจจุบัน — จะยังคงอยู่ในไฟล์ส่งออกเสมอ)
          </div>
        )}
      </Card>
    </div>
  );
}

/* ============================== VARIANT B — สมุดรายงานแบบแท็บ ==============================
   แถบส่งออกลอยอยู่บนสุดตลอด ไม่ว่าจะสลับแท็บไหน — เนื้อหาแบ่งตาม "ชนิดข้อมูล" ไม่ใช่ตามผู้อ่าน
   เหมาะกับคนที่อยากได้ทุกมิติแต่ไม่อยากเลื่อนจอยาว ๆ */
export function VariantB({ d }: { d: ReportsPrototypeData }) {
  const [tab, setTab] = useState<"overview" | "monthly" | "projects" | "detail">("overview");
  const monthData = d.planByMonth.map((plan, i) => ({ plan, actual: d.paidByMonth[i] }));
  const tabs: { key: typeof tab; label: string }[] = [
    { key: "overview", label: "ภาพรวม" },
    { key: "monthly", label: "รายเดือน" },
    { key: "projects", label: "โครงการ" },
    { key: "detail", label: "รายละเอียด" },
  ];
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-1.5 p-2">
        {tabs.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${tab === t.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{t.label}</button>
        ))}
      </Card>

      {tab === "overview" && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatTile label="งบตามแผน" value={formatCurrency(d.totals.plan)} sub={`ปีงบ ${d.year}`} icon={Wallet} accent={STAT_TILE_ACCENTS.primary} />
            <StatTile label="จองแล้ว" value={formatCurrency(d.totals.committed)} sub="ยังไม่จ่าย" icon={Clock} accent={STAT_TILE_ACCENTS.violet} />
            <StatTile label="จ่ายจริง" value={formatCurrency(d.totals.paid)} sub="สะสมทั้งปี" icon={CircleCheck} accent={STAT_TILE_ACCENTS.emerald} />
            <StatTile label="คงเหลือ" value={formatCurrency(remainingOf(d))} sub={`ใช้ไป ${usedPctOf(d)}%`} icon={TrendingUp} accent={remainingOf(d) < 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.amber} />
            <StatTile label="โครงการ" value={String(d.projects.length)} sub="โครงการปีนี้" icon={Building2} accent={STAT_TILE_ACCENTS.violet} />
          </div>
          <Card className="overflow-hidden p-0">
            <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">สรุปการใช้งบตามหมวด</h2>
            <CategoryTable categories={d.categories} />
          </Card>
        </>
      )}

      {tab === "monthly" && (
        <>
          <Card className="p-4">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">งบแผน vs จ่ายจริง รายเดือน</h2>
            <PlanActualBars data={monthData} />
          </Card>
          <Card className="p-4">
            <h2 className="mb-3 font-manrope text-sm font-semibold text-foreground">งบรวมย้อนหลัง 4 ปี</h2>
            <YearlyBars data={d.yearly} />
          </Card>
        </>
      )}

      {tab === "projects" && (
        <>
          <Card className="overflow-hidden p-0">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="font-manrope text-sm font-semibold text-foreground">ไทม์ไลน์โครงการ ({d.projects.length})</h2>
              <Link href={`/budget/projects/gantt?y=${d.year}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Gantt เต็มรูปแบบ <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            <MiniProjectTimeline projects={d.projects} year={d.year} />
          </Card>
          <Card className="flex flex-wrap gap-2 p-4 text-xs text-muted-foreground">
            รายงานโครงการแบบเต็ม (PDCA/%Result/สถานะ) มีอยู่แล้วที่หน้าโครงการ —
            <Link href={`/budget/projects?y=${d.year}`} className="text-primary hover:underline">รายชื่อโครงการ (PDF)</Link> ·
            <Link href={`/budget/projects/gantt?y=${d.year}`} className="text-primary hover:underline">ภาพรวม Gantt (PDF)</Link>
          </Card>
        </>
      )}

      {tab === "detail" && (
        <>
          <Card className="overflow-hidden p-0">
            <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">แผนงบรายการ ({d.planLines.length})</h2>
            <div className="max-h-[280px] overflow-auto">
              <table className="w-full text-left text-xs"><tbody>{d.planLines.map((l) => <tr key={l.id} className="border-b border-border/40"><td className="px-4 py-2 text-foreground">{l.name}</td><td className="px-4 py-2 text-muted-foreground">{l.categoryNameTh}</td><td className="px-4 py-2 text-right tabular-nums">{formatCurrency(l.total)}</td></tr>)}</tbody></table>
            </div>
          </Card>
          <Card className="overflow-hidden p-0">
            <h2 className="border-b border-border px-5 py-4 font-manrope text-sm font-semibold text-foreground">ผู้ขาย ({d.vendorBreakdown.length})</h2>
            <div className="max-h-[280px] overflow-auto">
              <table className="w-full text-left text-xs"><tbody>{d.vendorBreakdown.map((v) => <tr key={v.name} className="border-b border-border/40"><td className="px-4 py-2 text-foreground">{v.name}</td><td className="px-4 py-2 text-muted-foreground">{v.count} ใบ</td><td className="px-4 py-2 text-right tabular-nums">{formatCurrency(v.total)}</td></tr>)}</tbody></table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

/* ============================== VARIANT C — แยกโซนตามผู้อ่าน ==============================
   จัดตาม "ใครอ่าน" ไม่ใช่ "ข้อมูลชนิดไหน" — 3 โซนสีต่างกันชัดเจน แต่ละโซนมีปุ่มส่งออกของตัวเอง
   ทดสอบตรง ๆ ว่าโมเดล "รายงานคนละใบ" ที่ถามไว้ตอนแรกใช่สิ่งที่ต้องการหรือไม่ */
export function VariantC({ d }: { d: ReportsPrototypeData }) {
  const delta = yoyDeltaPct(d);
  return (
    <div className="space-y-5">
      <Card className="overflow-hidden border-primary/30 p-0">
        <div className="flex items-center justify-between border-b border-primary/20 bg-primary/[0.06] px-5 py-3">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-bold text-primary"><Users className="h-4 w-4" /> สำหรับบอร์ด / ผู้บริหาร</h2>
          <button type="button" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">ดาวน์โหลดสรุปสำหรับบอร์ด (PDF)</button>
        </div>
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
          <StatTile label="งบตามแผน" value={formatCurrency(d.totals.plan)} sub={`ปีงบ ${d.year}`} icon={Wallet} accent={STAT_TILE_ACCENTS.primary} />
          <StatTile label="ใช้ไปแล้ว" value={`${usedPctOf(d)}%`} sub={formatCurrency(d.totals.obligated)} icon={TrendingUp} accent={usedPctOf(d) > 100 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.emerald} />
          <StatTile label="เทียบปีก่อน" value={delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta}%`} sub={formatCurrency(d.priorTotals.plan)} icon={TrendingUp} accent={STAT_TILE_ACCENTS.sky} />
          <StatTile label="โครงการ" value={String(d.projects.length)} sub={`${d.projects.filter((p) => p.status === "delayed").length} ล่าช้า`} icon={Building2} accent={STAT_TILE_ACCENTS.violet} />
        </div>
      </Card>

      <Card className="overflow-hidden border-emerald-500/30 p-0">
        <div className="flex items-center justify-between border-b border-emerald-500/20 bg-emerald-500/[0.06] px-5 py-3">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-bold text-primary"><Building2 className="h-4 w-4" /> สำหรับบัญชี / จัดซื้อ</h2>
          <div className="flex gap-2">
            <button type="button" className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground">CSV หมวด/ผู้ขาย</button>
            <button type="button" className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground">Excel ทั้งเล่ม</button>
          </div>
        </div>
        <div className="p-5">
          <CategoryTable categories={d.categories} dense />
          <h3 className="mb-2 mt-5 text-xs font-semibold text-foreground">ยอดจ่ายตามผู้ขาย</h3>
          <div className="max-h-[220px] overflow-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs"><tbody>{d.vendorBreakdown.map((v) => <tr key={v.name} className="border-b border-border/40 last:border-0"><td className="px-3 py-1.5 text-foreground">{v.name}</td><td className="px-3 py-1.5 text-muted-foreground">{v.count} ใบ</td><td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(v.total)}</td></tr>)}</tbody></table>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden border-border p-0">
        <div className="border-b border-border bg-muted/30 px-5 py-3">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-bold text-foreground"><Wallet className="h-4 w-4" /> สำหรับทีม IT เอง (ดูในระบบตรง ๆ ไม่ต้องส่งออก)</h2>
        </div>
        <div className="grid grid-cols-1 gap-0 p-0 lg:grid-cols-2">
          <div className="border-b border-border p-4 lg:border-b-0 lg:border-r">
            <h3 className="mb-2 text-xs font-semibold text-foreground">แผนงบรายการ ({d.planLines.length})</h3>
            <div className="max-h-[220px] overflow-auto"><table className="w-full text-left text-2xs"><tbody>{d.planLines.map((l) => <tr key={l.id} className="border-b border-border/30"><td className="px-2 py-1 text-foreground">{l.name}</td><td className="px-2 py-1 text-right tabular-nums">{formatCurrency(l.total)}</td></tr>)}</tbody></table></div>
          </div>
          <div className="p-4">
            <h3 className="mb-2 text-xs font-semibold text-foreground">เบิกจ่ายล่าสุด ({d.expenses.length})</h3>
            <div className="max-h-[220px] overflow-auto"><table className="w-full text-left text-2xs"><tbody>{d.expenses.slice(0, 20).map((e) => <tr key={e.docNo} className="border-b border-border/30"><td className="px-2 py-1 font-mono text-primary">{e.docNo}</td><td className="px-2 py-1 text-right tabular-nums">{formatCurrency(e.net)}</td></tr>)}</tbody></table></div>
          </div>
        </div>
      </Card>
    </div>
  );
}
