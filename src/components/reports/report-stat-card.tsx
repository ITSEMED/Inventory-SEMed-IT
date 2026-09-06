"use client";

import { useId } from "react";
import { AreaChart, Area, ResponsiveContainer, Tooltip } from "recharts";
import { cn } from "@/lib/utils";
import { ChartTooltip, CHART_CURSOR_LINE } from "@/components/ui/chart-tooltip";

export type ReportStatTrendPoint = { key: string; label: string; value: number };
/** ทิศทางที่ตีความว่า "ดี" ของ metric นี้ — กำหนด badge ▲/▼ ให้เป็นเขียว/แดง
 *  goodUp = ค่าขึ้นคือดี (เช่น รับคืนแล้ว), goodDown = ค่าขึ้นคือไม่ดี (เช่น ซ่อมไม่ได้, ค่าใช้จ่าย),
 *  neutral = ไม่มีนัยดี/ไม่ดี (เช่น จำนวนงานทั้งหมด) — badge ยังโชว์ทิศทางแต่เป็นสีเทาเสมอ */
export type ReportStatTrendDirection = "goodUp" | "goodDown" | "neutral";

function badgeTone(direction: ReportStatTrendDirection, isUp: boolean, isDown: boolean) {
  if (!isUp && !isDown) return "text-muted-foreground bg-foreground/[0.06]";
  if (direction === "neutral") return "text-muted-foreground bg-foreground/[0.06]";
  const good = direction === "goodUp" ? isUp : isDown;
  return good ? "text-primary bg-primary/10" : "text-destructive bg-destructive/10";
}

/** การ์ดสรุปตัวเลขของหน้ารายงาน — ตัวเลขใหญ่ + badge %เทียบเดือนก่อนหน้า + เส้นแนวโน้มรายเดือน
 *  `trend` ต้องเรียงเก่า→ใหม่; ถ้าไม่ส่งมาหรือมีน้อยกว่า 2 จุด จะแสดงแค่การ์ดตัวเลขเฉย ๆ (ไม่มีกราฟ/badge)
 *  ใช้กรณีที่ metric เป็นสถานะ ณ ปัจจุบัน (เช่น "กำลังยืม") ไม่ใช่เหตุการณ์รายเดือนจริง */
export function ReportStatCard({
  label, value, accent = "hsl(var(--primary))", trend, direction = "neutral",
}: {
  label: string;
  value: string;
  accent?: string;
  trend?: ReportStatTrendPoint[];
  direction?: ReportStatTrendDirection;
}) {
  const gradId = `rsc-grad-${useId().replace(/:/g, "")}`;
  const points = trend ?? [];
  const hasTrend = points.length >= 2;
  const last = hasTrend ? points[points.length - 1].value : 0;
  const prev = hasTrend ? points[points.length - 2].value : 0;
  const delta = !hasTrend ? null : prev === 0 ? (last === 0 ? null : Infinity) : ((last - prev) / prev) * 100;
  const isUp = delta !== null && delta > 0;
  const isDown = delta !== null && delta < 0;

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-foreground/[0.02] p-3.5 pl-4">
      <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: accent }} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-0.5 font-manrope text-xl font-bold tabular-nums" style={{ color: accent }}>{value}</p>
        </div>
        {delta !== null && (
          <span className={cn("mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-2xs font-semibold tabular-nums", badgeTone(direction, isUp, isDown))}>
            {isUp ? "▲" : isDown ? "▼" : "–"}
            {delta === Infinity ? "ใหม่" : `${Math.abs(Math.round(delta))}%`}
          </span>
        )}
      </div>
      {hasTrend && (
        <div className="mt-2 h-8 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={accent} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Tooltip cursor={CHART_CURSOR_LINE} content={<ChartTooltip formatter={(e) => [String(e.value), (e.payload?.label as string) ?? ""]} />} />
              <Area type="monotone" dataKey="value" stroke={accent} strokeWidth={1.5} fill={`url(#${gradId})`} isAnimationActive={false} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
