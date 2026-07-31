import { ClipboardList, PackageCheck, Laptop, Undo2, Ban } from "lucide-react";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { formatDate } from "@/lib/utils";
import type { LoanStatus } from "@prisma/client";

export type LoanStatusData = {
  loanNo: string;
  assetLabel: string;
  assetId: string;
  borrowerFullName: string;
  departmentName: string | null;
  purpose: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
};

const STATUS_TH: Record<LoanStatus, string> = {
  requested: "รอ IT อนุมัติ",
  approved: "อนุมัติแล้ว — มารับเครื่องได้",
  picked_up: "รับเครื่องไปแล้ว",
  returned: "คืนเรียบร้อยแล้ว",
  cancelled: "คำขอถูกยกเลิก",
};

/** ขั้นที่ไปถึงแล้ว — index ใน STEPS (cancelled จัดการแยก ไม่เข้า stepper) */
const REACHED: Record<LoanStatus, number> = {
  requested: 0, approved: 1, picked_up: 2, returned: 3, cancelled: 0,
};

function LoanStatusCard({ loan }: { loan: LoanStatusData }) {
  const cancelled = loan.status === "cancelled";
  const reached = REACHED[loan.status];

  const steps: StepItem[] = [
    { key: "requested", label: "ส่งคำขอ", state: "done", icon: <ClipboardList className="h-4 w-4" /> },
    { key: "approved", label: "อนุมัติ", state: reached >= 1 ? "done" : "todo", icon: <PackageCheck className="h-4 w-4" /> },
    { key: "picked_up", label: "รับเครื่อง", state: reached >= 2 ? "done" : "todo", icon: <Laptop className="h-4 w-4" /> },
    { key: "returned", label: "คืนแล้ว", state: reached >= 3 ? "done" : "todo", icon: <Undo2 className="h-4 w-4" /> },
  ];
  // ขั้นถัดจากที่ไปถึงคือขั้นที่กำลังรออยู่
  if (!cancelled && reached < 3) steps[reached + 1].state = "active";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="font-mono text-lg text-primary">{loan.loanNo}</p>
        <p className="mt-0.5 text-sm text-foreground">{loan.assetLabel}</p>
        <p className="text-xs text-muted-foreground">{loan.assetId}</p>
      </div>

      {cancelled ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
          <Ban className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <p className="text-sm font-medium text-destructive">{STATUS_TH.cancelled}</p>
        </div>
      ) : (
        <>
          <StepTracker steps={steps} />
          <p className="text-center text-sm font-medium text-foreground">{STATUS_TH[loan.status]}</p>
        </>
      )}

      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-foreground/[0.02] p-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">ผู้ยืม</dt><dd className="text-foreground">{loan.borrowerFullName}</dd></div>
        <div><dt className="text-xs text-muted-foreground">แผนก</dt><dd className="text-foreground">{loan.departmentName ?? "-"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">วันที่จะใช้</dt><dd className="text-foreground">{formatDate(loan.startDate)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">กำหนดคืน</dt><dd className="text-foreground">{formatDate(loan.endDate)}</dd></div>
        <div className="col-span-2"><dt className="text-xs text-muted-foreground">ใช้สำหรับงาน</dt><dd className="whitespace-pre-wrap break-words text-foreground">{loan.purpose}</dd></div>
      </dl>
    </div>
  );
}

export function LoanStatusView({ loans }: { loans: LoanStatusData[] }) {
  return (
    <div className="flex flex-col gap-6">
      {loans.length > 1 && (
        <p className="text-xs text-muted-foreground">คำขอนี้มี {loans.length} เครื่อง</p>
      )}
      {loans.map((loan, i) => (
        <div key={loan.loanNo} className={i > 0 ? "border-t border-border pt-6" : undefined}>
          <LoanStatusCard loan={loan} />
        </div>
      ))}
    </div>
  );
}
