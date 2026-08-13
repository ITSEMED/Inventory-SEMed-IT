"use client";

import { useEffect, useState } from "react";
import { HeartPulse } from "lucide-react";
import { cn } from "@/lib/utils";

const BAND_STYLE = {
  good: { chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400", ring: "stroke-emerald-400" },
  warn: { chip: "border-amber-500/30 bg-amber-500/10 text-amber-400", ring: "stroke-amber-400" },
  bad: { chip: "border-red-500/30 bg-red-500/10 text-red-400", ring: "stroke-red-400" },
} as const;

const R = 16;
const CIRC = 2 * Math.PI * R;

/** ไอคอนสุขภาพข้อมูลพร้อมวงแหวนคะแนน % — วงแหวนวิ่งเข้าตำแหน่งจริงหลัง mount เท่านั้น (กัน hydration flash) */
export function HealthScoreBadge({ score, band }: { score: number; band: keyof typeof BAND_STYLE }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const style = BAND_STYLE[band];
  const clamped = Math.min(Math.max(score, 0), 100);
  const offset = CIRC - (mounted ? clamped / 100 : 0) * CIRC;

  return (
    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
      <svg width="36" height="36" viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={R} fill="none" strokeWidth="2.5" className="stroke-border" />
        <circle
          cx="18"
          cy="18"
          r={R}
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          className={style.ring}
          style={{
            strokeDasharray: CIRC,
            strokeDashoffset: offset,
            transition: "stroke-dashoffset 1.1s cubic-bezier(.16,1,.3,1)",
          }}
        />
      </svg>
      <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl border", style.chip)}>
        <HeartPulse className="h-[18px] w-[18px]" />
      </span>
    </span>
  );
}
