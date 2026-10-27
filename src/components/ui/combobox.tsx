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

  /**
   * เปิดแบบ modal เฉพาะตอนที่ combobox อยู่ใน Dialog — แก้บั๊ก "รายการเลื่อนไม่ได้บนมือถือ"
   * (ผู้ใช้แจ้ง 2569-08-30: เปิดรายการร้าน/บริษัทในกล่อง "บันทึกการเข้าซ่อม" แล้วนิ้วปัดไม่ขึ้นเลย)
   *
   * สาเหตุ: Radix Dialog เป็น modal เสมอ ข้างในห่อด้วย react-remove-scroll ซึ่งดัก `touchmove` ที่ระดับ
   * document แล้ว preventDefault ทุกอีเวนต์ที่ "ไม่ได้อยู่ใน shard" — shard มีแค่ DialogContent ตัวเดียว
   * แต่แผงของ combobox portal ออกไปอยู่ที่ document.body (นอก DialogContent) ระบบเลยตีเป็นการเลื่อน
   * พื้นหลังแล้วบล็อกทิ้ง ทั้งที่ `max-h-64 overflow-y-auto` ด้านล่างถูกต้องอยู่แล้ว (กดเลือกยังได้ปกติ
   * เพราะ click ไม่ถูกบล็อก — ตรงกับอาการที่เจอ)
   *
   * ใส่ `modal` ให้ Popover ก็จะ mount react-remove-scroll ของตัวเองทับเข้า lockStack เป็นตัวบนสุด
   * ตัวของ Dialog จะ bail ออกทันที (เช็ก `lockStack[last] !== Style`) แล้วตัวของ Popover ซึ่งมี shard
   * เป็นแผงตัวเองจะยอมให้เลื่อนในแผงได้จริง
   *
   * ทำไมไม่ใส่ `modal` ตลอด: react-remove-scroll จะถอด scrollbar ของหน้าแล้วชดเชยด้วย padding-right
   * — ถ้า combobox อยู่บนหน้าธรรมดา (ไม่ใช่ใน dialog) หน้าจะกระตุกทุกครั้งที่เปิดแผงบนเดสก์ท็อป
   * ส่วนตอนอยู่ใน dialog นั้น scrollbar ถูกถอดไปแล้วโดย Dialog จึงไม่ขยับซ้ำ
   */
  // ref วางที่ <div> ครอบ ไม่ใช่ที่ปุ่ม — ปุ่มเป็น RP.Trigger asChild ซึ่ง Radix ต้องใช้ ref ตัวนั้นเอง
  const anchorRef = React.useRef<HTMLDivElement>(null);
  /**
   * ตัดสินตั้งแต่ตอน mount ว่าอยู่ใน Dialog ไหม — **ห้ามย้ายไปคำนวณใน onOpenChange**
   * (ผู้ใช้แจ้ง 2569-08-31: ช่อง "สี/ตัวเลือก" ในกล่องเพิ่ม/แก้ไขรายการสต๊อก พิมพ์ไม่ได้เลย)
   *
   * ของเดิมตั้ง `setModal(...)` ในจังหวะเดียวกับ `setOpen(true)` React จึง batch ทั้งคู่เป็นเรนเดอร์เดียว
   * แต่ Radix เลือก PopoverContentModal vs PopoverContentNonModal จาก `context.modal` ตอนเรนเดอร์นั้น
   * และ `onOpenAutoFocus` (ที่เราใช้โฟกัสช่องค้นหา) ยิงครั้งเดียวตอน mount ของแผง — แผงจึง mount แบบ
   * non-modal (`trapFocus: false`) ไปแล้วก่อนที่ modal จะมีผล
   *
   * ผลคือ FocusScope ของ Dialog (trapped อยู่) ดึงโฟกัสกลับไปที่ปุ่ม trigger ทันทีทุกครั้ง เพราะแผง
   * portal ออกไปอยู่นอก DialogContent = "นอกกรง" ในสายตา focus trap → กดแล้วแผงเปิด เลือกจากรายการได้
   * (pointer-events ถูกแก้ไปแล้วรอบก่อน) แต่ **พิมพ์ไม่ได้เลย** เพราะ input ไม่เคยได้โฟกัสจริง
   * — ร้ายแรงเป็นพิเศษตอนรายการตัวเลือกยังว่าง เพราะ "พิมพ์เพื่อสร้างใหม่" เป็นทางเดียวที่ใช้ได้
   *
   * ตั้งค่าตอน mount แทน = ค่านิ่งก่อนเปิดแผงเสมอ แผงจึง mount เป็น PopoverContentModal ตั้งแต่ครั้งแรก
   * (trapFocus: true) FocusScope ของแผงเข้าคิวทับของ Dialog ตามกลไก stack ของ Radix เอง โฟกัสจึงอยู่ที่
   * ช่องค้นหาได้จริง
   */
  const [modal, setModal] = React.useState(false);
  // แผงพอร์ทัลไปที่ Dialog ที่ครอบอยู่แทน document.body เมื่ออยู่ใน Dialog (2569-09-14 — ผู้ใช้แจ้ง
  // จริงบน Vivo X300 Pro/Chrome: เปิดแผงนี้จากในป็อปอัพดูรายละเอียดไอเดียแล้วกล่องเกินขอบขวาจอ) —
  // นี่คือทางแก้ที่ Radix แนะนำเองสำหรับ Popover ที่ซ้อนอยู่ใน Dialog (นอกจากปัญหา scroll ที่เคยแก้แล้ว
  // ด้านบน ยังมีรายงานเรื่องตำแหน่งเพี้ยนบนเบราว์เซอร์มือถือบางรุ่นเวลาแผง portal ออกไปนอก DOM subtree
  // ของ Dialog) ใช้จุด detect เดียวกับ `modal` ข้างบนเลย (พิสูจน์แล้วว่าหา Dialog บรรพบุรุษได้ถูกต้อง)
  // ไม่ส่งผลกับ Combobox ที่ไม่ได้อยู่ใน Dialog เลย (container เป็น null = Radix portal ไป body ตามเดิม)
  const [portalContainer, setPortalContainer] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    const dialogEl = anchorRef.current?.closest('[role="dialog"]') as HTMLElement | null;
    setModal(!!dialogEl);
    setPortalContainer(dialogEl);
  }, []);

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setQuery("");
  }

  React.useEffect(() => { setActiveIndex(0); }, [rows.length, query]);
  /**
   * เลื่อนเฉพาะกล่องรายการเอง — ห้ามใช้ scrollIntoView (ผู้ใช้แจ้ง 2569-10-17: กดช่องยี่ห้อ/รุ่นในหน้าต่าง
   * "เพิ่มอุปกรณ์" แล้วหน้าต่างเด้งขึ้นไปบนสุด) scrollIntoView เลื่อนกล่องบรรพบุรุษทุกชั้นด้วย รวมถึง
   * DialogContent ที่แผงนี้ portal เข้าไป — ตอนแผงเพิ่ง mount Radix ยังวางแผงไว้ที่ translate(0,-200%)
   * (เหนือหน้าต่าง) ก่อนวัดตำแหน่งจริง หน้าต่างจึงถูกเลื่อนขึ้นไปหาแผงที่ยังไม่เข้าที่
   */
  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const box = listRef.current;
    const el = optionRefs.current.get(rows[activeIndex]?.id ?? "");
    if (!box || !el) return;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight;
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
    <RP.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      {/* ปุ่มหลัก + ปุ่ม "✕ ล้างค่า" อยู่ในกรอบ relative เดียวกัน — X วางลอย (absolute) ไม่ใช่ flex sibling
          กันปุ่มหลักถูกบีบแคบกว่ากล่อง Select/Input ข้างๆ ตอนมีค่า (ผู้ใช้แจ้ง 2569-08-28) */}
      <div ref={anchorRef} className="relative w-full">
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
              // hsl(var(--svc)) ไม่ใช่ --primary ตรงๆ — เหมือน input.tsx (2569-09-15 ดูคอมเมนต์เต็มที่นั่น)
              "focus:border-[hsl(var(--svc)/0.4)] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--svc)/0.15)]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
              open && "border-[hsl(var(--svc)/0.4)] ring-2 ring-[hsl(var(--svc)/0.15)]",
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
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]"
            )}
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      <RP.Portal container={portalContainer ?? undefined}>
        <RP.Content
          side="bottom"
          align="start"
          sideOffset={4}
          avoidCollisions={openDirection === "auto"}
          // แผง portal เข้าไปใน Dialog ซึ่งมี transform + overflow-y-auto → ส่วนที่เลยขอบล่างของหน้าต่างถูกตัด
          // (ผู้ใช้แจ้ง 2569-10-27: ช่องตำแหน่งงานในหน้าต่างสั้นที่ /settings/m365-sync แผงจมใต้กรอบ)
          // ให้วัดที่ว่างจากขอบหน้าต่างแทนขอบจอ แผงจึงพลิกขึ้น/หดความสูงให้พอดีในหน้าต่าง
          collisionBoundary={portalContainer ?? undefined}
          collisionPadding={8}
          // preventScroll: เหตุผลเดียวกับการเลื่อนรายการด้านบน — focus() ธรรมดาจะเลื่อนหน้าต่างไปหาแผงที่ยังไม่เข้าที่
          onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus({ preventScroll: true }); }}
          style={{ width: "var(--radix-popover-trigger-width)" }}
          className={cn(
            // ทึบ (bg-popover) ไม่ใช้ .surface ที่โปร่ง 70% — กันเมนูใสเห็นทะลุฟอร์มด้านหลัง
            // pointer-events-auto: แผงนี้ portal ไป document.body — Radix Dialog (modal) ตั้ง
            // pointer-events:none ทั้ง body แล้วเปิดคืนเฉพาะใน DialogContent เท่านั้น ไม่งั้นคลิก/พิมพ์
            // ในแผงนี้ไม่ได้เลยเมื่อ Combobox อยู่ใน dialog (ดู date-picker.tsx บั๊กเดียวกัน)
            "pointer-events-auto z-[120] overflow-hidden rounded-xl border border-border bg-popover p-0 shadow-[0_28px_70px_-18px_rgba(0,0,0,0.55)]"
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
          {/* เพดานความสูง = min(16rem, ที่ว่างจริงที่ Radix วัดให้) — เดิมตรึงไว้ 16rem เฉย ๆ พอ trigger
              อยู่ค่อนล่างของจอมือถือ รายการจะยื่นพ้นขอบล่างไป 60-135px แล้วเลื่อนลงไปดูตัวเลือกท้าย ๆ
              ไม่ได้เลย (สแกน 2569-08-30 เจอที่ /access-requests/new, /loan-request, /today)
              ลบ 8px เผื่อ collisionPadding ที่ตั้งไว้ด้านบน */}
          <div ref={listRef} id={listboxId} role="listbox" className="relative max-h-[min(16rem,calc(var(--radix-popover-content-available-height)-3rem))] overflow-y-auto overscroll-contain p-1">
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
                    // hsl(var(--svc)) ไม่ใช่ --primary ตรงๆ — เหมือน input.tsx (2569-09-15)
                    row.kind === "create" ? "text-[hsl(var(--svc))]" : "text-foreground",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--svc)/0.4)]",
                    active && "bg-[hsl(var(--svc)/0.1)]"
                  )}
                >
                  {row.kind === "create" ? (
                    <span className="flex min-w-0 items-center gap-2"><Plus className="h-3.5 w-3.5 shrink-0" /><span className="truncate">เพิ่ม &ldquo;{row.value}&rdquo;</span></span>
                  ) : (
                    <>
                      <span className="min-w-0 truncate">{row.value}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--svc))]" />}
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
