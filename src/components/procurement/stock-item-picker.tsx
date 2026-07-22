"use client";

import { useState, useRef, useEffect } from "react";
import { Check, PackageSearch, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type PickItem = { id: number; name: string; category: string | null; inStock: boolean; onHand?: number };

/**
 * เลือกอุปกรณ์จากคลัง หรือพิมพ์ชื่อเองถ้าไม่มีในรายการ
 * - เลือกจากรายการ → ผูก stockItemId (ลิงก์ catalog)
 * - พิมพ์เองไม่เลือก → stockItemId = null (free-text)
 * ของหมด (inStock=false) ยังเลือกได้ แต่ติดป้าย "หมด"
 * showOnHand: ฝั่ง IT โชว์ยอดจริง · ฝั่งพนักงานปิด (โชว์แค่ "หมด")
 */
export function StockItemPicker({
  items, value, onChange, showOnHand = false, inputClassName,
}: {
  items: PickItem[];
  value: { stockItemId: number | null; itemDescription: string };
  onChange: (v: { stockItemId: number | null; itemDescription: string }) => void;
  showOnHand?: boolean;
  inputClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const q = value.itemDescription.trim().toLowerCase();
  const matches = q
    ? items.filter((it) => it.name.toLowerCase().includes(q) || (it.category ?? "").toLowerCase().includes(q)).slice(0, 8)
    : items.slice(0, 8);

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <PackageSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={value.itemDescription}
          onChange={(e) => { onChange({ stockItemId: null, itemDescription: e.target.value }); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="เลือกจากคลัง หรือพิมพ์ชื่อเองถ้าไม่มี"
          className={cn(inputClassName, "w-full pl-9 pr-8")}
        />
        {value.stockItemId != null && (
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2" title="เลือกจากคลังแล้ว">
            <Check className="h-4 w-4 text-emerald-500" />
          </span>
        )}
        {value.stockItemId == null && value.itemDescription && (
          <button type="button" aria-label="ล้าง" onClick={() => onChange({ stockItemId: null, itemDescription: "" })}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-border bg-card shadow-lg">
          {matches.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-muted-foreground">ไม่พบในคลัง — พิมพ์ชื่อเพื่อขอเพิ่มได้เลย</div>
          ) : (
            matches.map((it) => {
              const selected = it.id === value.stockItemId;
              return (
                <button
                  type="button"
                  key={it.id}
                  onClick={() => { onChange({ stockItemId: it.id, itemDescription: it.name }); setOpen(false); }}
                  className={cn(
                    "flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]",
                    selected && "bg-primary/[0.06]"
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">{it.name}</span>
                    {it.category && <span className="block truncate text-2xs text-muted-foreground">{it.category}</span>}
                  </span>
                  {showOnHand ? (
                    <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-2xs font-medium tabular-nums", it.inStock ? "bg-muted text-muted-foreground" : "bg-red-500/10 text-red-600 dark:text-red-400")}>
                      คงเหลือ {it.onHand ?? 0}
                    </span>
                  ) : (
                    !it.inStock && <span className="shrink-0 rounded-md bg-red-500/10 px-1.5 py-0.5 text-2xs font-medium text-red-600 dark:text-red-400">หมด</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
