"use client";

import * as React from "react";
import * as RP from "@radix-ui/react-popover";
import { Clock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DatePicker, type DateQuick } from "./date-picker";
import { useFieldControl, useFieldHasLabel } from "./field";
import { isNxClass } from "./nx-bare";

/**
 * TimePicker — แทน <input type="time"> ของเบราว์เซอร์ (ป๊อปอัปเวลาของระบบไม่เข้าธีม nx และบน Android
 * เป็นหน้าปัดนาฬิกาที่กดยากด้วยนิ้ว) · ค่าเป็น "HH:mm" 24 ชม. หรือ "" เหมือน input เดิมเป๊ะ
 *
 * แผง: คอลัมน์ชั่วโมง 00–23 + คอลัมน์นาทีตาม step (ค่าเริ่ม 5) แตะเลือกได้ทีละคอลัมน์ ปุ่มสูง 40px
 * เลือกนาทีแล้วปิดแผง · เลือกชั่วโมงแล้วแผงยังเปิดอยู่ให้เลือกนาทีต่อ · presets = ปุ่มลัดเวลาที่ใช้บ่อย
 *
 * ใช้ Radix Popover แบบเดียวกับ ui/combobox.tsx (portal เข้า Dialog ที่ครอบอยู่ ไม่งั้นแผงถูกมองเป็น
 * "คลิกนอกหน้าต่าง" และตำแหน่งเพี้ยนบนมือถือ — ประวัติเต็มอยู่หัวไฟล์ combobox.tsx)
 * แผงเป็น .surface-menu[role=dialog] → nx-theme.css แต่งสีให้เองเมื่อเปิดจากหน้าธีม nx
 */

const pad = (n: number) => String(n).padStart(2, "0");
function parseHm(v?: string): { h: number; m: number } | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(v ?? "");
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h >= 0 && h < 24 && mi >= 0 && mi < 60 ? { h, m: mi } : null;
}

/** ตรวจว่าอยู่ใน Dialog ไหม ตั้งแต่ตอน mount — เหตุผลเดียวกับ combobox.tsx (ห้ามย้ายไปคำนวณตอนเปิด) */
function useDialogHost(anchor: React.RefObject<HTMLElement | null>) {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => { setHost((anchor.current?.closest('[role="dialog"]') as HTMLElement | null) ?? null); }, [anchor]);
  return host;
}

export interface TimePickerProps {
  value?: string;
  onChange: (v: string) => void;
  /** ช่วงห่างของนาที (ค่าเริ่ม 5) — ค่าเดิมที่ไม่ตรง step ยังแสดงและเลือกค้างไว้ได้ */
  step?: number;
  /** ปุ่มลัด เช่น ["08:00","09:00","12:00","17:00"] */
  presets?: string[];
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  id?: string;
  title?: string;
  "aria-label"?: string;
  style?: React.CSSProperties;
}

export function TimePicker({ value, onChange, step = 5, presets, placeholder = "เลือกเวลา", disabled, clearable = false, className, id: idProp, title, style, ...rest }: TimePickerProps) {
  const field = useFieldControl(idProp);
  const hasFieldLabel = useFieldHasLabel();
  const [open, setOpen] = React.useState(false);
  const anchorRef = React.useRef<HTMLDivElement>(null);
  const host = useDialogHost(anchorRef);
  const hourBox = React.useRef<HTMLDivElement>(null);
  const minBox = React.useRef<HTMLDivElement>(null);
  const cur = parseHm(value);
  const s = Math.max(1, Math.min(30, Math.round(step)));
  const minutes = React.useMemo(() => {
    const list = Array.from({ length: Math.ceil(60 / s) }, (_, i) => i * s).filter((m) => m < 60);
    if (cur && !list.includes(cur.m)) list.push(cur.m);
    return list.sort((a, b) => a - b);
  }, [s, cur?.m]); // eslint-disable-line react-hooks/exhaustive-deps

  // เลื่อนเฉพาะกล่องคอลัมน์ให้ค่าที่เลือกอยู่กลาง (ไม่ใช้ scrollIntoView — ดู combobox.tsx 2569-10-17)
  React.useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      for (const box of [hourBox.current, minBox.current]) {
        // ยังไม่มีค่า: ชั่วโมงเลื่อนไปที่ 08 (เวลาทำงาน) แทนการเริ่มที่ 00
        const el = box?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? (box === hourBox.current && !cur ? (box?.children[8] as HTMLElement | undefined) : undefined) ?? null;
        if (box && el) box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  const set = (h: number, m: number) => onChange(`${pad(h)}:${pad(m)}`);
  const label = rest["aria-label"] ?? title ?? (hasFieldLabel ? undefined : placeholder);
  const cell = "flex h-10 w-full shrink-0 items-center justify-center rounded-xl text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]";
  const on = "bg-[hsl(var(--svc))] font-semibold text-[hsl(var(--svc-ink))]";
  const off = "text-foreground hover:bg-foreground/[0.07]";
  const showClear = clearable && !!cur && !disabled;

  return (
    <RP.Root open={open} onOpenChange={setOpen} modal={!!host}>
      <div ref={anchorRef} className="relative w-full min-w-0">
        <RP.Trigger asChild>
          <button
            type="button" id={field.id} title={title} style={style} disabled={disabled}
            aria-label={label} aria-describedby={field["aria-describedby"]} aria-haspopup="dialog"
            className={cn(
              isNxClass(className)
                ? "flex w-full items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50"
                : cn(
              "flex h-11 sm:h-9 w-full items-center gap-2 rounded-xl border border-input bg-card/60 px-3 py-2 text-left text-sm shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color]",
              "focus:border-[hsl(var(--svc)/0.4)] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--svc)/0.15)]",
              open && "border-[hsl(var(--svc)/0.4)] ring-2 ring-[hsl(var(--svc)/0.15)]",
              "disabled:cursor-not-allowed disabled:opacity-50"),
              className,
            )}
          >
            <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className={cn("min-w-0 flex-1 truncate tabular-nums", !cur && "text-muted-foreground", showClear && "pr-6")}>{cur ? `${pad(cur.h)}:${pad(cur.m)} น.` : placeholder}</span>
          </button>
        </RP.Trigger>
        {showClear && (
          <button type="button" aria-label="ล้างเวลา" onClick={() => onChange("")}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      <RP.Portal container={host ?? undefined}>
        <RP.Content
          side="bottom" align="start" sideOffset={6} collisionPadding={8}
          collisionBoundary={host ?? undefined}
          aria-label={label ?? "เลือกเวลา"}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="surface-menu pointer-events-auto z-[120] w-[min(15rem,calc(100vw-1rem))] rounded-2xl border border-border/80 p-2 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.55)]"
        >
          <div className="grid grid-cols-2 gap-1 px-1 pb-1 text-center text-2xs font-medium text-muted-foreground"><span>ชั่วโมง</span><span>นาที</span></div>
          <div className="grid grid-cols-2 gap-1">
            <div ref={hourBox} className="flex max-h-[min(15rem,45vh)] flex-col gap-0.5 overflow-y-auto overscroll-contain pr-0.5">
              {Array.from({ length: 24 }, (_, h) => (
                <button key={h} type="button" aria-pressed={cur?.h === h} aria-label={`${pad(h)} นาฬิกา`}
                  onClick={() => set(h, cur?.m ?? 0)} className={cn(cell, cur?.h === h ? on : off)}>{pad(h)}</button>
              ))}
            </div>
            <div ref={minBox} className="flex max-h-[min(15rem,45vh)] flex-col gap-0.5 overflow-y-auto overscroll-contain pr-0.5">
              {minutes.map((m) => (
                <button key={m} type="button" aria-pressed={cur?.m === m} aria-label={`${pad(m)} นาที`}
                  onClick={() => { set(cur?.h ?? 9, m); setOpen(false); }} className={cn(cell, cur?.m === m ? on : off)}>{pad(m)}</button>
              ))}
            </div>
          </div>
          {presets && presets.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1 border-t border-border/70 pt-2">
              {presets.map((p) => (
                <button key={p} type="button" onClick={() => { onChange(p); setOpen(false); }}
                  className="min-h-8 flex-1 rounded-lg border border-border-strong px-2 py-1 text-2xs font-medium tabular-nums text-muted-foreground transition-colors hover:border-[hsl(var(--svc)/0.4)] hover:text-[hsl(var(--svc))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]">{p}</button>
              ))}
            </div>
          )}
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}

/** เวลาตอนนี้ปัดลงตาม step เป็น "HH:mm" (เวลาเครื่องผู้ใช้ — ผู้ใช้อยู่ไทย) */
function nowHm(step: number): string {
  const d = new Date();
  const m = Math.floor(d.getMinutes() / step) * step;
  return `${pad(d.getHours())}:${pad(m)}`;
}

export interface DateTimePickerProps {
  /** "yyyy-mm-ddTHH:mm" แบบ <input type="datetime-local"> หรือ "" */
  value?: string;
  onChange: (v: string) => void;
  /** "yyyy-mm-ddTHH:mm" หรือ "yyyy-mm-dd" — จำกัดเฉพาะส่วนวันที่ */
  min?: string;
  max?: string;
  step?: number;
  quick?: DateQuick;
  presets?: string[];
  disabled?: boolean;
  /** ใส่ให้ทั้งสองปุ่ม (เช่น nxdm-in) */
  className?: string;
  style?: React.CSSProperties;
  id?: string;
  "aria-label"?: string;
}

/**
 * วันที่ + เวลา แทน <input type="datetime-local"> — สองปุ่มเรียงกัน (วันที่กว้างกว่า) จอแคบมากตัดเป็นสองแถวเอง
 * เลือกวันก่อนแล้วยังไม่มีเวลา → ใช้เวลาตอนนี้ (ปัดตาม step) · เลือกเวลาก่อนแล้วยังไม่มีวัน → ใช้วันนี้
 */
export function DateTimePicker({ value, onChange, min, max, step = 5, quick = "future", presets, disabled, className, style, id, ...rest }: DateTimePickerProps) {
  const [d, t] = (value ?? "").split("T");
  const date = d ?? "", time = (t ?? "").slice(0, 5);
  const base = rest["aria-label"];
  const today = () => { const n = new Date(); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`; };
  return (
    <div className="grid w-full min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-2">
      <DatePicker id={id} value={date} min={min?.slice(0, 10)} max={max?.slice(0, 10)} quick={quick} disabled={disabled} className={className} style={style}
        aria-label={base ? `${base} (วันที่)` : undefined}
        onChange={(v) => onChange(v ? `${v}T${time || nowHm(step)}` : "")} />
      <TimePicker value={time} step={step} presets={presets} disabled={disabled} className={className} style={style}
        aria-label={base ? `${base} (เวลา)` : "เวลา"}
        onChange={(v) => onChange(v ? `${date || today()}T${v}` : date ? `${date}T00:00` : "")} />
    </div>
  );
}
