"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { closeSession } from "@/lib/actions/stocktake";

export function CloseSessionButton({ sessionId, notFoundCount }: { sessionId: number; notFoundCount: number }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();

  async function handleClose() {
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

  return (
    <>
      {dialog}
      <Button variant="outline" className="gap-1.5" onClick={handleClose} disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
        ปิดรอบ
      </Button>
    </>
  );
}
