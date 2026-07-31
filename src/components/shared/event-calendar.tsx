"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type CalendarEvent = {
  key: string;
  date: string; // ISO date — วันเริ่ม (event จุดเดียว = date เดียวกับ endDate หรือไม่ระบุ endDate)
  endDate?: string; // ISO date — ถ้ามี แสดง event นี้ซ้ำทุกวันในช่วง [date, endDate] (เช่น ยืมอุปกรณ์ 3 วัน)
  kind: string;
  label: string;
  href: string;
};

/**
 * สไตล์ต่อชนิดงาน — ห้ามใส่ React component (เช่นไอคอน lucide) ลงในนี้เด็ดขาด
 * หน้าที่เป็น server component ส่ง object นี้ข้าม boundary มาให้ ซึ่ง serialize function ไม่ได้
 * (เคยทำให้ /repairs/calendar พังทุกครั้งที่เปิด โดย error ถูก error boundary กลืนจนไม่มีใครรู้)
 */
export type CalendarKindMeta = { cls: string; dotCls: string; legendLabel: string };

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const MS_PER_DAY = 86400000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * ปฏิทินรายเดือนใช้ซ้ำได้ทุกโมดูล — สไตล์ต่อ kind มาจาก prop (ไม่ hardcode ในตัวคอมโพเนนต์) รองรับ event ช่วงวัน (endDate)
 * legend กดเปิด/ปิดชนิดงานได้ (สำคัญเมื่อมีหลายชนิดปนกันเยอะ เช่นปฏิทินรวมงานประจำวัน)
 */
export function EventCalendar({ events, kindMeta, maxPerDay = 3 }: { events: CalendarEvent[]; kindMeta: Record<string, CalendarKindMeta>; maxPerDay?: number }) {
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [hiddenKinds, setHiddenKinds] = useState<Set<string>>(new Set());
  const [expandedDay, setExpandedDay] = useState<number | null>(null);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  function toggleKind(kind: string) {
    setHiddenKinds((prev) => {
      const next = new Set(prev);
      next.has(kind) ? next.delete(kind) : next.add(kind);
      return next;
    });
  }

  const visibleEvents = useMemo(() => events.filter((e) => !hiddenKinds.has(e.kind)), [events, hiddenKinds]);

  const byDay = useMemo(() => {
    const map = new Map<number, CalendarEvent[]>();
    for (const e of visibleEvents) {
      const start = startOfDay(new Date(e.date));
      const end = e.endDate ? startOfDay(new Date(e.endDate)) : start;
      for (let t = start.getTime(); t <= end.getTime(); t += MS_PER_DAY) {
        const d = new Date(t);
        if (d.getFullYear() === year && d.getMonth() === month) {
          const arr = map.get(d.getDate()) ?? [];
          arr.push(e);
          map.set(d.getDate(), arr);
        }
      }
    }
    return map;
  }, [visibleEvents, year, month]);

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  // นับ "จำนวนรายการ" ไม่ใช่ "จำนวนช่องวันที่ถูกวาง" — event ช่วงหลายวัน (เช่น ยืม 3 วัน) ถูกใส่ใน byDay
  // ซ้ำทุกวันในช่วงนั้นเพื่อให้วาดในทุกช่อง ถ้า sum ความยาว array ต่อวันจะนับ event เดียวเป็นหลายรายการ
  const monthTotal = new Set(Array.from(byDay.values()).flat().map((e) => e.key)).size;
  const legendKinds = Object.entries(kindMeta);
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();

  return (
    <Card className="p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <button onClick={() => setCursor(new Date(year, month - 1, 1))} className="flex min-h-[36px] touch-manipulation items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> เดือนก่อน
        </button>
        <div className="flex items-center gap-2">
          <p className="font-manrope text-sm font-semibold text-foreground">{THAI_MONTHS[month]} {year + 543} · {monthTotal} รายการ</p>
          {!isCurrentMonth && (
            <button
              onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}
              className="rounded-lg border border-primary/30 bg-primary/[0.07] px-2 py-1 text-2xs font-medium text-primary hover:bg-primary/[0.12]"
            >
              วันนี้
            </button>
          )}
        </div>
        <button onClick={() => setCursor(new Date(year, month + 1, 1))} className="flex min-h-[36px] touch-manipulation items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          เดือนถัดไป <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {legendKinds.map(([kind, meta]) => {
          const hidden = hiddenKinds.has(kind);
          return (
            <button
              key={kind}
              type="button"
              onClick={() => toggleKind(kind)}
              aria-pressed={!hidden}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                hidden ? "border-border text-muted-foreground/50" : "border-border bg-foreground/[0.03] text-muted-foreground"
              )}
            >
              <span className={cn("h-2 w-2 rounded-full", hidden ? "bg-muted-foreground/30" : meta.dotCls)} /> {meta.legendLabel}
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto">
        <div className="grid min-w-[760px] grid-cols-7 gap-2">
          {WEEKDAYS.map((w, i) => (
            <div key={w} className={cn("pb-1 text-center text-xs font-medium", i === 0 ? "text-red-500/70" : i === 6 ? "text-primary/70" : "text-muted-foreground")}>{w}</div>
          ))}
          {cells.map((day, idx) => {
            if (day === null) return <div key={idx} className="min-h-[112px] rounded-lg lg:min-h-[136px]" />;
            const items = byDay.get(day) ?? [];
            const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
            const isExpanded = expandedDay === day;
            const shown = isExpanded ? items : items.slice(0, maxPerDay);
            return (
              <div key={idx} className={cn("min-h-[112px] rounded-lg border border-border/60 p-1.5 lg:min-h-[136px]", isToday && "border-primary/40")}>
                <p className="mb-1 flex justify-end">
                  <span className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full text-xs",
                    isToday ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/75"
                  )}>
                    {day}
                  </span>
                </p>
                <div className="space-y-1">
                  {shown.map((e, i) => {
                    const meta = kindMeta[e.kind];
                    return (
                      <Link key={`${e.key}-${i}`} href={e.href} className={cn("block min-h-[24px] truncate rounded px-1.5 py-1 text-xs font-medium leading-snug", meta?.cls)} title={e.label}>
                        {e.label}
                      </Link>
                    );
                  })}
                  {!isExpanded && items.length > maxPerDay && (
                    <button
                      type="button"
                      onClick={() => setExpandedDay(day)}
                      className="flex min-h-[24px] w-full items-center rounded px-1.5 text-left text-2xs text-muted-foreground hover:text-foreground"
                    >
                      +{items.length - maxPerDay} เพิ่มเติม
                    </button>
                  )}
                  {isExpanded && items.length > maxPerDay && (
                    <button
                      type="button"
                      onClick={() => setExpandedDay(null)}
                      className="flex min-h-[24px] w-full items-center rounded px-1.5 text-left text-2xs text-muted-foreground hover:text-foreground"
                    >
                      ย่อกลับ
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
