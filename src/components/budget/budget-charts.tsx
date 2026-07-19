"use client";

import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useTheme } from "next-themes";

const MONTHS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
const fmtK = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}ล้าน` : Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}K` : String(n));
const fmtBaht = (n: number) => `฿${Math.round(n).toLocaleString()}`;

function TT({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="surface rounded-xl px-3 py-2 text-xs">
      {label && <p className="mb-1 font-semibold text-foreground">{label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-1.5 tabular-nums" style={{ color: p.color }}>
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} /> {p.name}: {fmtBaht(p.value)}
        </p>
      ))}
    </div>
  );
}

export function PlanActualBars({ data }: { data: { plan: number; actual: number }[] }) {
  const { resolvedTheme } = useTheme();
  const tick = resolvedTheme === "light" ? "#5b6b90" : "#8ea6d8";
  const rows = data.map((d, i) => ({ month: MONTHS[i], ...d }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={fmtK} tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<TT />} cursor={{ fill: "hsl(var(--muted-foreground) / 0.08)" }} />
        <Legend iconType="circle" iconSize={8} formatter={(v) => <span className="text-[11px] text-muted-foreground">{v}</span>} />
        <Bar dataKey="plan" name="แผน" fill="#8aa0c8" radius={[4, 4, 0, 0]} />
        <Bar dataKey="actual" name="จ่ายจริง" fill="#3c78ff" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CumulativeLine({ data }: { data: { plan: number; actual: number }[] }) {
  const { resolvedTheme } = useTheme();
  const tick = resolvedTheme === "light" ? "#5b6b90" : "#8ea6d8";
  let cp = 0, ca = 0;
  const rows = data.map((d, i) => { cp += d.plan; ca += d.actual; return { month: MONTHS[i], plan: cp, actual: ca }; });
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={fmtK} tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<TT />} />
        <Legend iconType="plainline" iconSize={14} formatter={(v) => <span className="text-[11px] text-muted-foreground">{v}</span>} />
        <Line type="monotone" dataKey="plan" name="แผนสะสม" stroke="#9aa7c8" strokeWidth={2} strokeDasharray="5 4" dot={false} />
        <Line type="monotone" dataKey="actual" name="จ่ายจริงสะสม" stroke="#3c78ff" strokeWidth={2.5} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonut({ data }: { data: { name: string; value: number; color: string }[] }) {
  const shown = data.filter((d) => d.value > 0);
  if (shown.length === 0) return <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">ยังไม่มีข้อมูลงบ</div>;
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie data={shown} cx="50%" cy="50%" innerRadius={56} outerRadius={90} paddingAngle={3} cornerRadius={6} dataKey="value" strokeWidth={0}>
          {shown.map((d) => <Cell key={d.name} fill={d.color} />)}
        </Pie>
        <Tooltip content={<TT />} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function YearlyBars({ data }: { data: { year: number; plan: number }[] }) {
  const { resolvedTheme } = useTheme();
  const tick = resolvedTheme === "light" ? "#5b6b90" : "#8ea6d8";
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <XAxis dataKey="year" tick={{ fontSize: 11, fill: tick }} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={fmtK} tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} width={44} />
        <Tooltip content={<TT />} cursor={{ fill: "hsl(var(--muted-foreground) / 0.08)" }} />
        <Bar dataKey="plan" name="งบรวม" fill="#3c78ff" radius={[5, 5, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
