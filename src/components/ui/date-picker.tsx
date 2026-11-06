"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { DayPicker } from "react-day-picker";
import { Calendar as CalendarIcon, X, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePanelWheel } from "@/lib/use-panel-wheel";
import { useFieldControl, useFieldHasLabel } from "./field";
import { isNxClass } from "./nx-bare";

const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_WD = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

/**
 * 320 ไม่ใช่ 292 — ช่องวันบนมือถือเป็น `h-10 w-10` (40px ตามกฎเป้ากด ≥44px โดยประมาณ) ตารางจึงกว้าง
 * 7×40 = 280px ส่วนแผงกว้าง 292 หัก p-3 (24) + เส้นขอบ (2) เหลือที่ว่างจริงแค่ 266px — <table> หดต่ำกว่า
 * min-content ไม่ได้ คอลัมน์ "ส" (เสาร์) จึงล้นออกนอกแผง ~14px และเพราะ `left` ถูกหนีบให้ชิดขอบขวาจอ
 * อยู่แล้ว (บรรทัด place()) ส่วนที่ล้นจึงตกออกนอกจอไปเลย — ผู้ใช้แจ้ง 2569-08-30
 * วัดจริงจากสวีป 2569-08-30: ตารางล้นกรอบเดิม 19px (= ตารางกว้าง ~285px ไม่ใช่ 280 เป๊ะ เพราะเส้น
 * ขอบ/ระยะในเซลล์) — 328 หัก 26 เหลือ 302 เผื่อไว้ 17px และ 328+8+8 = 344 ยังพอดีจอแคบสุดที่รองรับ (375px)
 */
const PANEL_W = 328;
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
/**
 * ชุดปุ่มลัดใต้ปฏิทิน — เลือกตามลักษณะงานของช่อง (วิเคราะห์ 2569-11-06):
 * - future: นัด/กำหนดล่วงหน้า (นัดซ่อมบำรุง, วันครบกำหนด, ตั้งเวลาฉาย) — ค่าเดิม
 * - past: บันทึกสิ่งที่เกิดขึ้นแล้ว (วันที่ซื้อ, เปลี่ยนแบต, เกิดเหตุ) — ส่วนใหญ่เป็นวันนี้หรือไม่กี่วันก่อน
 * - from: ช่อง "ตั้งแต่" ของตัวกรองรายงาน — ต้นเดือน/ต้นเดือนก่อน/ต้นปี
 * - to: ช่อง "ถึง" ของตัวกรองรายงาน — วันนี้/สิ้นเดือนก่อน
 * - none: ไม่มีปุ่มลัด
 */
export type DateQuick = "future" | "past" | "from" | "to" | "none";
function quickItems(kind: DateQuick): { l: string; d: () => Date }[] {
  const t = () => addDays(0);
  switch (kind) {
    case "past": return [{ l: "วันนี้", d: t }, { l: "เมื่อวาน", d: () => addDays(-1) }, { l: "7 วันก่อน", d: () => addDays(-7) }];
    case "from": return [
      { l: "ต้นเดือน", d: () => { const d = t(); return new Date(d.getFullYear(), d.getMonth(), 1); } },
      { l: "เดือนก่อน", d: () => { const d = t(); return new Date(d.getFullYear(), d.getMonth() - 1, 1); } },
      { l: "ต้นปี", d: () => new Date(t().getFullYear(), 0, 1) },
    ];
    case "to": return [{ l: "วันนี้", d: t }, { l: "สิ้นเดือนก่อน", d: () => { const d = t(); return new Date(d.getFullYear(), d.getMonth(), 0); } }];
    case "none": return [];
    default: return [{ l: "วันนี้", d: t }, { l: "พรุ่งนี้", d: () => addDays(1) }, { l: "+7 วัน", d: () => addDays(7) }];
  }
}
/** ปีที่เลือกได้ (ค.ศ.) — ผูกกับ min/max ถ้ามี ไม่งั้นให้ช่วงกว้างพอใช้งานจริง */
function yearRange(min?: Date, max?: Date): number[] {
  const lo = min ? min.getFullYear() : new Date().getFullYear() - 15;
  const hi = max ? max.getFullYear() : new Date().getFullYear() + 15;
  return Array.from({ length: Math.max(1, hi - lo + 1) }, (_, i) => lo + i);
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
  /** ช่วงวันที่ที่เลือกไม่ได้เพราะมีคนจองแล้ว (yyyy-mm-dd รวมขอบเขต) — ลายเส้นทแยง ขีดฆ่า กดไม่ได้ (ฟอร์มขอยืม) */
  unavailable?: { from: string; to: string }[];
  /** คำอธิบายใต้ปฏิทินเมื่อมี unavailable เช่น "มีคนจองแล้ว เลือกไม่ได้" */
  unavailableNote?: string;
  /** ชุดปุ่มลัด (ดู DateQuick) — default "future" */
  quick?: DateQuick;
  style?: React.CSSProperties;
}

/** ลายของวันที่จองแล้ว — ใช้ทั้งช่องวันและตัวอย่างในคำอธิบาย (แผงอยู่นอก .nasx จึงใช้ token กลาง --warm) */
const BOOKED_HATCH = "bg-[repeating-linear-gradient(135deg,hsl(var(--warm)/0.2)_0_4px,transparent_4px_8px)]";

export function DatePicker({ value, onChange, min, max, placeholder = "เลือกวันที่", disabled, clearable = true, className, id: idProp, title, unavailable, unavailableNote, quick = "future", style, ...rest }: DatePickerProps) {
  // รับ id/aria-describedby จาก <Field> ที่ครอบอยู่ เหมือน Input/Textarea — ถ้าไม่ทำ
  // <Label htmlFor> ของ Field จะชี้ไปยัง id ที่ไม่มีอยู่จริง แล้วปุ่มนี้จะไม่มีชื่อจากป้ายกำกับ
  // (ฟอร์มขอยืมมีปุ่มวันที่สองปุ่มที่ชื่อ "เลือกวันที่" เหมือนกันเป๊ะ — แยกไม่ออกด้วย screen reader)
  const field = useFieldControl(idProp);
  const hasFieldLabel = useFieldHasLabel();
  const id = field.id;
  const [open, setOpen] = React.useState(false);
  const [month, setMonth] = React.useState<Date>(() => parseISO(value) ?? new Date());
  const [view, setView] = React.useState<"day" | "month" | "year">("day");
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const yearListRef = React.useRef<HTMLDivElement>(null);
  const selected = parseISO(value);
  const minDate = min ? parseISO(min) : undefined;
  const maxDate = max ? parseISO(max) : undefined;
  const years = React.useMemo(() => yearRange(minDate, maxDate), [min, max]); // eslint-disable-line react-hooks/exhaustive-deps
  const booked = React.useMemo(
    () => (unavailable ?? []).flatMap((r) => {
      const from = parseISO(r.from), to = parseISO(r.to);
      return from && to ? [{ from, to }] : [];
    }),
    [unavailable],
  );
  const isBooked = (d: Date) => booked.some((r) => d >= r.from && d <= r.to);

  React.useEffect(() => { if (open && selected) setMonth(selected); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (!open) setView("day"); }, [open]);
  // เปิดมุมมองปี → เลื่อนให้ปีปัจจุบันอยู่ในสายตา (ช่วงปีอาจยาวเป็นร้อยปี)
  React.useEffect(() => {
    if (view !== "year") return;
    // เลื่อนเฉพาะกล่องรายการปี ไม่ใช้ scrollIntoView ที่เลื่อนหน้าต่าง/หน้าที่ครอบอยู่ด้วย (ดู ui/combobox.tsx 2569-10-17)
    const box = yearListRef.current;
    const cur = box?.querySelector<HTMLElement>('[data-current="true"]');
    if (box && cur) box.scrollTop = cur.offsetTop - (box.clientHeight - cur.offsetHeight) / 2;
  }, [view]);

  const outOfRange = (y: number, m: number) => {
    const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
    return (minDate && last < minDate) || (maxDate && first > maxDate);
  };

  // วางแผงแบบ fixed + พลิกขึ้นบนถ้าที่ด้านล่างไม่พอ + หนีบไม่ให้ล้นขอบจอ
  // (จำเป็นเพราะ DialogContent มี overflow-y-auto — absolute popover จะถูก clip)
  // ความสูงจริงของแผง: PANEL_H เป็นค่าที่ขนาดตัวอักษรราก 16px — หน้าที่ตั้งรากใหญ่กว่า (ฟอร์มสาธารณะ 17px) แผงสูง ~383px
  // ใช้ค่าที่วัดจากแผงเมื่อแผงอยู่บนจอแล้ว ก่อนหน้านั้นประมาณจากขนาดตัวอักษรราก (เคยทำให้แผงที่พลิกขึ้นทับช่อง 11px และล้นขอบล่าง 9px)
  const panelHeight = React.useCallback(() => {
    const measured = panelRef.current?.offsetHeight;
    if (measured) return measured;
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return Math.ceil((PANEL_H * rootPx) / 16);
  }, []);

  const place = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const H = panelHeight();
    const below = window.innerHeight - r.bottom;
    // พลิกขึ้นบน "เมื่อบนมีที่พอจริง" ไม่ใช่ "เมื่อบนกว้างกว่าล่าง" — เงื่อนไขเดิม (r.top > below) มีช่องโหว่:
    // ถ้าล่างไม่พอแต่บนก็ไม่กว้างกว่าล่าง จะไม่พลิก แล้วตกไปเข้าเงื่อนไข Math.min(...) ซึ่งหนีบ top ให้
    // เท่ากับ innerHeight - PANEL_H - 8 — บนจอสูงราว 660px (Chrome Android แถบ URL โผล่) ค่านั้น ≈ 286
    // ช่องกรอกไหนที่ขอบล่างเลย ~280px ลงไป แผงจะถูกวางทับตัวช่องกรอกเอง (ผู้ใช้แจ้ง 2569-08-30)
    const flip = below < H + 12 && r.top > H + 12;
    const top = flip
      ? Math.max(8, r.top - H - 6)
      : Math.max(8, Math.min(r.bottom + 6, window.innerHeight - H - 8));
    const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - PANEL_W - 8));
    setPos({ top, left });
  }, [panelHeight]);

  /**
   * จอเตี้ย (มือถือ 360×686) แผงสูง 366px วางไม่ลงทั้งใต้และเหนือช่องเมื่อช่องอยู่กลางจอ — place() จึงหนีบแผง
   * ขึ้นมาทับช่องที่กำลังกรอก (ตรวจ /service 2569-10-08) ก่อนเปิดแผงให้เลื่อนตัวเลื่อนที่ครอบช่องอยู่ขึ้นเท่าที่ขาด
   * แผงจะลงใต้ช่องได้พอดี · ทำครั้งเดียวตอนเปิด ไม่ทำใน place() (place ถูกเรียกทุกครั้งที่เลื่อน จะแย่งนิ้วผู้ใช้)
   * เลื่อนไม่ได้ (สุดหน้าแล้ว) ก็ตกไปใช้การหนีบแบบเดิม
   */
  const makeRoom = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const need = panelHeight() + 12;
    if (window.innerHeight - r.bottom >= need || r.top > need) return;
    const delta = r.bottom - (window.innerHeight - need);
    if (delta <= 0 || r.top - delta < 8) return;
    let sc: HTMLElement | null = el.parentElement;
    while (sc && sc !== document.body && sc !== document.documentElement) {
      const oy = getComputedStyle(sc).overflowY;
      if ((oy === "auto" || oy === "scroll") && sc.scrollHeight > sc.clientHeight + 1) break;
      sc = sc.parentElement;
    }
    if (sc && sc !== document.body && sc !== document.documentElement) sc.scrollTop += delta;
    else window.scrollBy(0, delta);
  }, [panelHeight]);

  usePanelWheel(panelRef, open);
  React.useLayoutEffect(() => { if (open) place(); }, [open, place]);
  // แผงขึ้นจอแล้ว (pos มีค่าครั้งแรก) วางซ้ำด้วยความสูงที่วัดได้จริง
  const placed = pos !== null;
  React.useLayoutEffect(() => { if (open && placed) place(); }, [open, placed, place]);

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

  // NB: แผงนี้ portal ไป document.body — Radix Dialog (modal) ตั้ง pointer-events:none ทั้ง body
  // จึงต้องใส่ `pointer-events-auto` ที่แผง ไม่งั้นจะคลิกเลือกวันไม่ได้เมื่อ DatePicker อยู่ใน dialog
  const panel = open && pos && (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? placeholder}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        top: pos.top, left: pos.left, width: PANEL_W,
        // hsl(var(--svc)) ไม่ใช่ --primary ตรงๆ — เหมือน input.tsx ทั้งไฟล์นี้ (2569-09-15 ดูคอมเมนต์
        // เต็มที่นั่น) --svc มีค่าเสมอจาก :root (= var(--primary) เป็นค่าเริ่มต้น) ไม่ต้องใส่ fallback เอง
        ["--rdp-accent-color" as string]: "hsl(var(--svc))",
        ["--rdp-accent-background-color" as string]: "hsl(var(--svc) / 0.15)",
      }}
      className="surface-menu pointer-events-auto fixed z-[120] rounded-2xl border border-border/80 p-3 dark:shadow-[0_28px_70px_-18px_rgba(0,0,0,0.75),0_0_44px_-16px_hsl(var(--svc)/0.45)] animate-in fade-in-0 zoom-in-95 duration-150"
    >
      {/* caption: ปุ่มเดือน / ปี แยกกัน — กดแล้วสลับเป็นตารางเลือกในตัวปฏิทินเอง
          (ไม่ใช้ <Select> เพราะมัน portal ด้วย z-100 จะไปโผล่ใต้ panel นี้ที่ z-120) */}
      <div className="mb-1 flex items-center gap-1">
        <button type="button" aria-label="เดือนก่อนหน้า" disabled={outOfRange(month.getFullYear(), month.getMonth() - 1)}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)] disabled:opacity-25">‹</button>

        <button type="button" onClick={() => setView(view === "month" ? "day" : "month")} aria-expanded={view === "month"}
          className={cn("flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 font-manrope text-sm font-semibold tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
            view === "month" ? "bg-[hsl(var(--svc)/0.15)] text-[hsl(var(--svc))]" : "text-foreground hover:bg-foreground/[0.07]")}>
          {TH_MONTHS[month.getMonth()]} <ChevronDown className={cn("h-3 w-3 transition-transform", view === "month" && "rotate-180")} />
        </button>

        <button type="button" onClick={() => setView(view === "year" ? "day" : "year")} aria-expanded={view === "year"}
          className={cn("flex items-center justify-center gap-1 rounded-lg px-2 py-1 font-manrope text-sm font-semibold tabular-nums tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
            view === "year" ? "bg-[hsl(var(--svc)/0.15)] text-[hsl(var(--svc))]" : "text-foreground hover:bg-foreground/[0.07]")}>
          {month.getFullYear() + 543} <ChevronDown className={cn("h-3 w-3 transition-transform", view === "year" && "rotate-180")} />
        </button>

        <button type="button" aria-label="เดือนถัดไป" disabled={outOfRange(month.getFullYear(), month.getMonth() + 1)}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)] disabled:opacity-25">›</button>
      </div>

      {/* ความสูงคงที่ทั้ง 3 มุมมอง — ถ้า panel เปลี่ยนความสูง การคำนวณพลิกขึ้น/ลงจะเพี้ยน */}
      <div className="h-[266px]">
        {view === "month" && (
          <div className="grid h-full grid-cols-3 content-start gap-1.5 pt-1">
            {TH_MONTHS.map((name, i) => {
              const isCur = i === month.getMonth();
              return (
                <button key={name} type="button" disabled={outOfRange(month.getFullYear(), i)}
                  onClick={() => { setMonth(new Date(month.getFullYear(), i, 1)); setView("day"); }}
                  className={cn("rounded-xl py-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)] disabled:pointer-events-none disabled:opacity-25",
                    isCur ? "bg-[hsl(var(--svc))] font-semibold text-[hsl(var(--svc-ink))]" : "text-foreground hover:bg-foreground/[0.07]")}>
                  {TH_MONTHS_SHORT[i]}
                </button>
              );
            })}
          </div>
        )}

        {view === "year" && (
          <div ref={yearListRef} className="relative grid h-full grid-cols-4 content-start gap-1.5 overflow-y-auto overscroll-contain pt-1">
            {years.map((y) => {
              const isCur = y === month.getFullYear();
              return (
                <button key={y} type="button" data-current={isCur}
                  onClick={() => { setMonth(new Date(y, month.getMonth(), 1)); setView("day"); }}
                  className={cn("rounded-xl py-2 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
                    isCur ? "bg-[hsl(var(--svc))] font-semibold text-[hsl(var(--svc-ink))]" : "text-foreground hover:bg-foreground/[0.07]")}>
                  {y + 543}
                </button>
              );
            })}
          </div>
        )}

        {view === "day" && (
          <DayPicker
            mode="single"
            selected={selected}
            month={month}
            onMonthChange={setMonth}
            onSelect={(d) => d && pick(d)}
            showOutsideDays
            startMonth={minDate ?? new Date(2000, 0)}
            endMonth={maxDate ?? new Date(2100, 11)}
            disabled={[minDate ? { before: minDate } : undefined, maxDate ? { after: maxDate } : undefined, ...booked].filter(Boolean) as never}
            modifiers={{ booked }}
            modifiersClassNames={{
              // เขียนคลาสเต็มตรงนี้ (ไม่ต่อสตริงจาก BOOKED_HATCH) — Tailwind หาคลาสจากข้อความในไฟล์ ต่อสตริงแล้วไม่ถูกสร้าง
              booked: "[&_button]:!text-warm [&_button]:line-through [&_button]:decoration-[1.5px] [&_button]:bg-[repeating-linear-gradient(135deg,hsl(var(--warm)/0.2)_0_4px,transparent_4px_8px)]",
            }}
            formatters={{ formatWeekdayName: (d) => TH_WD[d.getDay()] }}
            classNames={{
              root: "w-full",
              months: "relative",
              month: "w-full",
              month_caption: "hidden",     // ใช้ caption ที่เราทำเองด้านบนแทน
              nav: "hidden",
              month_grid: "w-full border-collapse",
              weekday: "h-7 w-9 text-2xs font-medium tracking-wide text-muted-foreground",
              day: "p-0",
              day_button:
                "flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-xs tabular-nums text-foreground transition-colors hover:bg-foreground/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
              today: "[&_button]:font-bold [&_button]:text-[hsl(var(--svc))] [&_button]:ring-1 [&_button]:ring-inset [&_button]:ring-[hsl(var(--svc)/0.4)]",
              // 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): พื้นทึบ --svc + ตัวหนังสือขาว
              // บ่งบอก "วันที่เลือก" ชัดเจนอยู่แล้วโดยไม่ต้องมีเรืองแสง 18px รอบวงกลม — เหลือแค่ dark:
              // (2569-09-15: --primary → --svc เหมือนทั้งไฟล์นี้ ดูคอมเมนต์เต็มที่หัวไฟล์ input.tsx)
              selected:
                "[&_button]:bg-[hsl(var(--svc))] [&_button]:font-semibold [&_button]:text-[hsl(var(--svc-ink))] dark:[&_button]:shadow-[0_0_18px_-6px_hsl(var(--svc))] [&_button]:hover:bg-[hsl(var(--svc))] [&_button]:ring-0",
              outside: "[&_button]:text-muted-foreground/35",
              disabled: "[&_button]:pointer-events-none [&_button]:text-muted-foreground/25",
              hidden: "invisible",
            }}
          />
        )}
      </div>
      {booked.length > 0 && unavailableNote && (
        <p className="mt-1 flex items-start gap-2 text-xs text-muted-foreground">
          <span aria-hidden="true" className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 rounded border border-warm/50", BOOKED_HATCH)} />
          <span>{unavailableNote}</span>
        </p>
      )}
      <div className="mt-2 flex items-center gap-1 border-t border-border/70 pt-2">
        {quickItems(quick).map((q) => {
          const target = q.d();
          // ปุ่มลัดต้องเคารพ min/max และวันที่จองแล้วเหมือนตารางวัน — ห้ามเลือกวันที่ผู้เรียกกำหนดว่าเลือกไม่ได้
          const isOutOfRange = (minDate && target < minDate) || (maxDate && target > maxDate) || isBooked(target);
          return (
            <button key={q.l} type="button" disabled={isOutOfRange} onClick={() => !isOutOfRange && pick(target)}
              className="flex-1 rounded-lg border border-border-strong px-2 py-1.5 text-2xs font-medium text-muted-foreground transition-colors hover:border-[hsl(var(--svc)/0.4)] hover:text-[hsl(var(--svc))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)] disabled:pointer-events-none disabled:opacity-25">
              {q.l}
            </button>
          );
        })}
        {clearable && selected && (
          <button type="button" onClick={() => { onChange(""); setOpen(false); triggerRef.current?.focus(); }}
            className="rounded-lg border border-border-strong px-2 py-1.5 text-2xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40">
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
        style={style}
        aria-label={rest["aria-label"] ?? title ?? (hasFieldLabel ? undefined : placeholder)}
        aria-describedby={field["aria-describedby"]}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => { if (!open) makeRoom(); setOpen((o) => !o); }}
        className={cn(
          isNxClass(className)
            ? "flex w-full items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50"
            : cn(
          "flex h-11 sm:h-9 w-full items-center gap-2 rounded-xl border border-input bg-card/60 px-3 py-2 text-left text-sm shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color]",
          // hsl(var(--svc)) ไม่ใช่ --primary ตรงๆ — เหมือน input.tsx (2569-09-15 ดูคอมเมนต์เต็มที่นั่น)
          "focus:border-[hsl(var(--svc)/0.4)] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--svc)/0.15)] dark:focus:shadow-[0_0_20px_-6px_hsl(var(--svc)/0.55)]",
          open && "border-[hsl(var(--svc)/0.4)] ring-2 ring-[hsl(var(--svc)/0.15)]",
          "disabled:cursor-not-allowed disabled:opacity-50"),
          className
        )}
      >
        <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground", clearable && selected && !disabled && "pr-8 sm:pr-5")}>{selected ? displayTH(selected) : placeholder}</span>
      </button>

      {/* ปุ่มล้างวันที่ต้องเป็น "พี่น้อง" ของปุ่มเลือกวัน ไม่ใช่ลูกของมัน
          เดิมเป็น <span role="button" tabIndex=0> ซ้อนอยู่ใน <button> ซึ่งผิดสเปก
          (axe: nested-interactive) โปรแกรมอ่านหน้าจอบางตัวมองไม่เห็นปุ่มข้างในเลย
          วางทับด้วย absolute ในกรอบ .relative เดิม — ตำแหน่งที่ตาเห็นเท่าเดิมเป๊ะ
          และกล่องเป้ากด 44px ยังอยู่ในกรอบช่อง ไม่ล้นไปกินเป้าของช่องถัดไปในแถวเดียวกัน
          (ข้อควรระวังเดิมตอนแก้แถววันที่จะใช้/วันที่คืน ในฟอร์มขอยืม) */}
      {clearable && selected && !disabled && (
        <button
          type="button"
          aria-label="ล้างวันที่"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)] sm:h-7 sm:w-7 sm:after:absolute sm:after:-inset-2 sm:after:content-['']"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {typeof document !== "undefined" && panel ? createPortal(panel, document.body) : null}
    </div>
  );
}
