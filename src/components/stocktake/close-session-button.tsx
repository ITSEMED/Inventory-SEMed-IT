"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/use-confirm";
import { closeSession } from "@/lib/actions/stocktake";

/**
 * ปิดรอบตรวจนับ — หน้ารอบ (ธีม nx) เรียกจากเมนู "…" จึงเป็น hook: วาง `dialog` ไว้ในหน้า แล้วเรียก `run()` จากปุ่มไหนก็ได้
 * ถามก่อนเสมอและบอกสิ่งที่จะเกิดจริง (ปิดแล้วนับเพิ่มไม่ได้)
 */
export function useCloseSession(sessionId: number, notFoundCount: number) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();

  async function run() {
    // ถามให้จบก่อนค่อยเริ่ม transition — เรียก confirm() ใน startTransition แล้วหน้าต่างไม่เปิด (React 19)
    const ok = await confirm({
      title: "ปิดรอบตรวจนับ?",
      description: notFoundCount > 0
        ? `ยังมี ${notFoundCount.toLocaleString()} เครื่องที่ยังไม่ถูกนับ — ปิดรอบแล้วรายการเหล่านี้จะยังค้างอยู่ในรายงานว่า "หาไม่เจอ" นับเพิ่มหลังปิดรอบไม่ได้แล้ว`
        : "ทุกเครื่องถูกนับครบแล้ว — ปิดรอบแล้วจะบันทึกเป็นการตรวจเช็คประจำปีให้อัตโนมัติ นับเพิ่มไม่ได้อีก",
      confirmLabel: "ปิดรอบ",
      tone: notFoundCount > 0 ? "destructive" : "default",
    });
    if (!ok) return;
    start(async () => {
      const res = await closeSession({ sessionId });
      if (!res.ok) { toast.error(res.error ?? "ปิดรอบไม่สำเร็จ"); return; }
      toast.success("ปิดรอบตรวจนับแล้ว");
      router.refresh();
    });
  }

  return { dialog, run, pending };
}
