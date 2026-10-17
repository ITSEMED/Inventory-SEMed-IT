"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import type { CountSessionItemRow } from "@/lib/actions/stock-count";
import { NX_DLG } from "@/styles/nx-fonts";

/** ปุ่มดูประวัติการนับก่อนหน้า — โผล่เฉพาะรายการที่ถูกนับมากกว่า 1 ครั้งในรอบเดียวกัน (append-only)
 *  ตามที่ design spec สัญญาไว้ว่า "นับซ้ำชิ้นเดิม...ยังดูประวัติการนับก่อนหน้าได้" */
export function CountHistoryButton({ item, triggerClassName }: { item: CountSessionItemRow; /** ปุ่มในหน้าธีม nx */ triggerClassName?: string }) {
  const [open, setOpen] = useState(false);
  if (item.history.length <= 1) return null;

  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>ประวัติ ({item.history.length})</button>
      ) : (
        <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs text-muted-foreground" onClick={() => setOpen(true)}>
          <History className="h-3.5 w-3.5" /> ประวัติ ({item.history.length})
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`${NX_DLG} max-w-sm`}>
          <DialogHeader>
            <DialogTitle>ประวัติการนับ — {item.name}</DialogTitle>
            <DialogDescription>นับทั้งหมด {item.history.length} ครั้งในรอบนี้ (เรียงเก่า→ใหม่)</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {item.history.map((h, i) => (
              <div key={h.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/10 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-foreground">ครั้งที่ {i + 1}: {h.countedQty.toLocaleString()} {item.unit}</p>
                  <p className="text-muted-foreground">{formatDateTime(h.countedAt)}{h.countedByEmail ? ` · ${h.countedByEmail}` : ""}</p>
                  {h.confirmed && h.confirmedByEmail && <p className="text-muted-foreground">ผู้ตรวจ: {h.confirmedByEmail}</p>}
                </div>
                {h.confirmed ? <Badge variant="active">ยืนยันแล้ว</Badge> : <Badge variant="secondary">ยังไม่ยืนยัน</Badge>}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
