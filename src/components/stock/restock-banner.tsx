"use client";

import { useState } from "react";
import { PackageX, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ReceiveStockDialog } from "./receive-stock-dialog";

export type RestockItem = { id: number; name: string; unit: string; onHand: number; reorderLevel: number; status: "out" | "low" };

const MAX_SHOWN = 6;

/** แถบ "ต้องเติมสต็อก" — คลิกการ์ดเปิด dialog รับเข้าให้เลย ไม่มีของใกล้หมด/หมด → ไม่ render อะไรเลย */
export function RestockBanner({ items, vendorNames = [] }: { items: RestockItem[]; vendorNames?: string[] }) {
  const [selected, setSelected] = useState<RestockItem | null>(null);
  if (items.length === 0) return null;

  const shown = items.slice(0, MAX_SHOWN);
  const remaining = items.length - shown.length;

  return (
    <Card className="mb-4 space-y-3 border-amber-500/25 bg-amber-500/[0.04] p-4">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-500" />
        <p className="font-manrope text-sm font-semibold text-foreground">ต้องเติมสต็อก</p>
        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-2xs font-semibold tabular-nums text-amber-600 dark:text-amber-400">{items.length} รายการ</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {shown.map((it) => (
          <button
            key={it.id}
            type="button"
            onClick={() => setSelected(it)}
            className={cn(
              "flex min-w-[150px] max-w-[220px] flex-col items-start gap-1 rounded-xl border px-3 py-2 text-left transition-colors",
              it.status === "out" ? "border-red-500/30 bg-red-500/[0.05] hover:bg-red-500/10" : "border-amber-500/30 bg-amber-500/[0.05] hover:bg-amber-500/10"
            )}
          >
            <span className="flex w-full min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
              {it.status === "out" && <PackageX className="h-3.5 w-3.5 shrink-0 text-red-500" />}
              <span className="min-w-0 truncate">{it.name}</span>
            </span>
            <span className={cn("text-2xs tabular-nums", it.status === "out" ? "text-red-500" : "text-amber-600 dark:text-amber-400")}>
              คงเหลือ {it.onHand} {it.unit} · จุดสั่งซื้อ {it.reorderLevel}
            </span>
          </button>
        ))}
      </div>
      {remaining > 0 && (
        <p className="text-2xs text-muted-foreground">+{remaining} รายการเพิ่มเติม — ดูทั้งหมดที่ตัวกรอง &ldquo;ใกล้หมด&rdquo;/&ldquo;หมด&rdquo; ในตารางด้านล่าง</p>
      )}

      {selected && (
        <ReceiveStockDialog
          open={!!selected}
          onOpenChange={(o) => !o && setSelected(null)}
          stockItemId={selected.id} unit={selected.unit} onHand={selected.onHand} vendorNames={vendorNames}
          onSuccess={() => setSelected(null)}
        />
      )}
    </Card>
  );
}
