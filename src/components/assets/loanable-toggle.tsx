"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarRange } from "lucide-react";
import { Card } from "@/components/ui/card";
import { setAssetsLoanable } from "@/lib/actions/loans";

/** ตั้งค่าว่าเครื่องนี้เปิดให้ยืมชั่วคราวได้ไหม — โผล่ในหน้ายืม (/loans) และฟอร์มสาธารณะ /loan-request ทันทีที่เปิด */
export function LoanableToggle({ assetId, isLoanable }: { assetId: number; isLoanable: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function toggle() {
    start(async () => {
      const r = await setAssetsLoanable([assetId], !isLoanable);
      if (r.success) { toast.success(!isLoanable ? "เปิดให้ยืมได้แล้ว" : "ปิดไม่ให้ยืมแล้ว"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <Card className="flex items-center justify-between gap-3 p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-foreground/[0.03]">
          <CalendarRange className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs font-semibold text-foreground">ยืมชั่วคราวได้</p>
          <p className="text-2xs text-muted-foreground">เปิดแล้วจะโผล่ในตัวเลือกที่ /loans และฟอร์มขอยืมสาธารณะ</p>
        </div>
      </div>
      <button
        type="button" role="switch" aria-checked={isLoanable} disabled={pending} onClick={toggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${isLoanable ? "bg-primary" : "bg-muted"} disabled:opacity-50`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${isLoanable ? "translate-x-5" : "translate-x-0.5"}`} />
      </button>
    </Card>
  );
}
