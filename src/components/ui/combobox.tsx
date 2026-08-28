"use client";

import * as React from "react";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Combobox — เลือกจากรายการ หรือพิมพ์ค่าใหม่เองก็ได้
 *
 * ── ทำไมเป็นแผง inline (ไม่ portal) ──
 * เวอร์ชันก่อนใช้ Radix `<Popover.Portal>` ซึ่งเรนเดอร์แผงไปที่ document.body
 * = "นอก DOM ของ DialogContent" พอ Dialog เป็น modal (react-remove-scroll +
 * FocusScope + guard กันคลิกนอกกรอบ) การคลิกตัวเลือกในแผงที่อยู่นอก shard จะถูก
 * ตีความเป็น outside-dismiss แทนที่จะ select → อาการ "เห็นรายการ กดแล้วไม่เกิดอะไร"
 * (บั๊กที่กลับมาเรื่อย ๆ ทุกครั้งที่เพิ่ม dropdown ใน dialog · ตัด cmdk คราวก่อน
 * ไม่แตะรากนี้ จึงไม่หาย)
 *
 * วิธีแก้ที่ราก: เรนเดอร์แผงเป็น <div> ธรรมดา "อยู่ใน DOM เดียวกับ dialog" (ไม่ portal)
 * ปิดด้วย mousedown-outside เอง — แผงเลยอยู่ใน shard ของ dialog การคลิก/เลื่อนจึง
 * นับเป็น "ข้างใน" เสมอ เลือกได้ชัวร์ (แพตเทิร์นเดียวกับ stock-item-picker / employee-combobox)
 *
 * ── ทำไมไม่ใช้ <datalist> ── Chrome กรองตามค่าที่ค้างในช่อง + id ซ้ำข้ามหลายตัวในหน้าเดียว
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
  /**
   * ทิศทางเปิดแผง: "auto" (ค่าเริ่มต้น) เดายกขึ้น/ลงจากพื้นที่ว่างในวิวพอร์ต — เหมาะกับ Combobox ที่อยู่ใน
   * Dialog/Sheet ความสูงคงที่ (เลื่อนจอไม่ได้) "down" บังคับเปิดลงเสมอ — ใช้กับฟอร์มหน้าเต็มที่เลื่อนได้ปกติ
   * เพราะ "auto" เข้าใจผิดว่าพื้นที่ด้านล่างไม่พอ (วัดจากวิวพอร์ต ไม่รู้ว่าหน้าเลื่อนได้) แล้วยกแผงทึบขึ้นไป
   * บังตัวเลือก/ตารางที่อยู่เหนือช่องนี้แทน (ผู้ใช้แจ้ง 2569-08-20 ที่ /procurement-request, /loan-request)
   */
  openDirection?: "auto" | "down";
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
}

type Row = { id: string; kind: "option" | "create"; value: string };

/**
 * เดินขึ้นไปหา ancestor ที่เลื่อนได้จริง (เช่น DialogContent ที่ overflow-y-auto) — ใช้วัดพื้นที่ว่าง
 * แทน window.innerHeight เพราะข้างใน Dialog ขอบเขตที่ตัดจริงคือกรอบ dialog เอง ไม่ใช่วิวพอร์ตทั้งหน้า
 * (ไม่งั้นแผงเปิดผิดทิศ หรือถูกตัดโดย overflow ของ dialog) นอก Dialog จะ fallback ไป <html> ซึ่งพฤติกรรม
 * เหมือนเดิมกับก่อนแก้
 */
function getScrollParent(el: HTMLElement | null): HTMLElement {
  let node = el?.parentElement ?? null;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
    node = node.parentElement;
  }
  return document.documentElement;
}

export function Combobox({
  value, onChange, options, placeholder = "เลือกหรือพิมพ์…",
  allowCreate = true, clearable = true, openDirection = "auto", disabled, className, id, ...rest
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [openUp, setOpenUp] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

  const wrapRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const optionRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const baseId = React.useId();
  const listboxId = `${baseId}-listbox`;

  const q = query.trim().toLowerCase();
  const list = React.useMemo(() => {
    const uniq = Array.from(new Set(options.filter(Boolean)));
    return q ? uniq.filter((o) => o.toLowerCase().includes(q)) : uniq;
  }, [options, q]);
  const canCreate = allowCreate && query.trim() !== "" && !options.some((o) => o.toLowerCase() === q);

  const rows: Row[] = React.useMemo(() => {
    const out: Row[] = [];
    if (canCreate) out.push({ id: `${baseId}-create`, kind: "create", value: query.trim() });
    for (const o of list) out.push({ id: `${baseId}-opt-${o}`, kind: "option", value: o });
    return out;
  }, [canCreate, list, query, baseId]);

  // ปิดเมื่อคลิกนอกกรอบ (mousedown = อยู่ใน DOM ของ dialog จึงนับเป็น "ข้างใน")
  React.useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  // เปิด → โฟกัสช่องค้นหา + เลือกทิศเปิด (ลง/ขึ้น) ตามพื้นที่ว่าง
  React.useEffect(() => {
    if (!open) { setQuery(""); return; }
    inputRef.current?.focus();
    if (openDirection === "down") { setOpenUp(false); return; }
    const r = wrapRef.current?.getBoundingClientRect();
    if (r) {
      const scrollParent = getScrollParent(wrapRef.current);
      const parentBottom = scrollParent === document.documentElement ? window.innerHeight : scrollParent.getBoundingClientRect().bottom;
      const below = parentBottom - r.bottom;
      setOpenUp(below < 288 && r.top > below);
    }
  }, [open, openDirection]);

  React.useEffect(() => { setActiveIndex(0); }, [rows.length, query]);
  React.useEffect(() => {
    if (!open) return;
    optionRefs.current.get(rows[activeIndex]?.id ?? "")?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open, rows]);

  const pick = (v: string) => { onChange(v); setOpen(false); };

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setActiveIndex((i) => (rows.length === 0 ? 0 : (i + 1) % rows.length)); break;
      case "ArrowUp": e.preventDefault(); setActiveIndex((i) => (rows.length === 0 ? 0 : (i - 1 + rows.length) % rows.length)); break;
      case "Home": e.preventDefault(); setActiveIndex(0); break;
      case "End": e.preventDefault(); setActiveIndex(Math.max(0, rows.length - 1)); break;
      case "Enter": { e.preventDefault(); const row = rows[activeIndex]; if (row) pick(row.value); break; }
      case "Escape": e.preventDefault(); setOpen(false); break;
      case "Tab": setOpen(false); break;
    }
  }

  const activeRow = rows[activeIndex];

  const showClear = clearable && !!value && !disabled;

  return (
    // เดิมกล่องหลัก + ปุ่ม "✕ ล้างค่า" เป็นพี่น้องกันใน flex เดียวกัน (ปุ่มหลัก w-full + ปุ่ม X shrink-0)
    // → เบราว์เซอร์บีบปุ่มหลักให้แคบกว่าความกว้างจริงของกล่องเสมอที่มีค่าอยู่ (มี X โผล่) ทำให้กรอบไม่เท่า
    // กับ Select/Input ข้างๆ ที่ไม่มีปุ่มแบบนี้ — ย้าย X ออกจาก flex มาวางลอย (absolute) แทน ปุ่มหลักจึง
    // กว้างเต็ม 100% เสมอไม่ว่าจะมีค่าหรือไม่ (ผู้ใช้แจ้ง 2569-08-28)
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={rest["aria-label"]}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          // border-input (3.06:1) ไม่ใช่ border-border (1.92:1) — เหมือน input/select/date-picker ตัวอื่น
          "flex h-11 sm:h-9 w-full items-center justify-between gap-2 rounded-xl border border-input bg-card/60 px-3 py-2 text-left text-sm text-foreground shadow-sm backdrop-blur-sm transition-[color,box-shadow,border-color]",
          "focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          open && "border-primary/40 ring-2 ring-primary/15",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate", !value && "text-muted-foreground", showClear && "pr-5")}>{value || placeholder}</span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <div
          className={cn(
            // ทึบ (bg-popover) ไม่ใช้ .surface ที่โปร่ง 70% — กันเมนูใสเห็นทะลุฟอร์มด้านหลัง
            "absolute left-0 z-[120] w-full overflow-hidden rounded-xl border border-border bg-popover p-0 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.55)]",
            openUp ? "bottom-full mb-1" : "top-full mt-1"
          )}
        >
          <div className="border-b border-border px-3">
            <input
              ref={inputRef}
              type="text"
              autoComplete="off"
              spellCheck={false}
              role="combobox"
              aria-expanded={open}
              aria-controls={listboxId}
              aria-activedescendant={activeRow?.id}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder="พิมพ์เพื่อค้นหา หรือสร้างใหม่…"
              className="h-9 w-full bg-transparent text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
          <div id={listboxId} role="listbox" className="max-h-64 overflow-y-auto overscroll-contain p-1">
            {rows.length === 0 && (
              <div role="status" aria-live="polite" className="px-3 py-3 text-xs text-muted-foreground">
                ไม่พบตัวเลือกที่ตรงกับ “{query}”
              </div>
            )}
            {rows.map((row, i) => {
              const active = i === activeIndex;
              const selected = row.kind === "option" && value === row.value;
              return (
                <button
                  key={row.id}
                  id={row.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  ref={(el) => { if (el) optionRefs.current.set(row.id, el); else optionRefs.current.delete(row.id); }}
                  onMouseEnter={() => setActiveIndex(i)}
                  onClick={() => pick(row.value)}
                  className={cn(
                    "flex min-h-[24px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm",
                    row.kind === "create" ? "text-primary" : "text-foreground",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    active && "bg-primary/10"
                  )}
                >
                  {row.kind === "create" ? (
                    <span className="flex min-w-0 items-center gap-2"><Plus className="h-3.5 w-3.5 shrink-0" /><span className="truncate">เพิ่ม “{row.value}”</span></span>
                  ) : (
                    <>
                      <span className="min-w-0 truncate">{row.value}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {showClear && (
        <button
          type="button"
          aria-label="ล้างค่า"
          onClick={() => onChange("")}
          className={cn(
            "absolute right-7 top-1/2 z-10 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-destructive",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          )}
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
