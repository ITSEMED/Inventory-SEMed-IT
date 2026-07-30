"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

const SIZE = { sm: "h-3.5 w-3.5", md: "h-5 w-5" } as const;

/** ดาวให้คะแนน 1-5 — โหมดแสดงผลอย่างเดียว (readOnly) หรือกดแก้ไขได้ */
export function StarRating({
  value, onChange, readOnly = false, size = "md", className,
}: {
  value: number | null;
  onChange?: (v: number) => void;
  readOnly?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;

  if (readOnly) {
    return (
      <div role="img" aria-label={value ? `คะแนน ${value} จาก 5` : "ยังไม่ให้คะแนน"} className={cn("flex items-center gap-0.5", className)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            className={cn(SIZE[size], i <= (value ?? 0) ? "fill-amber-400 text-amber-400" : "fill-transparent text-muted-foreground/40")}
            aria-hidden
          />
        ))}
        {!value && size === "md" && <span className="ml-1 text-2xs text-muted-foreground">ยังไม่ให้คะแนน</span>}
      </div>
    );
  }

  return (
    <div className={cn("flex items-center gap-0.5", className)} onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          onClick={() => onChange?.(i)}
          onMouseEnter={() => setHover(i)}
          aria-label={`ให้คะแนน ${i} ดาว`}
          className="flex h-6 w-6 items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <Star className={cn(SIZE[size], i <= shown ? "fill-amber-400 text-amber-400" : "fill-transparent text-muted-foreground/40")} aria-hidden />
        </button>
      ))}
    </div>
  );
}
