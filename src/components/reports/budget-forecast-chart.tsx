"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  LabelList,
} from "recharts";

interface ForecastDataPoint {
  year: number;
  cost: number;
}

interface BudgetForecastChartProps {
  data: ForecastDataPoint[];
}

const CYAN = "hsl(185 96% 45%)";
const BLUE = "hsl(210 100% 56%)";
const TEAL = "hsl(172 66% 45%)";
const COLORS = [CYAN, BLUE, TEAL];

function formatThb(n: number) {
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toLocaleString("th-TH", { maximumFractionDigits: 1 })} ล้าน`;
  if (n >= 1_000)
    return `${(n / 1_000).toLocaleString("th-TH", { maximumFractionDigits: 0 })} K`;
  return n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
}

function formatFull(n: number) {
  return new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    minimumFractionDigits: 0,
  }).format(n);
}

export function BudgetForecastChart({ data }: BudgetForecastChartProps) {
  if (!data.length) {
    return (
      <p className="py-8 text-center text-xs text-muted-foreground">
        ไม่มีข้อมูลพยากรณ์งบประมาณ
      </p>
    );
  }

  const chartData = data.map((d) => ({
    name: `พ.ศ. ${d.year + 543}`,
    cost: d.cost,
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart
        data={chartData}
        margin={{ left: 12, right: 16, top: 24, bottom: 4 }}
        barCategoryGap="30%"
      >
        <defs>
          {COLORS.map((c, i) => (
            <linearGradient key={i} id={`budGrad${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c} stopOpacity={0.98} />
              <stop offset="100%" stopColor={c} stopOpacity={0.35} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid
          vertical={false}
          stroke="hsl(var(--border))"
          strokeDasharray="3 3"
        />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
          stroke="hsl(var(--border))"
        />
        <YAxis
          tickFormatter={formatThb}
          tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          stroke="hsl(var(--border))"
          width={72}
        />
        <Tooltip
          formatter={(v: number) => [formatFull(v), "งบประมาณ"]}
          contentStyle={{
            background: "hsl(var(--card))",
            border: "1px solid hsl(var(--border))",
            borderRadius: 12,
            fontSize: 12,
          }}
          cursor={{ fill: "hsl(var(--primary) / 0.06)" }}
        />
        <Bar dataKey="cost" radius={[6, 6, 0, 0]}>
          <LabelList
            dataKey="cost"
            position="top"
            formatter={(v: number) => formatThb(v)}
            style={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          {chartData.map((_, i) => (
            <Cell key={i} fill={`url(#budGrad${i % COLORS.length})`} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
