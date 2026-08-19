"use client";

import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, PieChart, Pie, Legend,
} from "recharts";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";

// พาเลตต์ Nebula (น้ำเงิน→ม่วง→cyan→ส้ม→ชมพู)
const PRIMARY = "hsl(222 100% 62%)";
const PALETTE = ["#3c78ff", "#7c6bff", "#22d3ee", "#a06bff", "#ff7a2d", "#60a5fa", "#f472b6", "#818cf8"];

function fmt(n: number) {
  return new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);
}

export function BarReport({
  data, dataKey = "value", nameKey = "name", color = PRIMARY, colorful = false, height = 260,
}: {
  data: { name: string; value: number }[];
  dataKey?: string; nameKey?: string; color?: string; colorful?: boolean; height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart aria-hidden="true" accessibilityLayer={false} data={data} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
        <defs>
          <linearGradient id="repGradSolid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={color} stopOpacity={0.95} />
            <stop offset="100%" stopColor={color} stopOpacity={0.4} />
          </linearGradient>
          {PALETTE.map((c, i) => (
            <linearGradient key={i} id={`repGrad${i}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={c} stopOpacity={0.95} />
              <stop offset="100%" stopColor={c} stopOpacity={0.4} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
        <XAxis type="number" tickFormatter={fmt} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
        <YAxis type="category" dataKey={nameKey} width={120} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
        <Tooltip
          content={<ChartTooltip formatter={(e) => fmt(Number(e.value))} />}
          cursor={CHART_CURSOR}
        />
        <Bar dataKey={dataKey} radius={[0, 6, 6, 0]}>
          {data.map((_, i) => <Cell key={i} fill={colorful ? `url(#repGrad${i % PALETTE.length})` : "url(#repGradSolid)"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** สัดส่วนต้นทุนแยกตามหมวด (เช่นแผนก) — สีจากพาเลตต์เดียวกับ BarReport (color-blind-friendly, มีค่าตัวเลขกำกับ ไม่ใช้สีอย่างเดียว) */
export function PieReport({ data, height = 280 }: { data: { name: string; value: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart aria-hidden="true" accessibilityLayer={false}>
        <Pie rootTabIndex={-1} data={data} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2}>
          {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
        </Pie>
        <Tooltip content={<ChartTooltip hideLabel formatter={(e) => [fmt(Number(e.value)), e.name]} />} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}
