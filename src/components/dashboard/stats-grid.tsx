"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Cpu, CheckCircle2, Wrench, AlertTriangle, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  statusMap: Record<string, number>;
  total: number;
  warrantyCount?: number;
}

export function StatsGrid({ statusMap, total, warrantyCount = 0 }: Props) {
  const active  = statusMap["active"]  ?? 0;
  const repair  = statusMap["repair"]  ?? 0;

  const stats = [
    {
      label: "ทรัพย์สินทั้งหมด",
      value: total.toLocaleString(),
      sub: `${Object.keys(statusMap).length} สถานะ`,
      positive: true,
      icon: Cpu,
      color: "cyan",
    },
    {
      label: "ใช้งานอยู่",
      value: active.toLocaleString(),
      sub: total > 0 ? `${((active / total) * 100).toFixed(1)}% ของทั้งหมด` : "-",
      positive: true,
      icon: CheckCircle2,
      color: "emerald",
    },
    {
      label: "ส่งซ่อม",
      value: repair.toLocaleString(),
      sub: repair > 0 ? "รอรับคืน" : "ไม่มีรายการ",
      positive: repair === 0,
      icon: Wrench,
      color: "amber",
    },
    {
      label: "ประกันหมดใน 90 วัน",
      value: warrantyCount.toLocaleString(),
      sub: warrantyCount > 0 ? "ดูรายละเอียดด้านล่าง" : "ไม่มีรายการ",
      positive: warrantyCount === 0,
      icon: AlertTriangle,
      color: "red",
    },
  ];

  const colorMap = {
    cyan:    { glow: "shadow-cyan-500/10",    ring: "ring-cyan-500/20",    bg: "bg-cyan-500/10",    icon: "text-cyan-400",    val: "text-cyan-400",    line: "from-transparent via-cyan-400 to-transparent" },
    emerald: { glow: "shadow-emerald-500/10", ring: "ring-emerald-500/20", bg: "bg-emerald-500/10", icon: "text-emerald-400", val: "text-emerald-400", line: "from-transparent via-emerald-400 to-transparent" },
    amber:   { glow: "shadow-amber-500/10",   ring: "ring-amber-500/20",   bg: "bg-amber-500/10",   icon: "text-amber-400",   val: "text-amber-400",   line: "from-transparent via-amber-400 to-transparent" },
    red:     { glow: "shadow-red-500/10",     ring: "ring-red-500/20",     bg: "bg-red-500/10",     icon: "text-red-400",     val: "text-red-400",     line: "from-transparent via-red-400 to-transparent" },
  };

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat) => {
        const c = colorMap[stat.color as keyof typeof colorMap];
        return (
          <Card key={stat.label} className={cn("relative overflow-hidden border-border transition-all hover:shadow-lg", c.glow, `hover:ring-1 ${c.ring}`)}>
            <div className={cn("absolute inset-x-0 top-0 h-px opacity-50 bg-gradient-to-r", c.line)} />
            <CardContent className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                  <p className={cn("mt-1 text-3xl font-bold tabular-nums", c.val)}>{stat.value}</p>
                  <p className={cn("mt-1 flex items-center gap-1 text-xs", stat.positive ? "text-emerald-400" : "text-muted-foreground")}>
                    {stat.positive && <TrendingUp className="h-3 w-3" />}
                    {stat.sub}
                  </p>
                </div>
                <div className={cn("rounded-xl p-2.5", c.bg)}>
                  <stat.icon className={cn("h-5 w-5", c.icon)} />
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
