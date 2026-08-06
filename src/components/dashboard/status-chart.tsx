"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { ASSET_STATUS_LABEL } from "@/lib/asset-status";
import { CHART_STATUS_COLOR } from "@/lib/chart-palette";
import { ChartDataToggle } from "@/components/ui/chart-data-toggle";

// สีสถานะดึงจากแหล่งกลาง (asset-status.ts) ผ่านพาเลตกราฟ — DESIGN.md §1 ระบุไฟล์นั้นเป็นแหล่งเดียว
// ของเดิมประกาศชุดสีของตัวเองที่นี่ ทำให้วงกลมบนหน้าแรกกับกราฟ/แผนที่หน้าอื่นสีไม่ตรงกัน
const colorMap: Record<string, string> = CHART_STATUS_COLOR;
const labelMap: Record<string, string> = ASSET_STATUS_LABEL;

interface Props {
  statusMap: Record<string, number>;
}

const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: { name: string; value: number; payload: { color: string } }[] }) => {
  if (active && payload?.length) {
    return (
      <div className="surface rounded-xl px-3 py-2">
        <p className="text-xs font-medium tracking-tight text-muted-foreground">{payload[0].name}</p>
        <p className="font-manrope text-xl font-bold tabular-nums" style={{ color: payload[0].payload.color }}>{payload[0].value}</p>
      </div>
    );
  }
  return null;
};

export function StatusChart({ statusMap }: Props) {
  const data = Object.entries(statusMap)
    .filter(([, v]) => v > 0)
    .map(([key, value]) => ({ name: labelMap[key] ?? key, value, color: colorMap[key] ?? "#71717a" }));

  // span ต้องมี breakpoint: ต่ำกว่า lg grid เป็น 1 คอลัมน์ ถ้าพี่น้อง (CategoryChart) ประกาศ
  // col-span-2 ไว้เปล่า ๆ จะเกิด implicit track ที่สอง แล้วการ์ดนี้จะได้แค่ track แรก = แคบกว่าเพื่อน
  return (
    <div className="surface hairline-top relative overflow-hidden lg:col-span-1">
      <div className="border-b border-border px-5 py-4">
        <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">สถานะอุปกรณ์</h2>
        <p className="text-xs tracking-tight text-muted-foreground">แบ่งตาม status ปัจจุบัน</p>
      </div>

      <div className="p-5">
        {data.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
          </div>
        ) : (
          <ChartDataToggle rows={data}>
            <div style={{ filter: "drop-shadow(0 0 20px rgba(79,139,255,0.5))" }}>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <defs>
                  {data.map((entry, i) => (
                    <linearGradient key={i} id={`stGrad${i}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={entry.color} stopOpacity={1} />
                      <stop offset="100%" stopColor={entry.color} stopOpacity={0.55} />
                    </linearGradient>
                  ))}
                </defs>
                <Pie data={data} cx="50%" cy="50%" innerRadius={52} outerRadius={78} paddingAngle={4} cornerRadius={8} dataKey="value" strokeWidth={0}>
                  {data.map((entry, i) => <Cell key={i} fill={`url(#stGrad${i})`} />)}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
                <Legend iconType="circle" iconSize={7} formatter={(v) => <span className="text-xs tracking-tight text-muted-foreground">{v}</span>} />
              </PieChart>
            </ResponsiveContainer>
            </div>
            <div className="mt-3 space-y-1.5">
              {data.map((item) => (
                <div key={item.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-xs tracking-tight text-muted-foreground">{item.name}</span>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-foreground">{item.value}</span>
                </div>
              ))}
            </div>
          </ChartDataToggle>
        )}
      </div>
    </div>
  );
}
