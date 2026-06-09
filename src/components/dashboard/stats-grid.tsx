"use client";

import { Cpu, CheckCircle2, Wrench, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  statusMap: Record<string, number>;
  total: number;
  warrantyCount?: number;
}

const accents = {
  green: {
    beam: "via-green-500/60",
    text: "text-green-600 dark:text-green-400",
    iconWrap: "border-green-500/20 bg-green-500/10",
    icon: "text-green-600 dark:text-green-400",
    glow: "rgba(34,197,94,0.18)",
  },
  emerald: {
    beam: "via-emerald-500/60",
    text: "text-emerald-600 dark:text-emerald-400",
    iconWrap: "border-emerald-500/20 bg-emerald-500/10",
    icon: "text-emerald-600 dark:text-emerald-400",
    glow: "rgba(16,185,129,0.18)",
  },
  amber: {
    beam: "via-amber-500/60",
    text: "text-amber-600 dark:text-amber-400",
    iconWrap: "border-amber-500/20 bg-amber-500/10",
    icon: "text-amber-600 dark:text-amber-400",
    glow: "rgba(245,158,11,0.16)",
  },
  red: {
    beam: "via-red-500/60",
    text: "text-red-600 dark:text-red-400",
    iconWrap: "border-red-500/20 bg-red-500/10",
    icon: "text-red-600 dark:text-red-400",
    glow: "rgba(239,68,68,0.16)",
  },
} as const;

export function StatsGrid({ statusMap, total, warrantyCount = 0 }: Props) {
  const active = statusMap["active"] ?? 0;
  const repair = statusMap["repair"] ?? 0;

  const stats = [
    { label: "ทรัพย์สินทั้งหมด", value: total, sub: `${Object.keys(statusMap).length} สถานะ`, icon: Cpu, accent: accents.green },
    { label: "ใช้งานอยู่", value: active, sub: total > 0 ? `${((active / total) * 100).toFixed(1)}% ของทั้งหมด` : "—", icon: CheckCircle2, accent: accents.emerald },
    { label: "ส่งซ่อม", value: repair, sub: repair > 0 ? "รอรับคืน" : "ไม่มีรายการ", icon: Wrench, accent: accents.amber },
    { label: "ประกันหมดใน 90 วัน", value: warrantyCount, sub: warrantyCount > 0 ? "ดูรายละเอียดด้านล่าง" : "ไม่มีรายการ", icon: AlertTriangle, accent: accents.red },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat) => (
        <div key={stat.label} className="surface surface-interactive group relative overflow-hidden p-5">
          {/* Top beam */}
          <div className={cn("absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent", stat.accent.beam)} />
          {/* Hover glow */}
          <div
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            style={{ background: `radial-gradient(ellipse at top left, ${stat.accent.glow} 0%, transparent 65%)`, borderRadius: "inherit" }}
          />

          <div className="relative z-10 flex items-start justify-between">
            <div className="flex-1">
              <p className="mb-2 text-[11px] font-medium tracking-tight text-muted-foreground">{stat.label}</p>
              <p className={cn("font-manrope text-3xl font-bold tabular-nums tracking-tight", stat.accent.text)}>
                {stat.value.toLocaleString()}
              </p>
              <p className="mt-1.5 text-[11px] tracking-tight text-muted-foreground/80">{stat.sub}</p>
            </div>
            <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border", stat.accent.iconWrap)}>
              <stat.icon className={cn("h-[18px] w-[18px]", stat.accent.icon)} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
