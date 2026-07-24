import { Clock, PackageCheck, XCircle, Ban } from "lucide-react";
import { PROC_STATUS_TH, PROC_STEPS, PROC_ITEM_TH, ITEM_STATUS_CLASS, type ItemStatus } from "@/lib/procurement";
import { cn } from "@/lib/utils";
import type { ProcurementStatus } from "@prisma/client";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { RefreshButton } from "@/components/ui/refresh-button";

// ลำดับสถานะ → index บน stepper (approved/received ยุบเข้า ordered)
const STEP_INDEX: Record<ProcurementStatus, number> = {
  requested: 0, verified: 1, approved: 2, ordered: 2, received: 2, issued: 3, rejected: 0, cancelled: 0,
};

export type ProcReqItem = { lineNo: number; itemDescription: string; quantity: number; status: ItemStatus; createdAssetLabel: string | null };

type ProcReq = {
  requestNo: string;
  items: ProcReqItem[];
  status: ProcurementStatus;
  reporterName: string;
  department: { name: string } | null;
  resolutionNote: string | null;
  createdAt: Date;
  closedAt: Date | null;
  approvedByEmail: string | null;
};

function fmt(d: Date | null): string {
  if (!d) return "-";
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(d);
}

/** สถานะคำขอเบิกอุปกรณ์ (2 ขั้น: รอจ่าย → จ่ายแล้ว) + เคสตีกลับ/ยกเลิก */
export function ProcurementStatusView({ req }: { req: ProcReq }) {
  const issued = req.status === "issued";
  const negative = req.status === "rejected" || req.status === "cancelled";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`flex h-14 w-14 items-center justify-center rounded-2xl border ${issued ? "border-emerald-500/25 bg-emerald-500/10" : negative ? "border-destructive/25 bg-destructive/10" : "border-amber-500/25 bg-amber-500/10"}`}>
            {issued ? <PackageCheck className="h-7 w-7 text-emerald-500" /> : negative ? <XCircle className="h-7 w-7 text-destructive" /> : <Clock className="h-7 w-7 text-amber-500" />}
          </div>
          <div>
            <p className="font-mono text-sm font-semibold text-foreground">{req.requestNo}</p>
            <p className="text-sm text-muted-foreground">คำขอเบิกอุปกรณ์ · สถานะ: <span className="font-medium text-foreground">{PROC_STATUS_TH[req.status]}</span></p>
          </div>
        </div>
        <RefreshButton />
      </div>

      <div className="grid gap-2 rounded-xl border border-border bg-muted/20 p-4 text-sm">
        <Row label="ผู้ขอ" value={`${req.reporterName}${req.department ? ` · ${req.department.name}` : ""}`} />
        <div className="flex items-start justify-between gap-3">
          <span className="shrink-0 text-xs text-muted-foreground">อุปกรณ์</span>
          <div className="min-w-0 flex-1 space-y-1 text-right">
            {req.items.map((i) => (
              <div key={i.lineNo} className="flex flex-wrap items-center justify-end gap-1.5">
                <span className="text-foreground">{i.itemDescription} × {i.quantity}</span>
                <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", ITEM_STATUS_CLASS[i.status])}>{PROC_ITEM_TH[i.status]}</span>
                {i.createdAssetLabel && <span className="font-mono text-2xs text-primary">{i.createdAssetLabel}</span>}
              </div>
            ))}
          </div>
        </div>
        <Row label="วันที่ยื่นคำขอ" value={fmt(req.createdAt)} />
        {req.closedAt && <Row label={issued ? "วันที่จ่าย" : "วันที่ปิดเรื่อง"} value={fmt(req.closedAt)} />}
        {issued && req.approvedByEmail && <Row label="ผู้อนุมัติจ่าย" value={req.approvedByEmail} />}
        {negative && req.resolutionNote && <Row label="เหตุผล" value={req.resolutionNote} />}
      </div>

      {/* stepper 4 ขั้น */}
      {!negative ? (
        <StepTracker
          steps={PROC_STEPS.map((s, i): StepItem => {
            const cur = STEP_INDEX[req.status];
            const state = i < cur ? "done" : i === cur ? "active" : "todo";
            return { key: s.key, label: s.label, state, icon: i === PROC_STEPS.length - 1 ? <PackageCheck className="h-4 w-4" /> : undefined };
          })}
        />
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">
          <Ban className="h-4 w-4 shrink-0" /> คำขอนี้ถูก{req.status === "rejected" ? "ตีกลับ" : "ยกเลิก"}แล้ว
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 text-right text-foreground">{value}</span>
    </div>
  );
}
