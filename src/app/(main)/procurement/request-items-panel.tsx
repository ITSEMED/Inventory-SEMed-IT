"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PROC_ITEM_TH, ITEM_STATUS_CLASS, type ItemStatus } from "@/lib/procurement";

export type PanelItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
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
        const actionable = it.status !== "issued" && it.status !== "cancelled" && !requestClosed;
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
            {actionable && (
              <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-border/50 pt-2">
                <Button size="sm" onClick={() => onIssue(it)}>จ่าย</Button>
                <Button size="sm" variant="ghost" onClick={() => onAwaitStock(it)}>รอของเข้า</Button>
                <Button size="sm" variant="ghost" onClick={() => onCancelItem(it)}>ตัดออก</Button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
