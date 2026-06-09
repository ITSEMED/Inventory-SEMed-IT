"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

const COLORS = ["#06b6d4","#3b82f6","#8b5cf6","#10b981","#f59e0b","#f97316","#ec4899","#14b8a6","#84cc16","#a78bfa","#fb7185","#34d399","#fbbf24","#60a5fa","#c084fc"];

interface Props {
  data: { name: string; nameEn: string; value: number }[];
}

const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) => {
  if (active && payload?.length) {
    return (
      <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-xl">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-bold text-cyan-400">{payload[0].value}</p>
      </div>
    );
  }
  return null;
};

export function CategoryChart({ data }: Props) {
  const display = data.slice(0, 10).map((d) => ({
    ...d,
    shortName: d.name.length > 6 ? d.name.slice(0, 6) + "…" : d.name,
  }));

  return (
    <Card className="col-span-2">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold text-foreground">อุปกรณ์ตามประเภท</CardTitle>
        <p className="text-xs text-muted-foreground">จำนวนอุปกรณ์แยกตาม category (top 10)</p>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={display} barSize={20} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <XAxis dataKey="shortName" tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(6,182,212,0.05)" }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {display.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} fillOpacity={0.8} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
