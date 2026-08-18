"use client";

import { useState } from "react";
import Link from "next/link";
import { PackageX, AlertTriangle, ArrowDownToLine, PackageCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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

/** แท็บ "ของใกล้หมด" — ข้อมูลชุดเดียวกับ RestockBanner แต่ไม่ตัดที่ 6 และแจกแจงรายละเอียดต่อชิ้น
 *  (แถบด้านบนตั้งใจให้สั้น เตือนแล้วผ่านไป ส่วนแท็บนี้คือที่ที่ผู้ใช้ตั้งใจมานั่งไล่สั่งของจริง) */
export function RestockList({ items, vendorNames = [] }: { items: RestockItem[]; vendorNames?: string[] }) {
  const [selected, setSelected] = useState<RestockItem | null>(null);

  if (items.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-2 p-10 text-center">
        <PackageCheck className="h-9 w-9 text-emerald-500/60" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">ไม่มีรายการใกล้หมด</p>
        <p className="text-xs text-muted-foreground">ทุกรายการยังอยู่เหนือจุดสั่งซื้อ</p>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map((it) => {
        const out = it.status === "out";
        // แนะนำสั่งเพิ่มให้ถึงสองเท่าของจุดสั่งซื้อ — เผื่อรอบถัดไปไม่ต้องกลับมาสั่งซ้ำทันที
        const suggested = Math.max(1, it.reorderLevel * 2 - it.onHand);
        return (
          <Card key={it.id} className={cn("space-y-3 p-4", out ? "border-red-500/25 bg-red-500/[0.03]" : "border-amber-500/25 bg-amber-500/[0.03]")}>
            <div className="flex items-start justify-between gap-2">
              <Link href={`/stock/${it.id}`} className="min-w-0 text-sm font-semibold text-foreground hover:text-primary hover:underline">
                {it.name}
              </Link>
              <span className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-2xs font-semibold",
                out ? "border-red-500/30 bg-red-500/10 text-red-500" : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              )}>
                {out ? "หมด" : "ใกล้หมด"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-border bg-foreground/[0.02] px-2 py-2">
                <p className="text-2xs text-muted-foreground">คงเหลือ</p>
                <p className={cn("font-manrope text-lg font-bold tabular-nums", out ? "text-red-500" : "text-amber-500")}>{it.onHand}</p>
              </div>
              <div className="rounded-xl border border-border bg-foreground/[0.02] px-2 py-2">
                <p className="text-2xs text-muted-foreground">จุดสั่งซื้อ</p>
                <p className="font-manrope text-lg font-bold tabular-nums text-foreground">{it.reorderLevel || "-"}</p>
              </div>
              <div className="rounded-xl border border-border bg-foreground/[0.02] px-2 py-2">
                <p className="text-2xs text-muted-foreground">แนะนำสั่ง</p>
                <p className="font-manrope text-lg font-bold tabular-nums text-primary">{it.reorderLevel > 0 ? suggested : "-"}</p>
              </div>
            </div>
            <Button variant="primary" size="sm" className="w-full gap-1.5 text-xs" onClick={() => setSelected(it)}>
              <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" /> รับเข้าสต็อก
            </Button>
          </Card>
        );
      })}

      {selected && (
        <ReceiveStockDialog
          open={!!selected}
          onOpenChange={(o) => !o && setSelected(null)}
          stockItemId={selected.id} unit={selected.unit} onHand={selected.onHand} vendorNames={vendorNames}
          onSuccess={() => setSelected(null)}
        />
      )}
    </div>
  );
}
