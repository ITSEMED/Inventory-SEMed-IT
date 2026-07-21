"use client";

import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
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

export function Combobox({
  value, onChange, options, placeholder = "เลือกหรือพิมพ์…",
  allowCreate = true, clearable = true, disabled, className, id, ...rest
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const q = query.trim().toLowerCase();
  const list = React.useMemo(() => {
    const uniq = Array.from(new Set(options.filter(Boolean)));
    return q ? uniq.filter((o) => o.toLowerCase().includes(q)) : uniq; // ว่าง = โชว์ครบ
  }, [options, q]);
  const canCreate = allowCreate && query.trim() !== "" && !options.some((o) => o.toLowerCase() === q);

  React.useEffect(() => { if (!open) setQuery(""); }, [open]);

  const pick = (v: string) => { onChange(v); setOpen(false); };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-label={rest["aria-label"]}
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
      </Popover.Trigger>

      <Popover.Portal>
        {/* แผงนี้ portal ไป document.body — Radix Dialog (modal) ตั้ง pointer-events:none ทั้ง body
            จึงต้องใส่ `pointer-events-auto` ที่แผง ไม่งั้นจะคลิกเลือกรายการไม่ได้เมื่ออยู่ใน dialog */}
        <Popover.Content
          align="start"
          sideOffset={6}
          // ให้กว้างเท่าปุ่มเสมอ และไม่สูงเกินพื้นที่ว่างจริงบนจอ (Radix คำนวณให้)
          className="surface pointer-events-auto z-[120] w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-xl border border-border/80 p-0 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.75)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <Command shouldFilter={false} loop>
            <div className="border-b border-border px-3">
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="พิมพ์เพื่อค้นหา หรือสร้างใหม่…"
                className="h-9 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
              />
            </div>
            <Command.List className="max-h-[min(16rem,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-contain p-1">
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
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
