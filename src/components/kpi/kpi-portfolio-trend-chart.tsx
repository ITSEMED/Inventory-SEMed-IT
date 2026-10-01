"use client";

import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { ChartTooltip, CHART_CURSOR_LINE } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";
import type { PortfolioTrendPoint } from "@/lib/kpi/portfolio";

/**
 * แนวโน้ม % ผ่านเกณฑ์รวมทุก KPI รายเดือน (ต่อเดือน) — ซีรีส์เดียว ไม่ต้องมี legend
 * (dataviz skill: "a single series needs no legend box — the title names it")
 *
 * ไม่มี <ChartDataToggle> เพราะตาราง heatmap ในหน้าเดียวกัน "เป็น" มุมมองตารางของข้อมูลชุดนี้อยู่แล้ว
 * (นับข้อมูลเดียวกัน แค่รวมเป็นเปอร์เซ็นต์ต่อเดือนแทนที่จะกางเป็นรายตัวชี้วัด)
 */
export function KpiPortfolioTrendChart({ points }: { points: PortfolioTrendPoint[] }) {
  // เดือนที่ยังไม่จบแยกเป็นซีรีส์ของตัวเอง (เส้นประ + จุดกลวง) ต่อจากจุดก่อนหน้า — ค่าเดือนนั้นยังไม่นิ่ง
  const data = points.map((p, i) => ({
    ...p,
    done: p.inProgress ? null : p.passRate,
    partial: p.inProgress || points[i + 1]?.inProgress ? p.passRate : null,
  }));
  const hasAnyValue = points.some((p) => p.passRate != null);
  if (!hasAnyValue) {
    return <p className="py-8 text-center text-xs text-muted-foreground">ยังไม่มีข้อมูลพอจะวาดกราฟแนวโน้ม</p>;
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 8, left: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLOR.grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} />
          <YAxis tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} width={40} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
          <Tooltip
            content={
              <ChartTooltip
                formatter={(e) => {
                  const p = e.payload as PortfolioTrendPoint | undefined;
                  if (!p || p.passRate == null) return ["ยังไม่มีงวดที่ถึงกำหนด", "% ผ่านเกณฑ์"];
                  return [`${p.passRate}% (ผ่าน ${p.pass} · ไม่ผ่าน ${p.fail} · ยังไม่กรอก ${p.empty})${p.inProgress ? " — เดือนนี้ยังไม่จบ" : ""}`, "% ผ่านเกณฑ์"];
                }}
              />
            }
            cursor={CHART_CURSOR_LINE}
          />
          <Line type="monotone" dataKey="done" stroke={CHART_COLOR.primary} strokeWidth={2} dot={{ r: 3, fill: CHART_COLOR.primary }} activeDot={{ r: 5 }} connectNulls={false} />
          <Line type="monotone" dataKey="partial" stroke={CHART_COLOR.primary} strokeWidth={2} strokeDasharray="5 4" dot={(d: { cx?: number; cy?: number; index?: number; payload?: PortfolioTrendPoint }) =>
              // จุดกลวงเฉพาะเดือนที่ยังไม่จบ — จุดก่อนหน้าที่ซีรีส์นี้ใช้เป็นจุดเริ่มเส้นประ วาดโดยซีรีส์ "done" แล้ว
              d.payload?.inProgress && d.cx != null && d.cy != null
                ? <circle key={`ip-${d.index}`} cx={d.cx} cy={d.cy} r={3.5} fill="var(--card)" stroke={CHART_COLOR.primary} strokeWidth={2} />
                : <g key={`ip-${d.index}`} />
            } activeDot={{ r: 5 }} connectNulls={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
