"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PROC_ITEM_TH, type ItemStatus } from "@/lib/procurement";

export type PanelItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  status: ItemStatus; createdAssetLabel: string | null;
};

const ITEM_CLASS: Record<ItemStatus, string> = {
  pending:        "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  awaiting_stock: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  issued:         "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  cancelled:      "bg-muted text-muted-foreground",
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
          <div key={it.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border px-3 py-2">
            <span className="shrink-0 text-2xs text-muted-foreground">#{it.lineNo}</span>
            <span className="min-w-0 break-words text-xs font-medium text-foreground">{it.itemDescription}</span>
            <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">× {it.quantity}</span>
            <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-2xs font-medium", ITEM_CLASS[it.status])}>{PROC_ITEM_TH[it.status]}</span>
            {it.createdAssetLabel && (
              <a href={`/assets/item/${it.createdAssetLabel}`} className="shrink-0 font-mono text-2xs text-primary hover:underline">{it.createdAssetLabel}</a>
            )}
            {actionable && (
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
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
