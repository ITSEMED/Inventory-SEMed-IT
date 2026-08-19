"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

export function ForecastChart({ data }: { data: { fiscalYearBE: number; count: number; estimatedCost: number }[] }) {
  if (data.length === 0) return <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูลพอสำหรับพยากรณ์ (ต้องมีวันรับเข้า)</p>;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart aria-hidden="true" accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="fiscalYearBE" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
          <YAxis tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
          <Tooltip
            content={
              <ChartTooltip
                labelFormatter={(y) => `ปีงบ ${y}`}
                formatter={(e) => e.name === "estimatedCost" ? [`${baht(Number(e.value))} บาท`, "งบประมาณ"] : [e.value, "จำนวนเครื่อง"]}
              />
            }
            cursor={CHART_CURSOR}
          />
          <Bar dataKey="count" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
