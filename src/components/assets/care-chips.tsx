"use client";

import { cn } from "@/lib/utils";
import type { CareRule, CareTone } from "./asset-row-config";

const TONE: Record<CareTone, { num: string; dot: string; ring: string }> = {
  red:    { num: "text-red-600 dark:text-red-400",       dot: "bg-red-500",     ring: "border-red-500/40 bg-red-500/5" },
  orange: { num: "text-orange-600 dark:text-orange-400", dot: "bg-orange-500",  ring: "border-orange-500/40 bg-orange-500/5" },
  slate:  { num: "text-slate-600 dark:text-slate-300",   dot: "bg-slate-400",   ring: "border-slate-400/40 bg-slate-400/5" },
  amber:  { num: "text-amber-600 dark:text-amber-400",   dot: "bg-amber-500",   ring: "border-amber-500/40 bg-amber-500/5" },
};

/** แถบ "ต้องดูแล" — การ์ดตัวเลขที่กดกรองได้ (เลือกทีละอัน) */
export function CareChips({ rules, counts, active, onToggle }: {
  rules: CareRule[];
  counts: Record<string, number>;
  active: string | null;
  onToggle: (key: string | null) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rules.map((rule) => {
        const n = counts[rule.key] ?? 0;
        const tone = TONE[rule.tone];
        const isActive = active === rule.key;
        const disabled = n === 0;
        return (
          <button key={rule.key} type="button" disabled={disabled}
            onClick={() => onToggle(isActive ? null : rule.key)}
            aria-pressed={isActive}
            aria-label={`กรองเฉพาะ${rule.label} ${n} รายการ`}
            className={cn(
              "flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors",
              isActive ? cn(tone.ring, "ring-2 ring-primary/30") : "border-border hover:border-primary/25",
              disabled && "opacity-40",
            )}>
            <span className={cn("text-2xl font-bold tabular-nums", tone.num)}>{n}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("h-1.5 w-1.5 rounded-full", tone.dot)} />
              {rule.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
