"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PROC_ITEM_TH, ITEM_STATUS_CLASS, isPartiallyIssued, type ItemStatus } from "@/lib/procurement";

export type PanelItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  /** จ่ายไปแล้วกี่ชิ้น — ขอ 2 จ่าย 1 เป็นเรื่องปกติ */
  issuedQty: number;
  status: ItemStatus; createdAssetLabel: string | null;
};

export function RequestItemsPanel({ items, requestClosed, onIssue, onAwaitStock, onCancelItem }: {
  items: PanelItem[];
  requestClosed: boolean;
  onIssue: (it: PanelItem) => void;
  onAwaitStock: (it: PanelItem) => void;
  onCancelItem: (it: PanelItem) => void;
}) {
  return (
    <div className="space-y-1.5">
      {items.map((it) => {
        const remaining = Math.max(0, it.quantity - it.issuedQty);
        // เดิมปุ่มหายทันทีที่ status = issued — ตอนนี้ยึด "ยังเหลือให้จ่ายไหม" เป็นเกณฑ์แทน
        // ไม่งั้นบรรทัดที่จ่ายไป 1 จาก 2 จะจ่ายส่วนที่เหลือไม่ได้เลย
        const actionable = remaining > 0 && it.status !== "cancelled" && !requestClosed;
        const partial = isPartiallyIssued(it);
        return (
          <div key={it.id} className="rounded-xl border border-border px-3 py-2">
            {/* แถวข้อมูล: คอลัมน์ตรงกันทุกแถว (ลำดับ · รายการ · จำนวน+สถานะ) */}
            <div className="grid grid-cols-[1.75rem_1fr_auto] items-start gap-x-3">
              <span className="pt-0.5 text-2xs tabular-nums text-muted-foreground">#{it.lineNo}</span>
              <div className="min-w-0">
                <span className="break-words text-xs font-medium text-foreground">{it.itemDescription}</span>
                {it.createdAssetLabel && (
                  <a href={`/assets/item/${it.createdAssetLabel}`} className="ml-2 font-mono text-2xs text-primary hover:underline">{it.createdAssetLabel}</a>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-2xs tabular-nums text-muted-foreground">× {it.quantity}</span>
                <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", ITEM_STATUS_CLASS[it.status])}>{PROC_ITEM_TH[it.status]}</span>
              </div>
            </div>

            {/* จ่ายไม่ครบต้องเห็นทันทีว่าค้างกี่ชิ้น — badge "รอของเข้า" อย่างเดียวไม่บอกจำนวน */}
            {partial && (
              <div className="mt-1.5 flex items-center gap-2 pl-[2.75rem]">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-foreground/10" role="img" aria-label={`จ่ายแล้ว ${it.issuedQty} จาก ${it.quantity} ชิ้น`}>
                  <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(it.issuedQty / it.quantity) * 100}%` }} />
                </div>
                <span className="text-2xs tabular-nums text-muted-foreground">
                  จ่ายแล้ว {it.issuedQty}/{it.quantity} · ค้างอีก <span className="font-semibold text-amber-600 dark:text-amber-400">{remaining}</span>
                </span>
              </div>
            )}

            {actionable && (
              <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-border/50 pt-2">
                <Button size="sm" onClick={() => onIssue(it)}>{partial ? `จ่ายที่เหลือ (${remaining})` : "จ่าย"}</Button>
                {!partial && <Button size="sm" variant="ghost" onClick={() => onAwaitStock(it)}>รอของเข้า</Button>}
                <Button size="sm" variant="ghost" onClick={() => onCancelItem(it)}>ตัดออก</Button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
