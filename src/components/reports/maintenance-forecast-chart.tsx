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
  ReferenceLine,
} from "recharts";

interface ForecastDataPoint {
  year: number;
  cost: number;
}

interface MaintenanceForecastChartProps {
  data: ForecastDataPoint[];
  historicalAvg: number;
}

const AMBER = "hsl(38 92% 50%)";
const ORANGE = "hsl(25 95% 53%)";
const DEEP_ORANGE = "hsl(16 90% 48%)";
const COLORS = [AMBER, ORANGE, DEEP_ORANGE];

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

export function MaintenanceForecastChart({
  data,
  historicalAvg,
}: MaintenanceForecastChartProps) {
  if (!data.length) {
    return (
      <p className="py-8 text-center text-xs text-muted-foreground">
        ไม่มีข้อมูลพยากรณ์ค่าซ่อมบำรุง
      </p>
    );
  }

  const chartData = data.map((d) => ({
    name: `พ.ศ. ${d.year + 543}`,
    cost: d.cost,
  }));

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart
        data={chartData}
        margin={{ left: 12, right: 16, top: 24, bottom: 4 }}
        barCategoryGap="30%"
      >
        <defs>
          {COLORS.map((c, i) => (
            <linearGradient key={i} id={`mntGrad${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c} stopOpacity={0.98} />
              <stop offset="100%" stopColor={c} stopOpacity={0.35} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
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
          formatter={(v: number) => [formatFull(v), "ค่าซ่อมพยากรณ์"]}
          contentStyle={{
            background: "hsl(var(--card))",
            border: "1px solid hsl(var(--border))",
            borderRadius: 12,
            fontSize: 12,
          }}
          cursor={{ fill: "hsl(38 92% 50% / 0.08)" }}
        />
        {historicalAvg > 0 && (
          <ReferenceLine
            y={historicalAvg}
            stroke={ORANGE}
            strokeDasharray="5 4"
            strokeOpacity={0.7}
            label={{
              value: `เฉลี่ยย้อนหลัง ${formatThb(historicalAvg)}`,
              position: "insideTopRight",
              fontSize: 10,
              fill: "hsl(var(--muted-foreground))",
            }}
          />
        )}
        <Bar dataKey="cost" radius={[6, 6, 0, 0]}>
          <LabelList
            dataKey="cost"
            position="top"
            formatter={(v: number) => formatThb(v)}
            style={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
          />
          {chartData.map((_, i) => (
            <Cell key={i} fill={`url(#mntGrad${i % COLORS.length})`} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
