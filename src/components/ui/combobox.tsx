"use client";

import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Combobox — เลือกจากรายการ หรือพิมพ์ค่าใหม่เองก็ได้
 *
 * ── ทำไมไม่ใช้ <input list> + <datalist> ──
 *   1. Chrome กรองรายการตามค่าที่ค้างอยู่ในช่อง — ถ้าช่องมี "Subscription" อยู่แล้ว
 *      กดเปิดจะเหลือตัวเลือกเดียวหรือไม่ขึ้นเลย (อาการ "เลือกยาก" ที่ผู้ใช้เจอ)
 *   2. ไม่มีลูกศร ไม่มี highlight เปิดด้วยคีย์บอร์ดไม่ได้ หน้าตาไม่ตรงกับ <Select> ข้าง ๆ
 *   3. id ของ datalist ต้องไม่ซ้ำทั้งหน้า พอสร้างหลายตัว (หนึ่งตัวต่อแถวตาราง) จะไปเกาะอันแรกหมด
 *
 * ── ทำไมต้องเป็น Radix Popover ไม่ใช่ portal ที่เขียนเอง ──
 * เวอร์ชันแรกเขียน portal + จัดตำแหน่งเองเพื่อหนี overflow ของ DialogContent แต่เจอสองปัญหา
 * ที่รากเดียวกัน คือ "แผงอยู่นอก layer ที่ Radix Dialog รู้จัก":
 *   · react-remove-scroll บล็อกลูกกลิ้งเมาส์ เพราะ target ไม่ได้อยู่ใน shard ของ dialog
 *   · FocusScope แบบ trapped ดึงโฟกัสกลับทุกครั้ง ทำให้ "พิมพ์ในช่องค้นหาไม่ได้เลย"
 * Popover ลงทะเบียนตัวเองเป็น layer ซ้อนกับ Dialog อย่างถูกต้อง ทั้งโฟกัส การเลื่อน
 * การกด Escape และการชนขอบจอ จึงทำงานเองหมด — และได้ลบโค้ดที่เขียนเองทิ้งไปทั้งก้อน
 * ข้อสรุปนี้ยังใช้ได้เหมือนเดิม จึงคง Radix Popover ไว้ในรอบแก้ไขนี้
 *
 * ── ทำไมเอา cmdk ออก ──
 * มีรายงานจากผู้ใช้ว่าในไดอะล็อก "ส่งซ่อม / เคลม" เปิดช่อง "ผู้จำหน่าย" แล้วเห็นรายชื่อ
 * ผู้จำหน่ายทั้ง 8 ครบ แต่กดชื่อแล้วไม่มีอะไรเกิดขึ้น หาสาเหตุจริงไม่เจอ — รายการไม่ว่าง,
 * pointer-events ของ Radix top layer ถูกต้อง, ไม่มี dialog/portal อื่นซ้อนทับ,
 * value/onSelect ต่อสายถูกต้อง — ตัดออกไปหมดแล้ว สิ่งที่เหลือให้สงสัยคือ cmdk เอง:
 * cmdk ไม่เรียก onSelect ตรง ๆ แต่ผูก event ของ DOM ตัวหนึ่งไว้กับ item element แล้วเรียก
 * callback ที่เก็บใน ref อีกที ซึ่งเป็นชั้นกลไกที่มองทะลุไม่ได้และเราก็ไม่ได้ใช้ประโยชน์จริง
 * (คอมโพเนนต์นี้ส่ง shouldFilter={false} และกรองเองอยู่แล้ว cmdk จึงมีหน้าที่แค่การเลื่อน
 * ด้วยลูกศรกับ data-selected) — การเอา cmdk ออกคือการตัดผู้ต้องสงสัยออกไปหนึ่งตัว
 * ไม่ใช่การพิสูจน์ว่านี่คือสาเหตุของบั๊ก ถ้าอาการยังเกิดซ้ำหลังแก้ ต้องหาสาเหตุใหม่ต่อ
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

/** แถวหนึ่งในรายการ: ตัวเลือกจริง หรือแถว "เพิ่ม …" */
type Row = { id: string; kind: "option"; value: string } | { id: string; kind: "create"; value: string };

export function Combobox({
  value, onChange, options, placeholder = "เลือกหรือพิมพ์…",
  allowCreate = true, clearable = true, disabled, className, id, ...rest
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const optionRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

  const baseId = React.useId();
  const listboxId = `${baseId}-listbox`;

  const q = query.trim().toLowerCase();
  const list = React.useMemo(() => {
    const uniq = Array.from(new Set(options.filter(Boolean)));
    return q ? uniq.filter((o) => o.toLowerCase().includes(q)) : uniq; // ว่าง = โชว์ครบ
  }, [options, q]);
  const canCreate = allowCreate && query.trim() !== "" && !options.some((o) => o.toLowerCase() === q);

  const rows: Row[] = React.useMemo(() => {
    const out: Row[] = [];
    if (canCreate) out.push({ id: `${baseId}-create`, kind: "create", value: query.trim() });
    for (const o of list) out.push({ id: `${baseId}-opt-${o}`, kind: "option", value: o });
    return out;
  }, [canCreate, list, query, baseId]);

  React.useEffect(() => { if (!open) setQuery(""); }, [open]);
  React.useEffect(() => { setActiveIndex(0); }, [rows.length, query]);

  React.useEffect(() => {
    if (!open) return;
    const row = rows[activeIndex];
    if (!row) return;
    optionRefs.current.get(row.id)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open, rows]);

  const pick = (v: string) => { onChange(v); setOpen(false); };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => (rows.length === 0 ? 0 : (i + 1) % rows.length));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => (rows.length === 0 ? 0 : (i - 1 + rows.length) % rows.length));
        break;
      case "Home":
        e.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        e.preventDefault();
        setActiveIndex(rows.length - 1 < 0 ? 0 : rows.length - 1);
        break;
      case "Enter": {
        e.preventDefault();
        const row = rows[activeIndex];
        if (row) pick(row.value);
        break;
      }
      case "Escape":
        e.preventDefault();
        setOpen(false);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  const activeRow = rows[activeIndex];

  return (
    <div className="flex items-center gap-1">
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          {/* role="combobox" อยู่ในช่องค้นหา <input> ข้างใน panel แทน ไม่ใช่ปุ่มนี้ */}
          <button
            type="button"
            id={id}
            disabled={disabled}
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-label={rest["aria-label"]}
            style={{ touchAction: "manipulation" }}
            className={cn(
              "flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-border bg-card/60 px-3 py-2 text-left text-sm text-foreground shadow-sm backdrop-blur-sm transition-all",
              "focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
              open && "border-primary/40 ring-2 ring-primary/15",
              "disabled:cursor-not-allowed disabled:opacity-50",
              className
            )}
          >
            <span className={cn("min-w-0 flex-1 truncate", !value && "text-muted-foreground/70")}>{value || placeholder}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              inputRef.current?.focus();
            }}
            // ให้กว้างเท่าปุ่มเสมอ และไม่สูงเกินพื้นที่ว่างจริงบนจอ (Radix คำนวณให้)
            className="surface z-[120] w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-xl border border-border/80 p-0 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.75)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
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
                onKeyDown={handleInputKeyDown}
                placeholder="พิมพ์เพื่อค้นหา หรือสร้างใหม่…"
                style={{ touchAction: "manipulation" }}
                className="h-9 w-full bg-transparent text-base sm:text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
              />
            </div>
            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              className="max-h-[min(16rem,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-contain p-1"
            >
              {rows.length === 0 && (
                <div role="status" aria-live="polite" className="px-3 py-3 text-xs text-muted-foreground">
                  ไม่พบตัวเลือกที่ตรงกับ “{query}”
                </div>
              )}
              {rows.map((row, i) => {
                const active = i === activeIndex;
                if (row.kind === "create") {
                  return (
                    <button
                      key={row.id}
                      id={row.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      ref={(el) => { if (el) optionRefs.current.set(row.id, el); else optionRefs.current.delete(row.id); }}
                      onMouseEnter={() => setActiveIndex(i)}
                      onClick={() => pick(row.value)}
                      style={{ touchAction: "manipulation" }}
                      className={cn(
                        "flex min-h-[24px] w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-primary",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                        active && "bg-primary/10"
                      )}
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 truncate">เพิ่ม “{row.value}”</span>
                    </button>
                  );
                }
                const selected = value === row.value;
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
                    style={{ touchAction: "manipulation" }}
                    className={cn(
                      "flex min-h-[24px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-foreground",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                      active && "bg-primary/10"
                    )}
                  >
                    <span className="min-w-0 truncate">{row.value}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      {clearable && value && !disabled && (
        <button
          type="button"
          aria-label="ล้างค่า"
          onClick={() => onChange("")}
          style={{ touchAction: "manipulation" }}
          className={cn(
            "shrink-0 rounded p-1 text-muted-foreground hover:text-destructive",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          )}
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
