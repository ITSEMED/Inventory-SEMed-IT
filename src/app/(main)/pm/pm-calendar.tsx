"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { PmScheduleRow } from "./pm-dashboard";

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

function statusBorderClass(status: PmScheduleRow["status"]) {
  if (status === "done") return "border-l-4 border-l-cyan-500 bg-cyan-500/5";
  if (status === "in_progress") return "border-l-4 border-l-amber-500 bg-amber-500/5";
  return "border-l-4 border-l-red-500 bg-red-500/5";
}

export function PmCalendar({ schedules }: { schedules: PmScheduleRow[] }) {
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const byDay = useMemo(() => {
    const map = new Map<number, PmScheduleRow[]>();
    schedules.forEach((s) => {
      const d = new Date(s.dueDate);
      if (d.getFullYear() === year && d.getMonth() === month) {
        const day = d.getDate();
        const arr = map.get(day) ?? [];
        arr.push(s);
        map.set(day, arr);
      }
    });
    return map;
  }, [schedules, year, month]);

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <Card className="p-4">
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={() => setCursor(new Date(year, month - 1, 1))}
          className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> เดือนก่อน
        </button>
        <p className="font-manrope text-sm font-semibold text-foreground">
          {THAI_MONTHS[month]} {year + 543}
        </p>
        <button
          onClick={() => setCursor(new Date(year, month + 1, 1))}
          className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          เดือนถัดไป <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((w) => (
          <div key={w} className="pb-1 text-center text-[11px] font-medium text-muted-foreground">
            {w}
          </div>
        ))}

        {cells.map((day, idx) => {
          if (day === null) return <div key={idx} className="min-h-[92px] rounded-lg" />;
          const items = byDay.get(day) ?? [];
          const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
          return (
            <div
              key={idx}
              className={cn(
                "min-h-[92px] rounded-lg border border-border/60 p-1.5",
                isToday && "ring-1 ring-primary/40"
              )}
            >
              <p className="mb-1 text-[10px] text-muted-foreground">{day}</p>
              <div className="space-y-1">
                {items.map((s) => {
                  const shown = s.checklistItems.slice(0, 3);
                  const more = s.checklistItems.length - shown.length;
                  return (
                    <div key={s.id} className={cn("rounded-md p-1.5 text-[10px]", statusBorderClass(s.status))}>
                      <div className="flex items-center gap-1">
                        <span className="truncate font-medium text-foreground">{s.deviceName}</span>
                        {s.status === "done" && <CheckCircle2 className="h-3 w-3 shrink-0 text-cyan-500" />}
                      </div>
                      {shown.map((c) => (
                        <p key={c.id} className={cn("truncate text-muted-foreground", c.checked && "line-through")}>
                          • {c.label}
                        </p>
                      ))}
                      {more > 0 && <p className="text-muted-foreground">+{more} รายการ</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-4 border-t border-border pt-3 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-cyan-500" /> เสร็จสมบูรณ์
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> ดำเนินการบางส่วน
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-500" /> รอดำเนินการ
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-muted" /> ไม่มีแผน PM
        </div>
      </div>
    </Card>
  );
}
