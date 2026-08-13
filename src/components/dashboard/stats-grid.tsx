"use client";

import Link from "next/link";
import { Cpu, CheckCircle2, Wrench, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { AnimatedNumber } from "@/components/ui/animated-number";

interface Props {
  statusMap: Record<string, number>;
  total: number;
  warrantyCount?: number;
}

const accents = {
  blue: {
    beam: "via-blue-500/70",
    text: "text-blue-500 dark:text-blue-400",
    iconWrap: "border-blue-500/30 bg-gradient-to-br from-blue-500/30 to-violet-500/5",
    icon: "text-blue-500 dark:text-blue-400",
    glow: "rgba(60,120,255,0.30)",
  },
  green: {
    beam: "via-green-500/60",
    text: "text-green-600 dark:text-green-400",
    iconWrap: "border-green-500/25 bg-gradient-to-br from-green-500/30 to-emerald-500/5",
    icon: "text-green-600 dark:text-green-400",
    glow: "rgba(34,197,94,0.26)",
  },
  emerald: {
    beam: "via-emerald-500/60",
    text: "text-emerald-600 dark:text-emerald-400",
    iconWrap: "border-emerald-500/25 bg-gradient-to-br from-emerald-500/30 to-teal-500/5",
    icon: "text-emerald-600 dark:text-emerald-400",
    glow: "rgba(16,185,129,0.26)",
  },
  amber: {
    beam: "via-amber-500/60",
    text: "text-amber-600 dark:text-amber-400",
    iconWrap: "border-amber-500/25 bg-gradient-to-br from-amber-500/30 to-orange-500/5",
    icon: "text-amber-600 dark:text-amber-400",
    glow: "rgba(245,158,11,0.24)",
  },
  red: {
    beam: "via-red-500/60",
    text: "text-red-600 dark:text-red-400",
    iconWrap: "border-red-500/25 bg-gradient-to-br from-red-500/30 to-rose-500/5",
    icon: "text-red-600 dark:text-red-400",
    glow: "rgba(239,68,68,0.24)",
  },
} as const;

export function StatsGrid({ statusMap, total, warrantyCount = 0 }: Props) {
  const active = statusMap["active"] ?? 0;
  const repair = statusMap["repair"] ?? 0;

  const stats = [
    { label: "ทรัพย์สินทั้งหมด", value: total, sub: `${Object.keys(statusMap).length} สถานะ`, icon: Cpu, accent: accents.blue, href: undefined as string | undefined },
    { label: "ใช้งานอยู่", value: active, sub: total > 0 ? `${((active / total) * 100).toFixed(1)}% ของทั้งหมด` : "—", icon: CheckCircle2, accent: accents.emerald, href: undefined as string | undefined },
    { label: "ส่งซ่อม", value: repair, sub: repair > 0 ? "รอรับคืน" : "ไม่มีรายการ", icon: Wrench, accent: accents.amber, href: "/repairs" },
    { label: "ประกันหมดใน 90 วัน", value: warrantyCount, sub: warrantyCount > 0 ? "คลิกดูรายการ" : "ไม่มีรายการ", icon: AlertTriangle, accent: accents.red, href: "/alerts" },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat) => {
        // เฉพาะการ์ด "ประกันหมดใน 90 วัน" ตอนมีรายการค้างจริง — ไม่ใส่ทุกการ์ดเพราะความหมาย "ด่วน" จะเฟ้อ
        const isUrgent = stat.accent === accents.red && stat.value > 0;
        const cls = cn(
          "surface group relative block p-5",
          // .beam-ring ล้ำออกนอกกรอบโดยตั้งใจ (ดู globals.css) — overflow-hidden จะตัดมันทิ้ง
          !isUrgent && "overflow-hidden",
          stat.href && "surface-interactive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
        );
        const inner = (
          <>
          {isUrgent && <span className="beam-ring" aria-hidden="true" />}
          {/* Top beam */}
          <div className={cn("absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent", stat.accent.beam)} />
          {/* Hover glow — ทุกการ์ด (เดิมใส่เฉพาะการ์ดที่กดได้ ทำให้การ์ดในแถวเดียวกันตอบสนองไม่เหมือนกัน
              จนดูเหมือนบางใบเสีย) ส่วนที่สื่อว่า "กดได้" คือ surface-interactive (ยกตัว) + cursor-pointer */}
          <div
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            style={{ background: `radial-gradient(ellipse at top left, ${stat.accent.glow} 0%, transparent 65%)`, borderRadius: "inherit" }}
          />

          <div className="relative z-10 flex items-start justify-between">
            <div className="flex-1">
              <p className="mb-2 text-xs font-medium tracking-tight text-muted-foreground">{stat.label}</p>
              <p className={cn("font-manrope text-3xl font-bold tabular-nums tracking-tight", stat.accent.text)} style={{ textShadow: `0 0 22px ${stat.accent.glow}` }}>
                <AnimatedNumber value={stat.value} />
              </p>
              <p className="mt-1.5 text-xs tracking-tight text-muted-foreground">{stat.sub}</p>
            </div>
            <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border", stat.accent.iconWrap)} style={{ boxShadow: `0 0 18px -4px ${stat.accent.glow}, inset 0 1px 0 rgba(255,255,255,0.08)` }}>
              <stat.icon className={cn("h-[18px] w-[18px]", stat.accent.icon)} />
            </div>
          </div>
          </>
        );
        return stat.href
          ? <Link key={stat.label} href={stat.href} className={cls}>{inner}</Link>
          : <div key={stat.label} className={cls}>{inner}</div>;
      })}
    </div>
  );
}
