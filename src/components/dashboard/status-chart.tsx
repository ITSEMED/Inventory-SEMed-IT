"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";

const colorMap: Record<string, string> = {
  active:  "#10b981",
  spare:   "#06b6d4",
  repair:  "#f59e0b",
  retired: "#6b7280",
  lost:    "#ef4444",
};
const labelMap: Record<string, string> = {
  active: "ใช้งานอยู่", spare: "สำรอง", repair: "ส่งซ่อม", retired: "ยกเลิก", lost: "สูญหาย",
};

interface Props {
  statusMap: Record<string, number>;
}

const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: { name: string; value: number; payload: { color: string } }[] }) => {
  if (active && payload?.length) {
    return (
      <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-xl">
        <p className="text-xs font-medium text-foreground">{payload[0].name}</p>
        <p className="text-lg font-bold" style={{ color: payload[0].payload.color }}>{payload[0].value}</p>
      </div>
    );
  }
  return null;
};

export function StatusChart({ statusMap }: Props) {
  const data = Object.entries(statusMap)
    .filter(([, v]) => v > 0)
    .map(([key, value]) => ({ name: labelMap[key] ?? key, value, color: colorMap[key] ?? "#94a3b8" }));

  if (data.length === 0) {
    return (
      <Card className="col-span-1">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">สถานะอุปกรณ์</CardTitle>
        </CardHeader>
        <CardContent className="flex h-48 items-center justify-center">
          <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="col-span-1">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold text-foreground">สถานะอุปกรณ์</CardTitle>
        <p className="text-xs text-muted-foreground">แบ่งตาม status ปัจจุบัน</p>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie data={data} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={3} dataKey="value" strokeWidth={0}>
              {data.map((entry, i) => <Cell key={i} fill={entry.color} />)}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
            <Legend iconType="circle" iconSize={8} formatter={(v) => <span className="text-xs text-muted-foreground">{v}</span>} />
          </PieChart>
        </ResponsiveContainer>
        <div className="mt-2 space-y-1.5">
          {data.map((item) => (
            <div key={item.name} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-xs text-muted-foreground">{item.name}</span>
              </div>
              <span className="text-xs font-semibold tabular-nums text-foreground">{item.value}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
