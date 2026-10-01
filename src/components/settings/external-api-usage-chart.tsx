"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from "recharts";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";

/** แท่งซ้อน สำเร็จ (เขียว) กับ ผิดพลาด (แดง) ต่อวัน — ไม่ใช้ <> Fragment ในกราฟ (Recharts ไม่เดินเข้า) */
export function ExternalApiUsageChart({ series }: { series: { day: string; label: string; ok: number; error: number }[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={series} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLOR.grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} interval="preserveStartEnd" />
          <YAxis tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} width={36} allowDecimals={false} />
          <Tooltip
            content={<ChartTooltip formatter={(e) => [`${e.value ?? 0} ครั้ง`, e.name ?? ""]} />}
            cursor={{ fill: "hsl(var(--foreground) / 0.04)" }}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="ok" name="สำเร็จ" stackId="a" fill={CHART_COLOR.primary} />
          <Bar dataKey="error" name="ผิดพลาด" stackId="a" fill={CHART_COLOR.danger} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
