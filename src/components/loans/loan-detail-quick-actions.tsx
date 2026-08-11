"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PackageCheck, X } from "lucide-react";
import { approveLoan, cancelLoan } from "@/lib/actions/loans";
import type { LoanStatus } from "@prisma/client";

/**
 * ปุ่ม "อนุมัติ" / "ยกเลิกคำร้อง" สำหรับหน้ารายละเอียดใบยืม (/loans/[loanNo])
 * เดิมมีแค่ในการ์ดที่หน้ารายการ (loans-view.tsx) — คนเปิดจากลิงก์ตรง/แชร์เข้ามาที่หน้าใบเต็ม
 * ต้องเปิดหน้ารายการก่อนถึงจะอนุมัติ/ยกเลิกได้ ใช้ action เดิม (`approveLoan`/`cancelLoan`) ไม่สร้างซ้ำ
 */
export function LoanDetailQuickActions({ loanId, status }: { loanId: number; status: LoanStatus }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function act(fn: (id: number) => Promise<{ success: boolean; error?: string }>, successMsg: string) {
    start(async () => {
      const r = await fn(loanId);
      if (r.success) { toast.success(successMsg); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      {status === "requested" && (
        <button onClick={() => act(approveLoan, "อนุมัติแล้ว")} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 disabled:opacity-50">
          <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" /> อนุมัติ
        </button>
      )}
      {(status === "requested" || status === "approved") && (
        <button onClick={() => act(cancelLoan, "ยกเลิกแล้ว")} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/15 disabled:opacity-50">
          <X className="h-3.5 w-3.5" aria-hidden="true" /> ยกเลิกคำร้อง
        </button>
      )}
    </>
  );
}
