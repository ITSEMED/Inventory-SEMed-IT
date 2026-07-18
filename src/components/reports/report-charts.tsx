"use client";

import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell,
} from "recharts";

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
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
        <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
        <XAxis type="number" tickFormatter={fmt} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
        <YAxis type="category" dataKey={nameKey} width={120} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} stroke="hsl(var(--border))" />
        <Tooltip
          formatter={(v: number) => fmt(v)}
          contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
        />
        <Bar dataKey={dataKey} radius={[0, 6, 6, 0]}>
          {data.map((_, i) => <Cell key={i} fill={colorful ? PALETTE[i % PALETTE.length] : color} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
