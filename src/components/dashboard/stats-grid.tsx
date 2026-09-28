"use client";

import Link from "next/link";
import { Cpu, CheckCircle2, Wrench, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";

interface Props {
  statusMap: Record<string, number>;
  total: number;
  warrantyCount?: number;
}

export function StatsGrid({ statusMap, total, warrantyCount = 0 }: Props) {
  const active = statusMap["active"] ?? 0;
  const repair = statusMap["repair"] ?? 0;

  const stats = [
    { label: "ทรัพย์สินทั้งหมด", value: total, sub: `${Object.keys(statusMap).length} สถานะ`, icon: Cpu, accent: STAT_TILE_ACCENTS.primary, href: undefined as string | undefined },
    { label: "ใช้งานอยู่", value: active, sub: total > 0 ? `${((active / total) * 100).toFixed(1)}% ของทั้งหมด` : "—", icon: CheckCircle2, accent: STAT_TILE_ACCENTS.emerald, href: undefined as string | undefined },
    { label: "ส่งซ่อม", value: repair, sub: repair > 0 ? "รอรับคืน" : "ไม่มีรายการ", icon: Wrench, accent: STAT_TILE_ACCENTS.amber, href: "/repairs" },
    { label: "ประกันหมดใน 90 วัน", value: warrantyCount, sub: warrantyCount > 0 ? "คลิกดูรายการ" : "ไม่มีรายการ", icon: AlertTriangle, accent: STAT_TILE_ACCENTS.red, href: "/alerts" },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {stats.map((stat) => {
        // เฉพาะการ์ด "ประกันหมดใน 90 วัน" ตอนมีรายการค้างจริง — ไม่ใส่ทุกการ์ดเพราะความหมาย "ด่วน" จะเฟ้อ
        const isUrgent = stat.accent === STAT_TILE_ACCENTS.red && stat.value > 0;
        const cls = cn(
          "surface group relative block p-3.5 sm:p-5",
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
              <p className={cn("kpi-value font-manrope tracking-tight", stat.accent.text)} style={{ textShadow: `0 0 22px ${stat.accent.glow}` }}>
                <AnimatedNumber value={stat.value} />
              </p>
              <p className="mt-1.5 text-xs tracking-tight text-muted-foreground">{stat.sub}</p>
            </div>
            <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border sm:h-10 sm:w-10 sm:rounded-xl", stat.accent.iconWrap)} style={{ boxShadow: `0 0 18px -4px ${stat.accent.glow}, inset 0 1px 0 rgba(255,255,255,0.08)` }}>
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
