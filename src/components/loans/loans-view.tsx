"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { CalendarDays, History as HistoryIcon, Laptop, PackageCheck, Undo2, X, Clock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { approveLoan, cancelLoan } from "@/lib/actions/loans";
import type { LoanStatus } from "@prisma/client";
import { LoanCustodyDialog, type LoanCustodyDialogData } from "@/components/loans/loan-custody-dialog";
import { CopyTrackLinkButton } from "@/components/loans/copy-track-link-button";
import { LoanStatusTabs, type LoanStatusTab } from "@/components/loans/loan-status-tabs";
import { LoanStatsCards, type LoanStats } from "@/components/loans/loan-stats";
import { timeAgo } from "@/lib/utils/time-ago";

export type LoanRow = {
  id: number;
  loanNo: string;
  assetId: string;
  assetLabel: string;
  borrowerFullName: string;
  borrowerPhone: string | null;
  departmentName: string | null;
  purpose: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  trackToken: string | null;
  /** หมายเหตุภายใน (คนละอย่างกับ purpose) — เดิมมีข้อมูลอยู่แล้วแต่การ์ดในหน้ารายการไม่เคยแสดง */
  note: string | null;
  /** null = มาจากฟอร์มสาธารณะ /loan-request, มีค่า = IT คีย์เอง — ให้บ่งบอกที่มาเหมือนหน้าคำขอเบิก */
  createdByEmail: string | null;
  assetLoanAccessories: string[];
  handoverAccessories: string[];
  attachments: { id: number; phase: "handover" | "returned"; fileName: string | null; contentType: string | null; url: string | null }[];
};

/**
 * ย้ายไป src/lib/loan-status.ts แล้ว — ห้ามประกาศค่าคงที่ที่ทั้งสองฝั่งใช้ไว้ในโมดูล "use client"
 * เพราะ server component ที่ import มา dot ใช้จะ throw ทั้งหน้า (ดูคอมเมนต์ในไฟล์นั้น)
 * คง re-export ไว้เพื่อไม่ต้องแก้ผู้ใช้เดิมในไฟล์นี้
 */
import { LOAN_STATUS_META as STATUS_META } from "@/lib/loan-status";
export { STATUS_META };

function ActiveActions({ loan, pending, currentUser, onApprove, onCancel }: {
  loan: LoanRow; pending: boolean; currentUser: { id: number | null; fullName: string };
  onApprove: () => void; onCancel: () => void;
}) {
  const custodyData: LoanCustodyDialogData = {
    id: loan.id, loanNo: loan.loanNo, assetLabel: `${loan.assetId} · ${loan.assetLabel}`,
    borrowerFullName: loan.borrowerFullName,
    defaultAccessories: loan.status === "approved" ? loan.assetLoanAccessories : loan.handoverAccessories,
    // กรองซ้ำโดยตั้งใจ — loan-custody-dialog เองก็กรองซ้ำอีกชั้นด้วย attachments ที่ส่งเข้าไปตรงๆ กันรูป handover/return ปนกัน
    attachments: loan.attachments.filter((a) => a.phase === (loan.status === "approved" ? "handover" : "returned")),
  };
  // stopPropagation ทุกปุ่ม — แถวทั้งแถวกดได้แล้ว (นำทางไปหน้าใบเต็ม) ปุ่ม action ต้องไม่ทำให้คลิกซ้อนกัน
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div className="flex flex-wrap gap-1.5" onClick={stop}>
      {loan.status === "requested" && (
        <button onClick={onApprove} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 disabled:opacity-50">
          <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" /> อนุมัติ
        </button>
      )}
      {loan.status === "approved" && (
        <LoanCustodyDialog
          loan={custodyData} phase="handover" currentUser={currentUser}
          trigger={
            // "รับเครื่องแล้ว" เดิมทำให้เข้าใจผิดว่ามีคนมารับไปแล้ว (จริงๆ ปุ่มนี้เปิดฟอร์มส่งมอบ)
            // และสีเหลืองซ้ำกับ badge สถานะ "กำลังยืม" (picked_up) — เปลี่ยนเป็นสีน้ำเงินแยกออกจากสถานะทั้งหมด
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-500/15 disabled:opacity-50 dark:text-blue-400">
              <Laptop className="h-3.5 w-3.5" aria-hidden="true" /> ส่งมอบเครื่อง
            </button>
          }
        />
      )}
      {loan.status === "picked_up" && (
        <LoanCustodyDialog
          loan={custodyData} phase="returned" currentUser={currentUser}
          trigger={
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-600 hover:bg-emerald-500/15 disabled:opacity-50 dark:text-emerald-400">
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> คืนแล้ว
            </button>
          }
        />
      )}
      {(loan.status === "requested" || loan.status === "approved") && (
        <button onClick={onCancel} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/15 disabled:opacity-50">
          <X className="h-3.5 w-3.5" aria-hidden="true" /> ยกเลิก
        </button>
      )}
    </div>
  );
}

export function LoansView({ loans, currentUser, stats }: { loans: LoanRow[]; currentUser: { id: number | null; fullName: string }; stats: LoanStats }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<LoanStatusTab>("requested");

  const active = loans.filter((l) => l.status !== "returned" && l.status !== "cancelled");
  const counts: Record<LoanStatusTab, number> = {
    requested: active.filter((l) => l.status === "requested").length,
    approved: active.filter((l) => l.status === "approved").length,
    picked_up: active.filter((l) => l.status === "picked_up").length,
  };
  const shown = active.filter((l) => l.status === tab);

  function act(fn: (id: number) => Promise<{ success: boolean; error?: string }>, id: number, successMsg: string) {
    start(async () => {
      const r = await fn(id);
      if (r.success) { toast.success(successMsg); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-4">
      <LoanStatsCards stats={stats} onSelectTab={setTab} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LoanStatusTabs active={tab} counts={counts} onChange={setTab} />
        <div className="flex items-center gap-2">
          <Link href="/loans/calendar" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> ปฏิทิน
          </Link>
          <Link href="/loans/history" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground">
            <HistoryIcon className="h-3.5 w-3.5" aria-hidden="true" /> ประวัติ
          </Link>
        </div>
      </div>

      {shown.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีรายการในสถานะนี้</Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {shown.map((l) => (
            <Card
              key={l.id}
              className="relative space-y-2.5 p-4 transition-colors hover:border-primary/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-primary">
                    <Link href={`/loans/${l.loanNo}`} className="after:absolute after:inset-0 after:content-['']">{l.loanNo}</Link>
                  </p>
                  <Link href={`/assets/item/${l.assetId}`} className="relative z-10 text-base font-semibold text-foreground hover:underline">{l.assetId} · {l.assetLabel}</Link>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_META[l.status].cls}`}>{STATUS_META[l.status].label}</span>
              </div>
              <p className="text-sm text-foreground">{l.borrowerFullName}{l.borrowerPhone ? ` · ${l.borrowerPhone}` : ""}{l.departmentName ? ` · ${l.departmentName}` : ""}</p>
              <p className="text-sm text-muted-foreground">{l.purpose}</p>
              <p className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                <span>{formatDate(l.startDate)} – {formatDate(l.endDate)}</span>
                {timeAgo(l.startDate) && <span className="flex items-center gap-0.5 text-muted-foreground/70"><Clock className="h-3 w-3" aria-hidden="true" /> {timeAgo(l.startDate)}</span>}
              </p>
              {/* รายละเอียดเพิ่มเติม — เดิมพื้นที่ตรงนี้ว่างเปล่าทั้งที่ข้อมูลมีอยู่แล้ว (หมายเหตุ/อุปกรณ์เสริม/ที่มาคำร้อง) */}
              {l.note && <p className="rounded-lg border border-border/60 bg-foreground/[0.02] px-2.5 py-1.5 text-xs text-muted-foreground">📝 {l.note}</p>}
              {l.assetLoanAccessories.length > 0 && (
                <p className="flex flex-wrap items-center gap-1 text-2xs text-muted-foreground">
                  {l.assetLoanAccessories.map((a) => (
                    <span key={a} className="rounded-md border border-border bg-foreground/[0.03] px-1.5 py-0.5">{a}</span>
                  ))}
                </p>
              )}
              <p className="text-2xs text-muted-foreground/80">{l.createdByEmail ? "⌨️ IT คีย์เอง" : "🌐 ฟอร์มพนักงาน"}</p>
              <div className="relative z-10">
                <ActiveActions
                  loan={l} pending={pending} currentUser={currentUser}
                  onApprove={() => act(approveLoan, l.id, "อนุมัติแล้ว")}
                  onCancel={() => act(cancelLoan, l.id, "ยกเลิกแล้ว")}
                />
              </div>
              {l.trackToken && <div className="relative z-10"><CopyTrackLinkButton token={l.trackToken} /></div>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
