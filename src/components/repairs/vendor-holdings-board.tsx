"use client";

import { Store, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VendorHolding } from "@/lib/utils/vendor-holdings";

/**
 * แถบสรุป "ตอนนี้ของอยู่ที่ร้านไหนบ้าง" — ตอบคำถามที่ตารางแบนตอบไม่ได้ในตาเดียว
 * กดเพื่อกรองตารางด้านล่างให้เหลือเฉพาะร้านนั้น กดซ้ำเพื่อยกเลิกการกรอง
 *
 * เรียงจากร้านที่ค้างนานสุด (ดู groupVendorHoldings) — ของที่ดองอยู่นานที่สุดต้องสะดุดตาก่อน
 */
export function VendorHoldingsBoard({
  holdings,
  selectedKey,
  onSelect,
}: {
  holdings: VendorHolding[];
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}) {
  if (holdings.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
        <Store className="h-3.5 w-3.5" aria-hidden="true" />
        ตอนนี้อยู่ที่ร้าน
      </p>
      <div className="flex flex-wrap gap-2">
        {holdings.map((h) => {
          const active = selectedKey === h.key;
          return (
            <button
              key={h.key}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(active ? null : h.key)}
              className={cn(
                "neb-pill flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-left sm:min-h-0 sm:py-1.5",
                active && "neb-pill-active",
              )}
            >
              <span className="min-w-0 max-w-[12rem] truncate text-xs font-medium">{h.label}</span>
              <span className="shrink-0 rounded-full bg-foreground/[0.08] px-1.5 py-0.5 text-2xs font-bold tabular-nums">
                {h.count}
              </span>
              {h.maxDaysOut != null && (
                <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
                  ค้าง {h.maxDaysOut} วัน
                </span>
              )}
              {/* ห้ามสื่อด้วยสีอย่างเดียว (DESIGN.md §6) — มีทั้งไอคอนและคำว่า "เกินกำหนด" กำกับ */}
              {h.overdue > 0 && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-destructive/12 px-1.5 py-0.5 text-2xs font-semibold text-destructive">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  เกินกำหนด {h.overdue}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
