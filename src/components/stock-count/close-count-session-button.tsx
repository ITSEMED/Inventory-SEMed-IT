"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { closeCountSession } from "@/lib/actions/stock-count";

export function CloseCountSessionButton({ sessionId, uncountedCount, triggerClassName }: { sessionId: number; uncountedCount: number; /** ปุ่มในหน้าธีม nx */ triggerClassName?: string }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();

  async function handleClose() {
    const ok = await confirm({
      title: "ปิดรอบนับสต็อก?",
      description: uncountedCount > 0
        ? `ยังมี ${uncountedCount.toLocaleString()} รายการที่ยังไม่ได้นับ/ยืนยัน — ปิดรอบแล้วนับเพิ่มไม่ได้อีก ของที่ค้างจะยังคงเป็นยอดเดิมในระบบ`
        : "นับครบทุกรายการแล้ว — ปิดรอบแล้วนับเพิ่มไม่ได้อีก",
      confirmLabel: "ปิดรอบ",
      tone: uncountedCount > 0 ? "destructive" : "default",
    });
    if (!ok) return;
    start(async () => {
      const res = await closeCountSession({ sessionId });
      if (!res.ok) {
        toast.error(res.error ?? "ปิดรอบไม่สำเร็จ");
        return;
      }
      toast.success("ปิดรอบนับแล้ว");
      router.refresh();
    });
  }

  return (
    <>
      {dialog}
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={handleClose} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Lock aria-hidden="true" />}ปิดรอบ
        </button>
      ) : (
      <Button variant="outline" className="gap-1.5" onClick={handleClose} disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
        ปิดรอบ
      </Button>
      )}
    </>
  );
}
