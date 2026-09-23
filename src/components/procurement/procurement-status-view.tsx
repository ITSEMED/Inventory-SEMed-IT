import { Clock, PackageCheck, XCircle, Ban, Truck } from "lucide-react";
import { PROC_STATUS_TH, PROC_ITEM_TH, ITEM_STATUS_CLASS, procColumnOf, type ItemStatus } from "@/lib/procurement";
import { buildProcSteps } from "@/lib/procurement-flow";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import type { ProcurementStatus } from "@prisma/client";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { RefreshButton } from "@/components/ui/refresh-button";

export type ProcReqItem = {
  lineNo: number; itemDescription: string; quantity: number; issuedQty: number; status: ItemStatus;
  createdAssetLabel: string | null;
  /** เหตุผลที่ไม่อนุมัติ/ตัดออก — ส่งมาเฉพาะรายการที่ปิดแบบไม่ได้ของ */
  resolutionNote: string | null;
};

type ProcReq = {
  requestNo: string;
  items: ProcReqItem[];
  status: ProcurementStatus;
  reporterName: string;
  department: { name: string } | null;
  resolutionNote: string | null;
  createdAt: Date;
  closedAt: Date | null;
};

function fmt(d: Date | null): string {
  if (!d) return "-";
  // timeZone จำเป็น — Vercel รันเป็น UTC เวลาจะเพี้ยน 7 ชม. ถ้าไม่ระบุ
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE }).format(d);
}

/**
 * สถานะคำขอเบิกอุปกรณ์ฝั่งผู้ขอ (หน้าติดตามสาธารณะ)
 * ขั้นมาจาก buildProcSteps ตัวเดียวกับหน้า IT — เดิมคิด STEP_INDEX เองอีกชุด สองหน้าเลยพูดไม่ตรงกัน
 * ไม่แสดงอีเมลเจ้าหน้าที่ (เดิมโชว์ approvedByEmail ให้ใครก็ได้ที่มีลิงก์เห็น)
 */
export function ProcurementStatusView({ req }: { req: ProcReq }) {
  const col = procColumnOf(req.status, req.items);
  const issued = col === "issued";
  const negative = col === "rejected";
  const awaiting = col === "awaiting";
  const statusLabel = awaiting ? "รอของเข้า" : PROC_STATUS_TH[req.status];
  const steps = buildProcSteps({ status: req.status }, req.items);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`flex h-14 w-14 items-center justify-center rounded-2xl border ${issued ? "border-primary/25 bg-primary/10" : negative ? "border-destructive/25 bg-destructive/10" : "border-warm/25 bg-warm/10"}`}>
            {issued ? <PackageCheck className="h-7 w-7 text-primary" /> : negative ? <XCircle className="h-7 w-7 text-destructive" /> : awaiting ? <Truck className="h-7 w-7 text-warm" /> : <Clock className="h-7 w-7 text-warm" />}
          </div>
          <div>
            <p className="font-mono text-sm font-semibold text-foreground">{req.requestNo}</p>
            <p className="text-sm text-muted-foreground">คำขอเบิกอุปกรณ์ · สถานะ: <span className="font-medium text-foreground">{statusLabel}</span></p>
          </div>
        </div>
        <RefreshButton />
      </div>

      {awaiting && (
        <p className="rounded-xl border border-warm/25 bg-warm/[0.06] px-4 py-3 text-sm text-foreground">
          อุปกรณ์บางรายการยังไม่มีในคลัง IT กำลังดำเนินการจัดหา เมื่อของเข้าคลังแล้ว IT จะจ่ายให้ต่อทันที
        </p>
      )}

      <div className="grid gap-2 rounded-xl border border-border bg-muted/20 p-4 text-sm">
        <Row label="ผู้ขอ" value={`${req.reporterName}${req.department ? ` · ${req.department.name}` : ""}`} />
        <div className="flex items-start justify-between gap-3">
          <span className="shrink-0 text-xs text-muted-foreground">อุปกรณ์</span>
          <div className="min-w-0 flex-1 space-y-1.5 text-right">
            {req.items.map((i) => (
              <div key={i.lineNo}>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <span className="text-foreground">{i.itemDescription} × {i.quantity}</span>
                  <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", ITEM_STATUS_CLASS[i.status])}>{PROC_ITEM_TH[i.status]}</span>
                  {i.createdAssetLabel && <span className="font-mono text-2xs text-primary">{i.createdAssetLabel}</span>}
                </div>
                {i.resolutionNote && <p className="mt-0.5 text-xs text-muted-foreground">เหตุผล: {i.resolutionNote}</p>}
              </div>
            ))}
          </div>
        </div>
        <Row label="วันที่ยื่นคำขอ" value={fmt(req.createdAt)} />
        {req.closedAt && <Row label={issued ? "วันที่จ่าย" : "วันที่ปิดเรื่อง"} value={fmt(req.closedAt)} />}
        {negative && req.resolutionNote && <Row label="เหตุผล" value={req.resolutionNote} />}
      </div>

      {!negative ? (
        <StepTracker
          steps={steps.map((s, i): StepItem => ({
            key: s.key, label: s.label, state: s.state,
            icon: i === steps.length - 1 ? <PackageCheck className="h-4 w-4" /> : undefined,
          }))}
        />
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">
          <Ban className="h-4 w-4 shrink-0" /> คำขอนี้{req.status === "rejected" ? "ไม่ได้รับการอนุมัติ" : "ถูกยกเลิกแล้ว"}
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
