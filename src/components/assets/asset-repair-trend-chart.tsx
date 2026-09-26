"use client";

import {
  ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { ChartTooltip, CHART_CURSOR } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrency } from "@/lib/utils";
import type { TrendPoint } from "@/lib/asset-repair-trend";

/**
 * แนวโน้มงานซ่อม/บำรุง + ค่าใช้จ่ายรายเดือน (12 เดือน) ของอุปกรณ์ชิ้นเดียว — แท่ง=จำนวนครั้ง
 * (แกนซ้าย) เส้น=ค่าใช้จ่าย (แกนขวา) ใช้ร่วมกันทั้งหน้าอุปกรณ์และหน้าใบซ่อม (แท็บ "ประวัติเครื่องนี้")
 *
 * ไม่มี <ChartDataToggle> เพราะคอมโพเนนต์นั้นทำตาราง "สัดส่วน %" ของค่าชุดเดียว ใส่กับกราฟ 2 ชุด
 * คนละหน่วย (ครั้ง vs บาท) แล้วคอลัมน์สัดส่วนไม่มีความหมาย — ผู้เรียกที่ต้องให้พิมพ์ได้/ดูตัวเลขได้
 * ควรวางตาราง 12 เดือนแบบ `.print-only` คู่กันแทน (ดู DESIGN.md §11 + เหตุผลเดียวกับ kpi-trend-chart.tsx)
 *
 * ⚠️ กราฟนี้ต้องอยู่ใน `.screen-only` เสมอเมื่อวางในหน้าที่พิมพ์ได้ (`.print-root`) — ห้ามให้ติดไปบน
 * กระดาษ เพราะ Recharts ที่ไม่มีความกว้างจริงตอนพิมพ์จะวาดว่างเปล่า/ผิดสัดส่วน
 */
export function AssetRepairTrendChart({ points }: { points: TrendPoint[] }) {
  const hasAny = points.some((p) => p.count > 0 || p.cost > 0);
  if (!hasAny) {
    return (
      <EmptyState
        title="ยังไม่มีประวัติซ่อม/บำรุงในช่วง 12 เดือนที่ผ่านมา"
        description="เมื่อมีการเปิดใบซ่อม บันทึกช่างเข้าซ่อม หรือเปลี่ยนหมึก/แบตเตอรี่ จะแสดงแนวโน้มที่นี่"
      />
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 8, left: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLOR.grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} />
          <YAxis
            yAxisId="count"
            allowDecimals={false}
            tick={{ fontSize: 12 }}
            stroke={CHART_COLOR.tick}
            width={28}
          />
          <YAxis
            yAxisId="cost"
            orientation="right"
            tick={{ fontSize: 12 }}
            stroke={CHART_COLOR.tick}
            width={56}
            tickFormatter={(v: number) => formatCurrency(v)}
          />
          <Tooltip
            content={
              <ChartTooltip
                formatter={(entry) => {
                  if (entry.name === "จำนวนครั้ง") return [`${entry.value} ครั้ง`, entry.name];
                  return [formatCurrency(Number(entry.value ?? 0)), entry.name];
                }}
              />
            }
            cursor={CHART_CURSOR}
          />
          <Bar yAxisId="count" dataKey="count" name="จำนวนครั้ง" fill={CHART_COLOR.primary} radius={[4, 4, 0, 0]} />
          <Line
            yAxisId="cost"
            type="monotone"
            dataKey="cost"
            name="ค่าใช้จ่าย"
            stroke={CHART_COLOR.warm}
            strokeWidth={2.5}
            dot={{ r: 3, fill: CHART_COLOR.warm }}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
