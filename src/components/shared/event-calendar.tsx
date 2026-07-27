"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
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

export type CalendarKindMeta = { cls: string; dotCls: string; Icon: LucideIcon; legendLabel: string };

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const MS_PER_DAY = 86400000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** ปฏิทินรายเดือนใช้ซ้ำได้ทุกโมดูล — สไตล์ต่อ kind มาจาก prop (ไม่ hardcode ในตัวคอมโพเนนต์) รองรับ event ช่วงวัน (endDate) */
export function EventCalendar({ events, kindMeta }: { events: CalendarEvent[]; kindMeta: Record<string, CalendarKindMeta> }) {
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const byDay = useMemo(() => {
    const map = new Map<number, CalendarEvent[]>();
    for (const e of events) {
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
  }, [events, year, month]);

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

  return (
    <Card className="p-4">
      <div className="mb-4 flex items-center justify-between">
        <button onClick={() => setCursor(new Date(year, month - 1, 1))} className="flex min-h-[36px] touch-manipulation items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> เดือนก่อน
        </button>
        <p className="font-manrope text-sm font-semibold text-foreground">{THAI_MONTHS[month]} {year + 543} · {monthTotal} รายการ</p>
        <button onClick={() => setCursor(new Date(year, month + 1, 1))} className="flex min-h-[36px] touch-manipulation items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground">
          เดือนถัดไป <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mb-3 flex flex-wrap gap-3 text-2xs text-muted-foreground">
        {legendKinds.map(([kind, meta]) => (
          <span key={kind} className="flex items-center gap-1"><span className={cn("h-2 w-2 rounded-full", meta.dotCls)} /> {meta.legendLabel}</span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5 overflow-x-auto">
        {WEEKDAYS.map((w) => (
          <div key={w} className="pb-1 text-center text-xs font-medium text-muted-foreground">{w}</div>
        ))}
        {cells.map((day, idx) => {
          if (day === null) return <div key={idx} className="min-h-[92px] rounded-lg" />;
          const items = byDay.get(day) ?? [];
          const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
          return (
            <div key={idx} className={cn("min-h-[92px] rounded-lg border border-border/60 p-1.5", isToday && "ring-1 ring-primary/40")}>
              <p className="mb-1 text-2xs text-muted-foreground">{day}</p>
              <div className="space-y-1">
                {items.slice(0, 3).map((e, i) => {
                  const meta = kindMeta[e.kind];
                  return (
                    <Link key={`${e.key}-${i}`} href={e.href} className={cn("block truncate rounded px-1 py-0.5 text-2xs font-medium", meta?.cls)} title={e.label}>
                      {e.label}
                    </Link>
                  );
                })}
                {items.length > 3 && <p className="px-1 text-2xs text-muted-foreground">+{items.length - 3} เพิ่มเติม</p>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
