"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Combobox — เลือกจากรายการ หรือพิมพ์ค่าใหม่เองก็ได้
 *
 * สร้างขึ้นแทน `<input list>` + `<datalist>` ซึ่งพังในการใช้งานจริง:
 *   1. Chrome กรองรายการตามค่าที่ค้างอยู่ในช่อง — ถ้าช่องมี "Subscription" อยู่แล้ว
 *      กดเปิดจะเหลือตัวเลือกเดียวหรือไม่ขึ้นเลย (อาการ "เลือกยาก" ที่ผู้ใช้เจอ)
 *   2. ไม่มีลูกศร ไม่มี highlight เปิดด้วยคีย์บอร์ดไม่ได้ หน้าตาไม่ตรงกับ <Select> ข้าง ๆ
 *   3. `id` ของ datalist ต้องไม่ซ้ำทั้งหน้า — พอคอมโพเนนต์ถูกสร้างหลายตัว (หนึ่งตัวต่อแถวตาราง)
 *      ทุกตัวจะไปเกาะ datalist อันแรก
 *
 * ตัวนี้แสดง "รายการทั้งหมด" ตอนเปิดเสมอ แล้วค่อยกรองตามสิ่งที่พิมพ์ใหม่เท่านั้น
 */

export interface ComboboxProps {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  /** ให้พิมพ์ค่าที่ไม่มีในรายการได้ (default: true) */
  allowCreate?: boolean;
  /** ให้ล้างค่าได้ (default: true) */
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
}

const PANEL_MAX_H = 288;

export function Combobox({
  value, onChange, options, placeholder = "เลือกหรือพิมพ์…",
  allowCreate = true, clearable = true, disabled, className, id, ...rest
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [pos, setPos] = React.useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const list = React.useMemo(() => {
    const uniq = Array.from(new Set(options.filter(Boolean)));
    return q ? uniq.filter((o) => o.toLowerCase().includes(q)) : uniq; // ว่าง = โชว์ครบ
  }, [options, q]);
  const canCreate = allowCreate && query.trim() !== "" && !options.some((o) => o.toLowerCase() === q);

  // วางแผงแบบ fixed + portal — จำเป็นเพราะ combobox นี้ถูกใช้ใน DialogContent ที่มี overflow-y-auto
  // ถ้าเป็น absolute ธรรมดาจะโดน clip เหมือนที่ DatePicker เคยเจอ
  const place = React.useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const flip = below < PANEL_MAX_H + 12 && r.top > below;
    setPos({
      top: flip ? Math.max(8, r.top - Math.min(PANEL_MAX_H, r.top - 8) - 6) : r.bottom + 6,
      left: Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - r.width - 8)),
      width: r.width,
    });
  }, []);

  React.useLayoutEffect(() => { if (open) place(); }, [open, place]);
  React.useEffect(() => { if (!open) setQuery(""); }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); triggerRef.current?.focus(); } };
    const onScroll = (e: Event) => { if (!panelRef.current?.contains(e.target as Node)) place(); };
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

  const pick = (v: string) => { onChange(v); setOpen(false); triggerRef.current?.focus(); };

  // NB: pointer-events-auto จำเป็นเมื่ออยู่ใน Radix Dialog (modal ตั้ง pointer-events:none ที่ body)
  const panel = open && pos && (
    <div
      ref={panelRef}
      style={{ top: pos.top, left: pos.left, width: pos.width }}
      className="surface pointer-events-auto fixed z-[120] overflow-hidden rounded-xl border border-border/80 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.75)] animate-in fade-in-0 zoom-in-95 duration-150"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <Command shouldFilter={false} loop>
        <div className="border-b border-border px-3">
          <Command.Input
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder="พิมพ์เพื่อค้นหา หรือสร้างใหม่…"
            className="h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
          />
        </div>
        <Command.List className="max-h-64 overflow-y-auto p-1">
          {list.length === 0 && !canCreate && (
            <div className="px-3 py-3 text-xs text-muted-foreground">ไม่พบตัวเลือกที่ตรงกับ “{query}”</div>
          )}
          {canCreate && (
            <Command.Item
              value={`__create__${query}`}
              onSelect={() => pick(query.trim())}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-primary data-[selected=true]:bg-primary/10"
            >
              <Plus className="h-3.5 w-3.5" /> เพิ่ม “{query.trim()}”
            </Command.Item>
          )}
          {list.map((o) => (
            <Command.Item
              key={o}
              value={o}
              onSelect={() => pick(o)}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-foreground data-[selected=true]:bg-primary/10"
            >
              <span className="truncate">{o}</span>
              {value === o && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
            </Command.Item>
          ))}
        </Command.List>
      </Command>
    </div>
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={rest["aria-label"]}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); setOpen(true); } }}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-border bg-card/60 px-3 py-2 text-left text-sm text-foreground shadow-sm backdrop-blur-sm transition-all",
          "focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15",
          open && "border-primary/40 ring-2 ring-primary/15",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <span className={cn("flex-1 truncate", !value && "text-muted-foreground/70")}>{value || placeholder}</span>
        {clearable && value && !disabled && (
          <span
            role="button"
            tabIndex={0}
            aria-label="ล้างค่า"
            onClick={(e) => { e.stopPropagation(); onChange(""); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onChange(""); } }}
            className="rounded p-0.5 text-muted-foreground hover:text-destructive"
          >
            <X className="h-3 w-3" />
          </span>
        )}
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>

      {typeof document !== "undefined" && panel ? createPortal(panel, document.body) : null}
    </div>
  );
}
