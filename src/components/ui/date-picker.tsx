"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { DayPicker } from "react-day-picker";
import { Calendar as CalendarIcon, X } from "lucide-react";
import { cn } from "@/lib/utils";

const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_WD = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

const PANEL_W = 292;
const PANEL_H = 366;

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
function addDays(n: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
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
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const selected = parseISO(value);

  React.useEffect(() => { if (open && selected) setMonth(selected); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // วางแผงแบบ fixed + พลิกขึ้นบนถ้าที่ด้านล่างไม่พอ + หนีบไม่ให้ล้นขอบจอ
  // (จำเป็นเพราะ DialogContent มี overflow-y-auto — absolute popover จะถูก clip)
  const place = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const flip = below < PANEL_H + 12 && r.top > below;
    const top = flip ? Math.max(8, r.top - PANEL_H - 6) : Math.min(r.bottom + 6, window.innerHeight - PANEL_H - 8);
    const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - PANEL_W - 8));
    setPos({ top, left });
  }, []);

  React.useLayoutEffect(() => { if (open) place(); }, [open, place]);

  React.useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); setOpen(false); triggerRef.current?.focus(); }
    };
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      place();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  const pick = (d: Date) => { onChange(toISO(d)); setOpen(false); triggerRef.current?.focus(); };

  const panel = open && pos && (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={title ?? placeholder}
      style={{
        top: pos.top, left: pos.left, width: PANEL_W,
        ["--rdp-accent-color" as string]: "hsl(var(--primary))",
        ["--rdp-accent-background-color" as string]: "hsl(var(--primary) / 0.15)",
      }}
      className="surface fixed z-[120] rounded-2xl border border-border/80 p-3 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.75),0_0_44px_-16px_hsl(var(--primary)/0.45)] animate-in fade-in-0 zoom-in-95 duration-150"
    >
      <DayPicker
        mode="single"
        selected={selected}
        month={month}
        onMonthChange={setMonth}
        onSelect={(d) => d && pick(d)}
        showOutsideDays
        startMonth={min ? parseISO(min) : new Date(2000, 0)}
        endMonth={max ? parseISO(max) : new Date(2100, 11)}
        disabled={[min ? { before: parseISO(min)! } : undefined, max ? { after: parseISO(max)! } : undefined].filter(Boolean) as never}
        formatters={{
          formatCaption: (m) => `${TH_MONTHS[m.getMonth()]} ${m.getFullYear() + 543}`,
          formatWeekdayName: (d) => TH_WD[d.getDay()],
        }}
        classNames={{
          root: "w-full",
          months: "relative",
          month: "w-full",
          month_caption: "flex h-8 items-center justify-center",
          caption_label: "font-manrope text-sm font-semibold tracking-tight text-foreground",
          nav: "absolute inset-x-0 top-0 flex h-8 items-center justify-between",
          button_previous: "inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-30",
          button_next: "inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-30",
          chevron: "h-4 w-4 fill-current",
          month_grid: "mt-1 w-full border-collapse",
          weekdays: "",
          weekday: "h-7 w-9 text-2xs font-medium uppercase tracking-wide text-muted-foreground/70",
          week: "",
          day: "p-0",
          day_button:
            "flex h-9 w-9 items-center justify-center rounded-xl text-xs tabular-nums text-foreground transition-colors hover:bg-foreground/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          today: "[&_button]:font-bold [&_button]:text-primary [&_button]:ring-1 [&_button]:ring-inset [&_button]:ring-primary/40",
          selected:
            "[&_button]:bg-primary [&_button]:font-semibold [&_button]:text-primary-foreground [&_button]:shadow-[0_0_18px_-6px_hsl(var(--primary))] [&_button]:hover:bg-primary [&_button]:ring-0",
          outside: "[&_button]:text-muted-foreground/35",
          disabled: "[&_button]:pointer-events-none [&_button]:text-muted-foreground/25",
          hidden: "invisible",
        }}
      />
      <div className="mt-2 flex items-center gap-1 border-t border-border/70 pt-2">
        {[{ l: "วันนี้", n: 0 }, { l: "พรุ่งนี้", n: 1 }, { l: "+7 วัน", n: 7 }].map((q) => (
          <button key={q.n} type="button" onClick={() => pick(addDays(q.n))}
            className="flex-1 rounded-lg border border-border/70 px-2 py-1.5 text-2xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            {q.l}
          </button>
        ))}
        {clearable && selected && (
          <button type="button" onClick={() => { onChange(""); setOpen(false); triggerRef.current?.focus(); }}
            className="rounded-lg border border-border/70 px-2 py-1.5 text-2xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40">
            ล้าง
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        id={id}
        title={title}
        aria-label={rest["aria-label"] ?? title ?? placeholder}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-card/60 px-3 py-2 text-left text-sm shadow-sm backdrop-blur-sm transition-all",
          "focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 focus:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.55)]",
          open && "border-primary/40 ring-2 ring-primary/15",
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

      {typeof document !== "undefined" && panel ? createPortal(panel, document.body) : null}
    </div>
  );
}
