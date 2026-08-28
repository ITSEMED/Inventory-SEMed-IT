"use client";

import { useEffect, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";

/**
 * กล่องยืนยันก่อนทำสิ่งที่ทำลายข้อมูล — **ห้ามใช้ `window.confirm`**
 * กล่องของเบราว์เซอร์ไม่เข้าธีม บล็อกทั้งเธรด บนมือถือแสดงชื่อโดเมนแทนบริบทที่ผู้ใช้กำลังทำ
 * และบางเบราว์เซอร์ให้ผู้ใช้กด "ไม่ต้องแสดงอีก" ซึ่งทำให้การยืนยันหายไปเงียบ ๆ
 *
 * ตั้งใจให้เป็น controlled component (ไม่ใช่ hook + provider) เพื่อให้ใช้ได้ทันทีในที่ที่ต้องการ
 * โดยไม่ต้องแตะ layout — ดู DESIGN.md หัวข้อ "บอกผลลัพธ์กับผู้ใช้"
 */
export function ConfirmDialog({
  open, onOpenChange, title, description, confirmLabel = "ยืนยัน", cancelLabel = "ยกเลิก",
  tone = "destructive", pending = false, onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  /** อธิบายผลที่จะเกิด ไม่ใช่แค่ถามซ้ำ — ผู้ใช้ต้องตัดสินใจได้จากข้อความนี้ */
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "destructive" | "default";
  pending?: boolean;
  onConfirm: () => void;
}) {
  const danger = tone === "destructive";
  console.log("[debug] ConfirmDialog RENDER (not effect) open=", open);
  useEffect(() => {
    console.log("[debug] ConfirmDialog open=", open, "title=", title);
    toast(`debug: ConfirmDialog render, open=${open}`);
  }, [open, title]);
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) onOpenChange(v); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {danger && (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-destructive/30 bg-destructive/10 text-destructive">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            {title}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">{description}</div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>{cancelLabel}</Button>
          <Button variant={danger ? "destructive" : "default"} loading={pending} onClick={onConfirm}>{confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
