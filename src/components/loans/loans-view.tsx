"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Laptop, PackageCheck, Undo2, X, Clock, Copy } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { approveLoan, cancelLoan } from "@/lib/actions/loans";
import { EventCalendar, type CalendarEvent, type CalendarKindMeta } from "@/components/shared/event-calendar";
import type { LoanStatus } from "@prisma/client";
import { LoanCustodyDialog, type LoanCustodyDialogData } from "@/components/loans/loan-custody-dialog";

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

const CAL_KIND_META: Record<string, CalendarKindMeta> = {
  approved: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "อนุมัติแล้ว รอรับเครื่อง" },
  picked_up: { cls: "border-l-4 border-l-amber-500 bg-amber-500/5 text-amber-600 dark:text-amber-400", dotCls: "bg-amber-500", legendLabel: "กำลังยืม" },
};

/** คัดลอกลิงก์ติดตามให้ผู้ยืม — ลิงก์เปิดได้โดยไม่ต้องล็อกอิน */
function CopyTrackLink({ token }: { token: string }) {
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}/track-loan/${token}`);
          toast.success("คัดลอกลิงก์ติดตามแล้ว");
        } catch {
          toast.error("คัดลอกไม่สำเร็จ");
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-2xs text-muted-foreground transition-colors hover:text-foreground"
      title={`รหัสติดตาม ${formatTrackToken(token)}`}
    >
      <Copy className="h-3 w-3" aria-hidden="true" /> ลิงก์ติดตาม
    </button>
  );
}

function ActiveActions({ loan, pending, currentUser, onApprove, onCancel }: {
  loan: LoanRow; pending: boolean; currentUser: { id: number | null; fullName: string };
  onApprove: () => void; onCancel: () => void;
}) {
  const custodyData: LoanCustodyDialogData = {
    id: loan.id, loanNo: loan.loanNo, assetLabel: `${loan.assetId} · ${loan.assetLabel}`,
    borrowerFullName: loan.borrowerFullName,
    defaultAccessories: loan.status === "approved" ? loan.assetLoanAccessories : loan.handoverAccessories,
    // กรองซ้ำโดยตั้งใจ — loan-custody-dialog เองก็กรองซ้ำอีกชั้นด้วย attachments ที่ส่งเข้าไปตรงๆ (ไม่ใช่ผ่าน custodyData) กันรูป handover/return ปนกันถ้าใครลบการกรองจุดใดจุดหนึ่งออกในอนาคต
    attachments: loan.attachments.filter((a) => a.phase === (loan.status === "approved" ? "handover" : "returned")),
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {loan.status === "requested" && (
        <button onClick={onApprove} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-2xs font-medium text-primary hover:bg-primary/15 disabled:opacity-50">
          <PackageCheck className="h-3 w-3" aria-hidden="true" /> อนุมัติ
        </button>
      )}
      {loan.status === "approved" && (
        <LoanCustodyDialog
          loan={custodyData} phase="handover" currentUser={currentUser}
          trigger={
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-2xs font-medium text-amber-600 hover:bg-amber-500/15 disabled:opacity-50 dark:text-amber-400">
              <Laptop className="h-3 w-3" aria-hidden="true" /> รับเครื่องแล้ว
            </button>
          }
        />
      )}
      {loan.status === "picked_up" && (
        <LoanCustodyDialog
          loan={custodyData} phase="returned" currentUser={currentUser}
          trigger={
            <button disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-2xs font-medium text-emerald-600 hover:bg-emerald-500/15 disabled:opacity-50 dark:text-emerald-400">
              <Undo2 className="h-3 w-3" aria-hidden="true" /> คืนแล้ว
            </button>
          }
        />
      )}
      {(loan.status === "requested" || loan.status === "approved") && (
        <button onClick={onCancel} disabled={pending} className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-2xs font-medium text-destructive hover:bg-destructive/15 disabled:opacity-50">
          <X className="h-3 w-3" aria-hidden="true" /> ยกเลิก
        </button>
      )}
    </div>
  );
}

export function LoansView({ loans, currentUser }: { loans: LoanRow[]; currentUser: { id: number | null; fullName: string } }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const active = loans.filter((l) => l.status !== "returned" && l.status !== "cancelled");
  const history = loans.filter((l) => l.status === "returned" || l.status === "cancelled");

  const events: CalendarEvent[] = active
    .filter((l) => l.status === "approved" || l.status === "picked_up")
    .map((l): CalendarEvent => ({
      key: `l${l.id}`, date: l.startDate, endDate: l.endDate, kind: l.status,
      label: `${l.assetId} · ${l.borrowerFullName}`, href: `/assets/item/${l.assetId}`,
    }));

  function act(fn: (id: number) => Promise<{ success: boolean; error?: string }>, id: number, successMsg: string) {
    start(async () => {
      const r = await fn(id);
      if (r.success) { toast.success(successMsg); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-6">
      <EventCalendar events={events} kindMeta={CAL_KIND_META} />

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" /> รายการยืมที่ยังไม่จบ ({active.length})
        </h2>
        {active.length === 0 ? (
          <Card className="p-8 text-center text-xs text-muted-foreground">ไม่มีรายการยืมค้าง</Card>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {active.map((l) => (
              <Card key={l.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-primary">{l.loanNo}</p>
                    <Link href={`/assets/item/${l.assetId}`} className="text-sm font-medium text-foreground hover:underline">{l.assetId} · {l.assetLabel}</Link>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-2xs font-medium ${STATUS_META[l.status].cls}`}>{STATUS_META[l.status].label}</span>
                </div>
                <p className="text-xs text-muted-foreground">{l.borrowerFullName}{l.borrowerPhone ? ` · ${l.borrowerPhone}` : ""}{l.departmentName ? ` · ${l.departmentName}` : ""}</p>
                <p className="text-xs text-muted-foreground">{l.purpose}</p>
                <p className="text-xs tabular-nums text-muted-foreground">{formatDate(l.startDate)} – {formatDate(l.endDate)}</p>
                <ActiveActions
                  loan={l} pending={pending} currentUser={currentUser}
                  onApprove={() => act(approveLoan, l.id, "อนุมัติแล้ว")}
                  onCancel={() => act(cancelLoan, l.id, "ยกเลิกแล้ว")}
                />
                {l.trackToken && <CopyTrackLink token={l.trackToken} />}
              </Card>
            ))}
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ประวัติ ({history.length})</h2>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-2xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2 text-left">เลขที่</th><th className="px-3 py-2 text-left">อุปกรณ์</th><th className="px-3 py-2 text-left">ผู้ยืม</th>
                  <th className="px-3 py-2 text-left">ช่วงวัน</th><th className="px-3 py-2 text-left">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 font-mono text-primary">{l.loanNo}</td>
                    <td className="px-3 py-2 text-foreground">{l.assetId} · {l.assetLabel}</td>
                    <td className="px-3 py-2 text-muted-foreground">{l.borrowerFullName}</td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">{formatDate(l.startDate)} – {formatDate(l.endDate)}</td>
                    <td className="px-3 py-2"><span className={`rounded-full border px-2 py-0.5 text-2xs font-medium ${STATUS_META[l.status].cls}`}>{STATUS_META[l.status].label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}
    </div>
  );
}
