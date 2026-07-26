"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, HardHat, Truck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type RepairCalendarEvent = {
  key: string;
  date: string; // ISO date
  kind: "visit" | "expected";
  label: string;
  href: string;
};

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

const KIND_META: Record<RepairCalendarEvent["kind"], { cls: string; Icon: typeof HardHat }> = {
  visit: { cls: "border-l-4 border-l-violet-500 bg-violet-500/5 text-violet-600 dark:text-violet-400", Icon: HardHat },
  expected: { cls: "border-l-4 border-l-amber-500 bg-amber-500/5 text-amber-600 dark:text-amber-400", Icon: Truck },
};

export function RepairCalendar({ events }: { events: RepairCalendarEvent[] }) {
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const byDay = useMemo(() => {
    const map = new Map<number, RepairCalendarEvent[]>();
    for (const e of events) {
      const d = new Date(e.date);
      if (d.getFullYear() === year && d.getMonth() === month) {
        const arr = map.get(d.getDate()) ?? [];
        arr.push(e);
        map.set(d.getDate(), arr);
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

  const monthTotal = Array.from(byDay.values()).reduce((s, arr) => s + arr.length, 0);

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
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-violet-500" /> ช่างเข้าหน้างาน</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" /> คาดว่าจะได้คืนจากร้าน</span>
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
                {items.slice(0, 3).map((e) => {
                  const meta = KIND_META[e.kind];
                  return (
                    <Link key={e.key} href={e.href} className={cn("block truncate rounded px-1 py-0.5 text-2xs font-medium", meta.cls)} title={e.label}>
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
