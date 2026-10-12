"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

/** กราฟจำนวนเครื่องที่ถึงรอบเปลี่ยนต่อปีงบ (ธีม nx) — สีมาจาก token ของธีม · ตัวเลขเดียวกันมีในตารางใต้กราฟเสมอ */
export function ForecastChart({ data }: { data: { fiscalYearBE: number; count: number; estimatedCost: number }[] }) {
  if (data.length === 0) return <p className="nxdm-note">ยังไม่มีข้อมูลพอสำหรับพยากรณ์ (ต้องมีวันรับเข้า)</p>;
  return (
    <div className="nxrt-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart aria-hidden="true" accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--nx-line)" vertical={false} />
          <XAxis dataKey="fiscalYearBE" tick={{ fontSize: 12.5 }} stroke="var(--nx-muted)" tickLine={false} />
          <YAxis tick={{ fontSize: 12.5 }} stroke="var(--nx-muted)" tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip
            content={
              <ChartTooltip
                labelFormatter={(y) => `ปีงบ ${y}`}
                formatter={(e) => e.name === "estimatedCost" ? [`${baht(Number(e.value))} บาท`, "งบประมาณ"] : [e.value, "จำนวนเครื่อง"]}
              />
            }
            cursor={CHART_CURSOR}
          />
          <Bar dataKey="count" fill="var(--nx-fill-b)" radius={[6, 6, 0, 0]} maxBarSize={64} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
