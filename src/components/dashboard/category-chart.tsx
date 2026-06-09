"use client";

import { useTheme } from "next-themes";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

const COLORS = ["#22c55e","#3b82f6","#8b5cf6","#10b981","#f59e0b","#f97316","#ec4899","#14b8a6","#84cc16","#a855f7","#f43f5e","#0ea5e9","#eab308","#6366f1","#22d3ee"];

interface Props {
  data: { name: string; nameEn: string; value: number }[];
}

const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) => {
  if (active && payload?.length) {
    return (
      <div className="surface rounded-xl px-3 py-2">
        <p className="text-[11px] tracking-tight text-muted-foreground">{label}</p>
        <p className="font-manrope text-xl font-bold tabular-nums text-primary">{payload[0].value}</p>
      </div>
    );
  }
  return null;
};

export function CategoryChart({ data }: Props) {
  const { resolvedTheme } = useTheme();
  const tick = resolvedTheme === "light" ? "#52525b" : "#a1a1aa";

  const display = data.slice(0, 10).map((d) => ({
    ...d,
    shortName: d.name.length > 6 ? d.name.slice(0, 6) + "…" : d.name,
  }));

  return (
    <div className="surface hairline-top relative col-span-2 overflow-hidden">
      <div className="border-b border-border px-5 py-4">
        <p className="font-manrope text-sm font-semibold tracking-tight text-foreground">อุปกรณ์ตามประเภท</p>
        <p className="text-[11px] tracking-tight text-muted-foreground">จำนวนอุปกรณ์แยกตาม category (top 10)</p>
      </div>

      <div className="p-5">
        {data.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={display} barSize={18} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <XAxis dataKey="shortName" tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: "hsl(var(--muted-foreground) / 0.08)", radius: 6 }} />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {display.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} fillOpacity={0.88} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
