"use client";

import * as React from "react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/style.css";
import { Calendar as CalendarIcon, X } from "lucide-react";
import { cn } from "@/lib/utils";

const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_WD = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function parseISO(v?: string): Date | undefined {
  if (!v) return undefined;
  const [y, m, d] = v.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? undefined : dt;
}
/** แสดงผลแบบไทย + ปี พ.ศ. */
function displayTH(d: Date): string {
  return `${d.getDate()} ${TH_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear() + 543}`;
}

export interface DatePickerProps {
  value?: string;               // yyyy-mm-dd
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;          // ให้ล้างค่าได้ (default true)
  className?: string;
  id?: string;
  title?: string;
  "aria-label"?: string;
}

export function DatePicker({ value, onChange, min, max, placeholder = "เลือกวันที่", disabled, clearable = true, className, id, title, ...rest }: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [month, setMonth] = React.useState<Date>(() => parseISO(value) ?? new Date());
  const rootRef = React.useRef<HTMLDivElement>(null);
  const selected = parseISO(value);

  React.useEffect(() => { if (open && selected) setMonth(selected); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        id={id}
        title={title}
        aria-label={rest["aria-label"] ?? title ?? placeholder}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-card/60 px-3 py-2 text-left text-sm shadow-sm backdrop-blur-sm transition-all",
          "focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)]",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className={cn("flex-1 truncate", !selected && "text-muted-foreground/70")}>{selected ? displayTH(selected) : placeholder}</span>
        {clearable && selected && !disabled && (
          <span role="button" tabIndex={0} aria-label="ล้างวันที่"
            onClick={(e) => { e.stopPropagation(); onChange(""); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onChange(""); } }}
            className="rounded p-0.5 text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></span>
        )}
      </button>

      {open && (
        <div className="surface absolute left-0 z-[100] mt-1 rounded-xl p-2 shadow-[0_20px_60px_-16px_rgba(0,0,0,0.7),0_0_36px_-14px_hsl(var(--primary)/0.4)]"
          style={{ ["--rdp-accent-color" as string]: "hsl(var(--primary))", ["--rdp-accent-background-color" as string]: "hsl(var(--primary) / 0.15)", ["--rdp-today-color" as string]: "hsl(var(--primary))" }}>
          <DayPicker
            mode="single"
            selected={selected}
            month={month}
            onMonthChange={setMonth}
            onSelect={(d) => { if (d) { onChange(toISO(d)); setOpen(false); } }}
            showOutsideDays
            startMonth={min ? parseISO(min) : new Date(2000, 0)}
            endMonth={max ? parseISO(max) : new Date(2100, 11)}
            disabled={[min ? { before: parseISO(min)! } : undefined, max ? { after: parseISO(max)! } : undefined].filter(Boolean) as never}
            formatters={{
              formatCaption: (m) => `${TH_MONTHS[m.getMonth()]} ${m.getFullYear() + 543}`,
              formatWeekdayName: (d) => TH_WD[d.getDay()],
            }}
            className="text-sm [--rdp-day-width:2rem] [--rdp-day-height:2rem]"
            classNames={{
              caption_label: "font-semibold text-foreground",
              day: "text-foreground",
              today: "font-bold text-primary",
              chevron: "fill-muted-foreground",
            }}
          />
        </div>
      )}
    </div>
  );
}
