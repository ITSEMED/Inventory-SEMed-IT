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
  assetLoanAccessories: string[];
  handoverAccessories: string[];
  attachments: { id: number; phase: "handover" | "returned"; fileName: string | null; contentType: string | null; url: string | null }[];
};

const STATUS_META: Record<LoanStatus, { label: string; cls: string }> = {
  requested: { label: "รอตรวจ", cls: "border-sky-500/30 bg-sky-500/10 text-sky-500" },
  approved: { label: "อนุมัติแล้ว รอรับเครื่อง", cls: "border-primary/30 bg-primary/10 text-primary" },
  picked_up: { label: "กำลังยืม", cls: "border-amber-500/30 bg-amber-500/10 text-amber-500" },
  returned: { label: "คืนแล้ว", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" },
  cancelled: { label: "ยกเลิก", cls: "border-muted-foreground/30 bg-muted text-muted-foreground" },
};

function timeAgo(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "วันนี้";
  if (days === 1) return "เมื่อวาน";
  return `${days} วันที่แล้ว`;
}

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
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-600 hover:bg-amber-500/15 disabled:opacity-50 dark:text-amber-400">
              <Laptop className="h-3.5 w-3.5" aria-hidden="true" /> รับเครื่องแล้ว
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
        <div className="grid gap-3 lg:grid-cols-2">
          {shown.map((l) => (
            <Card
              key={l.id}
              className="cursor-pointer space-y-2.5 p-4 transition-colors hover:border-primary/40"
              onClick={() => router.push(`/loans/${l.loanNo}`)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-primary">{l.loanNo}</p>
                  <Link href={`/assets/item/${l.assetId}`} onClick={(e) => e.stopPropagation()} className="text-base font-semibold text-foreground hover:underline">{l.assetId} · {l.assetLabel}</Link>
                </div>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_META[l.status].cls}`}>{STATUS_META[l.status].label}</span>
              </div>
              <p className="text-sm text-foreground">{l.borrowerFullName}{l.borrowerPhone ? ` · ${l.borrowerPhone}` : ""}{l.departmentName ? ` · ${l.departmentName}` : ""}</p>
              <p className="text-sm text-muted-foreground">{l.purpose}</p>
              <p className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                <span>{formatDate(l.startDate)} – {formatDate(l.endDate)}</span>
                <span className="flex items-center gap-0.5 text-muted-foreground/70"><Clock className="h-3 w-3" aria-hidden="true" /> {timeAgo(l.startDate)}</span>
              </p>
              <ActiveActions
                loan={l} pending={pending} currentUser={currentUser}
                onApprove={() => act(approveLoan, l.id, "อนุมัติแล้ว")}
                onCancel={() => act(cancelLoan, l.id, "ยกเลิกแล้ว")}
              />
              {l.trackToken && <div onClick={(e) => e.stopPropagation()}><CopyTrackLinkButton token={l.trackToken} /></div>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
