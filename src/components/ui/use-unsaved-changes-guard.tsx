"use client";

import { useEffect } from "react";
import type { ConfirmOptions } from "@/components/ui/use-confirm";

/**
 * กันปิด dialog ทั้งที่กรอกค้างไว้ยังไม่ได้บันทึก — ใช้คู่กับ useConfirm ของ dialog เดียวกัน
 * (แชร์กล่องยืนยันเดียวกัน ไม่ซ้อนกล่องยืนยัน 2 ชั้น) และเตือนก่อนออกจากหน้า/รีเฟรชด้วย beforeunload
 *
 *   const { confirm, dialog: confirmDialog } = useConfirm();
 *   const guardClose = useUnsavedChangesGuard(isDirty, confirm);
 *   <Dialog open={open} onOpenChange={(v) => guardClose(v, setOpen)}>
 */
export function useUnsavedChangesGuard(isDirty: boolean, confirm: (o: ConfirmOptions) => Promise<boolean>) {
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  return async (nextOpen: boolean, apply: (v: boolean) => void) => {
    if (nextOpen || !isDirty) { apply(nextOpen); return; }
    const ok = await confirm({
      title: "ทิ้งการแก้ไขที่ยังไม่ได้บันทึก?",
      description: "ข้อมูลที่แก้ไว้จะหายไปถ้าปิดตอนนี้โดยไม่บันทึก",
      tone: "destructive",
      confirmLabel: "ทิ้งการแก้ไข",
      cancelLabel: "กลับไปแก้ต่อ",
    });
    if (ok) apply(false);
  };
}
