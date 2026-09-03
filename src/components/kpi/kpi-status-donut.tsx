"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { ChartDataToggle } from "@/components/ui/chart-data-toggle";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";

/**
 * โดนัทสัดส่วนสถานะ KPI รวมทั้งปี (ผ่าน/ไม่ผ่าน/ยังไม่กรอก) — เสริม stat tile ตัวเลขที่มีอยู่แล้ว
 * ไม่ได้แทนที่ (ตกลงกับผู้ใช้ 2569-09-03 ผ่าน /grilling) — นับประชากรเดียวกับ stat tile เป๊ะ คือทุก
 * งวดที่ effective ของ KPI ทุก cadence (ต่างจาก KpiPortfolioTrendChart ที่นับเฉพาะรายเดือน)
 *
 * สีดึงจาก CHART_COLOR ให้ตรงกับ KPI_STATUS_META (pass=primary, fail=destructive/danger,
 * empty=warm) — ห้ามตั้งสีเองแยกจากที่ตารางภาพรวมใช้ ไม่งั้นสีในโดนัทกับสีในตาราง heatmap ไม่ตรงกัน
 */
export function KpiStatusDonut({ pass, fail, empty }: { pass: number; fail: number; empty: number }) {
  const data = [
    { name: "ถึงเป้า", value: pass, color: CHART_COLOR.primary },
    { name: "ไม่ถึงเป้า", value: fail, color: CHART_COLOR.danger },
    { name: "ยังไม่กรอก", value: empty, color: CHART_COLOR.warm },
  ].filter((d) => d.value > 0);

  if (data.length === 0) {
    return <p className="py-8 text-center text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>;
  }

  return (
    <ChartDataToggle rows={data}>
      <ResponsiveContainer width="100%" height={180}>
        <PieChart aria-hidden="true" accessibilityLayer={false}>
          <Pie rootTabIndex={-1} data={data} cx="50%" cy="50%" innerRadius={48} outerRadius={72} paddingAngle={4} cornerRadius={6} dataKey="value" strokeWidth={0}>
            {data.map((entry, i) => <Cell key={i} fill={entry.color} />)}
          </Pie>
          <Tooltip content={<ChartTooltip hideLabel formatter={(e) => [e.value, e.name]} />} />
          <Legend iconType="circle" iconSize={7} formatter={(v) => <span className="text-xs tracking-tight text-muted-foreground">{v}</span>} />
        </PieChart>
      </ResponsiveContainer>
    </ChartDataToggle>
  );
}
