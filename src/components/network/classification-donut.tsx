"use client";

import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { HUD } from "@/lib/room-palette";

export type DonutSlice = { name: string; value: number; color: string };

/** Donut สัดส่วนอุปกรณ์ตามชนิด + legend เปอร์เซ็นต์ (สไตล์ HUD) */
export function ClassificationDonut({ data }: { data: DonutSlice[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const shown = data.filter((d) => d.value > 0);

  return (
    <div className="flex items-center gap-3">
      <div className="relative h-[104px] w-[104px] shrink-0">
        {total > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart aria-hidden="true" accessibilityLayer={false}>
              <Pie
                rootTabIndex={-1}
                data={shown}
                dataKey="value"
                innerRadius={34}
                outerRadius={50}
                paddingAngle={2}
                stroke="none"
                startAngle={90}
                endAngle={-270}
                isAnimationActive={false}
              >
                {shown.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-full border border-foreground/10 text-2xs" style={{ color: HUD.inkDim }}>
            ไม่มีข้อมูล
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-manrope text-xl font-bold leading-none tabular-nums" style={{ color: HUD.ink }}>{total}</span>
          <span className="text-2xs uppercase tracking-wider" style={{ color: HUD.inkDim }}>อุปกรณ์</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-1">
        {data.map((d) => {
          const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
          return (
            <li key={d.name} className="flex items-center gap-2 text-xs">
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: d.color }} />
              <span className="truncate text-foreground/80">{d.name}</span>
              <span className="ml-auto tabular-nums" style={{ color: HUD.inkDim }}>{pct}%</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
