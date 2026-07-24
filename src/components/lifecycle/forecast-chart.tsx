"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

export function ForecastChart({ data }: { data: { fiscalYearBE: number; count: number; estimatedCost: number }[] }) {
  if (data.length === 0) return <p className="text-sm text-muted-foreground">ยังไม่มีข้อมูลพอสำหรับพยากรณ์ (ต้องมีวันรับเข้า)</p>;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="fiscalYearBE" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
          <YAxis tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
          <Tooltip
            formatter={(v: number, name) => name === "estimatedCost" ? [`${baht(v)} บาท`, "งบประมาณ"] : [v, "จำนวนเครื่อง"]}
            labelFormatter={(y) => `ปีงบ ${y}`}
            contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12 }}
          />
          <Bar dataKey="count" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
