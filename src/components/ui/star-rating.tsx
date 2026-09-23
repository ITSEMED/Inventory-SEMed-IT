"use client";

import { useRef, useState } from "react";
import { Star, X } from "lucide-react";
import { cn } from "@/lib/utils";

const SIZE = { sm: "h-3.5 w-3.5", md: "h-5 w-5" } as const;

/**
 * ดาวให้คะแนน 1-5 — โหมดแสดงผลอย่างเดียว (readOnly) หรือกดแก้ไขได้
 *
 * โหมดแก้ไขเป็น radiogroup จริง (ลูกศร ←/→, Home/End, roving tabindex) และมีปุ่มล้างคะแนนเมื่อส่ง
 * onClear — เดิมเป็นปุ่มเดี่ยว 5 ปุ่มขนาด 24px ติดกัน ไม่มีคีย์บอร์ด/ไม่มีทางล้างคะแนน แตะพลาดบนมือถือ
 * ง่ายมาก (คะแนนนี้ใช้ตัดสินใจต่อสัญญา) — ต่ำกว่า md ปุ่มขยายเป็น 44px ตามเกณฑ์เป้ากด
 * ช่องดาวที่ไม่ได้เลือกแยกด้วย fill ไม่ใช้ opacity ของสีตัวอักษร (DESIGN.md ห้าม text-muted-foreground/40)
 */
export function StarRating({
  value, onChange, onClear, readOnly = false, disabled = false, size = "md", className, label = "คะแนนผู้ให้บริการ",
}: {
  value: number | null;
  onChange?: (v: number) => void;
  onClear?: () => void;
  readOnly?: boolean;
  /** ระหว่างบันทึก — คงหน้าตาโหมดแก้ไขไว้ (ไม่สลับเป็น readOnly ที่ layout ต่างกัน) แค่กดไม่ได้ */
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
  label?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = hover ?? value ?? 0;

  if (readOnly) {
    return (
      <div role="img" aria-label={value ? `คะแนน ${value} จาก 5` : "ยังไม่ให้คะแนน"} className={cn("flex items-center gap-0.5", className)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            className={cn(SIZE[size], i <= (value ?? 0) ? "fill-warm text-warm" : "fill-muted text-border")}
            aria-hidden
          />
        ))}
        {!value && size === "md" && <span className="ml-1 text-xs text-muted-foreground">ยังไม่ให้คะแนน</span>}
      </div>
    );
  }

  const focusable = value ?? 1;
  function onKey(e: React.KeyboardEvent, i: number) {
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(5, i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(1, i - 1);
    else if (e.key === "Home") next = 1;
    else if (e.key === "End") next = 5;
    if (next == null) return;
    e.preventDefault();
    refs.current[next - 1]?.focus();
    onChange?.(next);
  }

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className="flex items-center" onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            ref={(el) => { refs.current[i - 1] = el; }}
            type="button"
            role="radio"
            aria-checked={value === i}
            aria-label={`${i} ดาว`}
            tabIndex={i === focusable ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange?.(i)}
            onKeyDown={(e) => onKey(e, i)}
            onMouseEnter={() => setHover(i)}
            className="flex h-11 w-9 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-wait md:h-7 md:w-7"
          >
            <Star className={cn(SIZE[size], i <= shown ? "fill-warm text-warm" : "fill-muted text-border")} aria-hidden />
          </button>
        ))}
      </div>
      {onClear && value != null && (
        <button
          type="button"
          onClick={onClear}
          disabled={disabled}
          aria-label="ล้างคะแนน"
          title="ล้างคะแนน"
          className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 md:h-7 md:w-7"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
