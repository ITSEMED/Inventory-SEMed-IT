"use client";

import type { ComponentProps } from "react";
import { CHART_COLOR, CHART_SERIES } from "@/lib/chart-palette";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";

import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";

const MONTHS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
const fmtK = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}ล้าน` : Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}K` : String(n));
const fmtBaht = (n: number) => `฿${Math.round(n).toLocaleString()}`;

function TT(props: ComponentProps<typeof ChartTooltip>) {
  return <ChartTooltip {...props} formatter={(e) => [fmtBaht(Number(e.value)), e.name]} />;
}

export function PlanActualBars({ data }: { data: { plan: number; actual: number }[] }) {
  const rows = data.map((d, i) => ({ month: MONTHS[i], ...d }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart aria-hidden="true" accessibilityLayer={false} data={rows} barGap={2} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <XAxis dataKey="month" tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={fmtK} tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<TT />} cursor={CHART_CURSOR} />
        <Legend iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
        <Bar dataKey="plan" name="แผน" fill={CHART_SERIES.plan} radius={[4, 4, 0, 0]} />
        <Bar dataKey="actual" name="จ่ายจริง" fill={CHART_SERIES.actual} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CumulativeLine({ data }: { data: { plan: number; actual: number }[] }) {
  let cp = 0, ca = 0;
  const rows = data.map((d, i) => { cp += d.plan; ca += d.actual; return { month: MONTHS[i], plan: cp, actual: ca }; });
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart aria-hidden="true" accessibilityLayer={false} data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <XAxis dataKey="month" tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={fmtK} tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<TT />} />
        <Legend iconType="plainline" iconSize={14} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
        <Line type="monotone" dataKey="plan" name="แผนสะสม" stroke={CHART_SERIES.plan} strokeWidth={2} strokeDasharray="5 4" dot={false} />
        <Line type="monotone" dataKey="actual" name="จ่ายจริงสะสม" stroke={CHART_SERIES.actual} strokeWidth={2.5} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/**
 * Trend % ความคืบหน้าสะสมรายเดือนของโครงการ — Plan vs Actual
 * ต่างจาก CumulativeLine ด้านบนตรงที่หน่วยเป็นเปอร์เซ็นต์ (ไม่ใช่บาท) และ Actual เกิน 100% ได้
 * ตามกติกาการนับแบบผ่อนของโมดูลโครงการ จึงไม่ล็อกโดเมนแกน Y ไว้ที่ 100
 */
export function ProjectTrendLine({ data }: { data: { planPct: number; actualPct: number }[] }) {
  const rows = data.map((d, i) => ({ month: MONTHS[i], plan: d.planPct, actual: d.actualPct }));
  const max = Math.max(100, ...rows.map((r) => Math.max(r.plan, r.actual)));
  return (
    <ResponsiveContainer width="100%" height={260}>
      {/* left:0 + width:48 — ป้ายแกน Y ที่นี่ยาวกว่ากราฟบาทตัวอื่น ("100%" ยาวกว่า "75%") ถ้าดัน margin
          ติดลบแบบกราฟอื่น เลข 1 ของ 100% จะโดนตัดจนอ่านเป็น "00%" */}
      <LineChart aria-hidden="true" accessibilityLayer={false} data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <XAxis dataKey="month" tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} />
        <YAxis domain={[0, max]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} width={48} />
        <Tooltip content={<ChartTooltip formatter={(e) => [`${Number(e.value)}%`, e.name]} />} />
        <Legend iconType="plainline" iconSize={14} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
        <Line type="monotone" dataKey="plan" name="แผนสะสม" stroke={CHART_SERIES.plan} strokeWidth={2} strokeDasharray="5 4" dot={false} />
        <Line type="monotone" dataKey="actual" name="ผลจริงสะสม" stroke={CHART_SERIES.actual} strokeWidth={2.5} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/**
 * โดนัทสถานะโครงการ — หน่วยเป็น "จำนวนโครงการ" ไม่ใช่เงิน
 *
 * เขียนแยกจาก CategoryDonut โดยตั้งใจ ถึงหน้าตาจะคล้ายกัน: CategoryDonut ไม่มี legend ในตัว
 * (หน้าเพจเรนเดอร์เอง) และ tooltip ฟอร์แมตเป็นบาท — เอามาใช้กับจำนวนโครงการจะได้ "฿1" กับวงแหวน
 * ที่ไม่มีป้ายบอกว่าสีไหนคือสถานะอะไรเลย
 */
export function ProjectStatusDonut({ data }: { data: { name: string; value: number; color: string }[] }) {
  const shown = data.filter((d) => d.value > 0);
  if (shown.length === 0) return <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">ยังไม่มีโครงการ</div>;
  const total = shown.reduce((s, d) => s + d.value, 0);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="relative h-[200px] w-[200px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart aria-hidden="true" accessibilityLayer={false}>
            <Pie rootTabIndex={-1} data={shown} cx="50%" cy="50%" innerRadius={52} outerRadius={84} paddingAngle={3} cornerRadius={6} dataKey="value" strokeWidth={0}>
              {shown.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <Tooltip content={<ChartTooltip formatter={(e) => [`${Number(e.value)} โครงการ`, e.name]} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-manrope text-xl font-bold tabular-nums text-foreground">{total}</span>
          <span className="text-2xs text-muted-foreground">โครงการ</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-1.5">
        {shown.map((d) => (
          <li key={d.name} className="flex items-center gap-2 text-xs">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{d.name}</span>
            <span className="shrink-0 tabular-nums font-semibold text-foreground">{d.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Plan vs Actual เทียบรายโครงการ (หน่วยเป็น %) — ใช้บนแดชบอร์ดงบ
 * ต่างจาก PlanActualBars ด้านบนที่เป็นยอดเงินรายเดือน อันนี้เป็นเปอร์เซ็นต์ความคืบหน้าต่อโครงการ
 * และ Actual เกิน 100% ได้ตามกติกาแบบผ่อน จึงไม่ล็อกโดเมนแกน Y
 */
export function ProjectPlanActualBars({ data }: { data: { name: string; planPct: number; actualPct: number }[] }) {
  const max = Math.max(100, ...data.map((d) => Math.max(d.planPct, d.actualPct)));
  // ชื่อโครงการยาวกว่าชื่อเดือนมาก — ตัดให้สั้นบนแกน แล้วโชว์ชื่อเต็มใน tooltip แทน
  const short = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);
  return (
    <ResponsiveContainer width="100%" height={Math.max(240, data.length * 42 + 60)}>
      <BarChart aria-hidden="true" accessibilityLayer={false} data={data} layout="vertical" barGap={2}
        margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
        <XAxis type="number" domain={[0, max]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" tickFormatter={short} tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} width={130} />
        <Tooltip content={<ChartTooltip formatter={(e) => [`${Number(e.value)}%`, e.name]} />} cursor={CHART_CURSOR} />
        <Legend iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
        <Bar dataKey="planPct" name="แผน" fill={CHART_SERIES.plan} radius={[0, 4, 4, 0]} />
        <Bar dataKey="actualPct" name="ผลจริง" fill={CHART_SERIES.actual} radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonut({ data }: { data: { name: string; value: number; color: string }[] }) {
  const shown = data.filter((d) => d.value > 0);
  if (shown.length === 0) return <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">ยังไม่มีข้อมูลงบ</div>;
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart aria-hidden="true" accessibilityLayer={false}>
        <Pie rootTabIndex={-1} data={shown} cx="50%" cy="50%" innerRadius={56} outerRadius={90} paddingAngle={3} cornerRadius={6} dataKey="value" strokeWidth={0}>
          {shown.map((d) => <Cell key={d.name} fill={d.color} />)}
        </Pie>
        <Tooltip content={<TT />} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function YearlyBars({ data }: { data: { year: number; plan: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart aria-hidden="true" accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <XAxis dataKey="year" tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={fmtK} tick={{ fontSize: 12, fill: CHART_COLOR.tick }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<TT />} cursor={CHART_CURSOR} />
        <Bar dataKey="plan" name="งบรวม" fill={CHART_SERIES.total} radius={[5, 5, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
