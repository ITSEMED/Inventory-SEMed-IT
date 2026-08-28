"use client";

import * as React from "react";
import * as RP from "@radix-ui/react-popover";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Combobox — เลือกจากรายการ หรือพิมพ์ค่าใหม่เองก็ได้
 *
 * ── ประวัติ: ทำไมเคยเลิกใช้ portal แล้วกลับมาใช้ใหม่ (2569-08-28) ──
 * เวอร์ชันก่อนเปลี่ยนไปเรนเดอร์แผงเป็น <div> ธรรมดาอยู่ใน DOM เดียวกับ trigger (ไม่ portal) เพราะตอนนั้น
 * portal ทำเอง (ReactDOM.createPortal ตรงๆ ไม่ผ่าน Dialog layer stack) แล้วเจอบั๊ก: คลิกตัวเลือกในแผงที่
 * อยู่นอก DialogContent ถูก Dialog ตีความเป็น "คลิกนอกกรอบ" แล้วปิด dialog แทนที่จะเลือกค่า
 *
 * แต่วิธีไม่ portal นั้นสร้างบั๊กที่ร้ายแรงกว่า: แผงที่วางเป็น position:absolute อยู่ใต้ ancestor ที่เป็น
 * บล็อกธรรมดา (ไม่ได้ตั้ง stacking context เอง) จะ "หนีไม่พ้น" sibling section ที่มาทีหลังใน DOM เสมอ ไม่ว่า
 * จะตั้ง z-index สูงแค่ไหน — เพราะ z-index มีผลแค่ภายใน stacking context เดียวกัน ถ้า ancestor ทั้งคู่ (ของ
 * แผงกับของ section ที่มาทีหลัง) ไม่ได้ตั้ง stacking context ของตัวเอง ทั้งคู่จะถูกจัดเป็น "ชั้นเดียวกัน" แล้ว
 * เรียงตามลำดับ DOM ธรรมดา — section ที่มาทีหลังชนะเสมอ ทดสอบแยกยืนยันแล้วว่าไม่มีทางแก้ด้วย CSS ฝั่ง
 * ancestor เลย (ลองทั้งใส่/เอา transform ออกจาก animation ครอบ ก็ยังเป็นเหมือนเดิม) เจอที่ฟอร์ม
 * /access-request ตอนใช้ Combobox แทน native <input list=datalist> (ผู้ใช้แจ้ง 2569-08-28)
 *
 * ทางแก้ที่ถูกจริง: ใช้ Radix Popover (ตระกูลเดียวกับ Radix Dialog — ทั้งคู่แชร์ dismissable-layer stack
 * เดียวกัน) แทนการ portal มือเปล่า — Radix เองรู้จัก layer ของกันและกัน คลิกในแผงที่ portal มาจาก Popover
 * จึงไม่ถูก Dialog ตีความเป็น outside-click (ต่างจาก portal มือเปล่าที่ Dialog มองไม่เห็น layer นี้เลย) แก้ทั้ง
 * สองบั๊กพร้อมกัน: แผงพ้นปัญหา DOM-order/stacking-context เพราะ portal ไปอยู่ที่ document.body จริง (เหมือน
 * Select ที่ไม่เคยมีปัญหานี้) และยังใช้ในกล่อง Dialog ได้ปลอดภัยเหมือนเดิม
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
   * ทิศทางเปิดแผง: "auto" (ค่าเริ่มต้น) ให้ Radix ตรวจพื้นที่ว่างจริงแล้วยกขึ้น/ลงเอง (ใช้ boundary ของ
   * viewport จริง แม่นกว่าเดิมเพราะ portal ออกไปอยู่ที่ document.body แล้ว ไม่ติดปัญหา overflow ของ
   * ancestor) "down" บังคับเปิดลงเสมอ (ปิด collision detection) — ใช้เมื่อรู้แน่ว่าพื้นที่ด้านล่างพอ
   */
  openDirection?: "auto" | "down";
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
}

type Row = { id: string; kind: "option" | "create"; value: string };

export function Combobox({
  value, onChange, options, placeholder = "เลือกหรือพิมพ์…",
  allowCreate = true, clearable = true, openDirection = "auto", disabled, className, id, ...rest
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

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

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setQuery("");
  }

  React.useEffect(() => { setActiveIndex(0); }, [rows.length, query]);
  React.useEffect(() => {
    if (!open) return;
    optionRefs.current.get(rows[activeIndex]?.id ?? "")?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open, rows]);

  const pick = (v: string) => { onChange(v); onOpenChange(false); };

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setActiveIndex((i) => (rows.length === 0 ? 0 : (i + 1) % rows.length)); break;
      case "ArrowUp": e.preventDefault(); setActiveIndex((i) => (rows.length === 0 ? 0 : (i - 1 + rows.length) % rows.length)); break;
      case "Home": e.preventDefault(); setActiveIndex(0); break;
      case "End": e.preventDefault(); setActiveIndex(Math.max(0, rows.length - 1)); break;
      case "Enter": { e.preventDefault(); const row = rows[activeIndex]; if (row) pick(row.value); break; }
      case "Escape": e.preventDefault(); onOpenChange(false); break;
    }
  }

  const activeRow = rows[activeIndex];
  const showClear = clearable && !!value && !disabled;

  return (
    <RP.Root open={open} onOpenChange={onOpenChange}>
      {/* ปุ่มหลัก + ปุ่ม "✕ ล้างค่า" อยู่ในกรอบ relative เดียวกัน — X วางลอย (absolute) ไม่ใช่ flex sibling
          กันปุ่มหลักถูกบีบแคบกว่ากล่อง Select/Input ข้างๆ ตอนมีค่า (ผู้ใช้แจ้ง 2569-08-28) */}
      <div className="relative w-full">
        <RP.Trigger asChild>
          <button
            type="button"
            id={id}
            disabled={disabled}
            aria-haspopup="listbox"
            aria-label={rest["aria-label"]}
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
        </RP.Trigger>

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

      <RP.Portal>
        <RP.Content
          side="bottom"
          align="start"
          sideOffset={4}
          avoidCollisions={openDirection === "auto"}
          onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus(); }}
          style={{ width: "var(--radix-popover-trigger-width)" }}
          className={cn(
            // ทึบ (bg-popover) ไม่ใช้ .surface ที่โปร่ง 70% — กันเมนูใสเห็นทะลุฟอร์มด้านหลัง
            "z-[120] overflow-hidden rounded-xl border border-border bg-popover p-0 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.55)]"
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
                ไม่พบตัวเลือกที่ตรงกับ &ldquo;{query}&rdquo;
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
                    <span className="flex min-w-0 items-center gap-2"><Plus className="h-3.5 w-3.5 shrink-0" /><span className="truncate">เพิ่ม &ldquo;{row.value}&rdquo;</span></span>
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
        </RP.Content>
      </RP.Portal>
    </RP.Root>
  );
}
