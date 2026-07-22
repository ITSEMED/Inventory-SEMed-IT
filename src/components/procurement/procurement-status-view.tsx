import { CheckCircle2, Clock, PackageCheck, XCircle, Ban } from "lucide-react";
import { PROC_STATUS_TH } from "@/lib/procurement";
import type { ProcurementStatus } from "@prisma/client";

type ProcReq = {
  requestNo: string;
  itemDescription: string;
  quantity: number;
  status: ProcurementStatus;
  reporterName: string;
  department: { name: string } | null;
  resolutionNote: string | null;
  createdAt: Date;
  closedAt: Date | null;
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
      <div className="flex items-center gap-3">
        <div className={`flex h-14 w-14 items-center justify-center rounded-2xl border ${issued ? "border-emerald-500/25 bg-emerald-500/10" : negative ? "border-destructive/25 bg-destructive/10" : "border-amber-500/25 bg-amber-500/10"}`}>
          {issued ? <PackageCheck className="h-7 w-7 text-emerald-500" /> : negative ? <XCircle className="h-7 w-7 text-destructive" /> : <Clock className="h-7 w-7 text-amber-500" />}
        </div>
        <div>
          <p className="font-mono text-sm font-semibold text-foreground">{req.requestNo}</p>
          <p className="text-sm text-muted-foreground">คำขอเบิกอุปกรณ์ · สถานะ: <span className="font-medium text-foreground">{PROC_STATUS_TH[req.status]}</span></p>
        </div>
      </div>

      <div className="grid gap-2 rounded-xl border border-border bg-muted/20 p-4 text-sm">
        <Row label="ผู้ขอ" value={`${req.reporterName}${req.department ? ` · ${req.department.name}` : ""}`} />
        <Row label="อุปกรณ์" value={`${req.itemDescription} × ${req.quantity}`} />
        <Row label="วันที่ยื่นคำขอ" value={fmt(req.createdAt)} />
        {req.closedAt && <Row label={issued ? "วันที่จ่าย" : "วันที่ปิดเรื่อง"} value={fmt(req.closedAt)} />}
        {negative && req.resolutionNote && <Row label="เหตุผล" value={req.resolutionNote} />}
      </div>

      {/* stepper 2 ขั้น */}
      {!negative ? (
        <div className="flex items-center gap-2">
          <Step done label="ส่งคำขอแล้ว" icon={<CheckCircle2 className="h-4 w-4" />} />
          <div className={`h-0.5 flex-1 ${issued ? "bg-emerald-500/50" : "bg-border"}`} />
          <Step done={issued} label={issued ? "จ่ายอุปกรณ์แล้ว" : "รอ IT ตรวจ + จ่าย"} icon={issued ? <PackageCheck className="h-4 w-4" /> : <Clock className="h-4 w-4" />} />
        </div>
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

function Step({ done, label, icon }: { done?: boolean; label: string; icon: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <span className={`flex h-9 w-9 items-center justify-center rounded-full border ${done ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500" : "border-amber-500/40 bg-amber-500/10 text-amber-500"}`}>{icon}</span>
      <span className="max-w-[90px] text-2xs text-muted-foreground">{label}</span>
    </div>
  );
}
