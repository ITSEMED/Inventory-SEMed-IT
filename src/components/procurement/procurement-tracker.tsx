import type { ReactNode } from "react";
import { FileText, ClipboardCheck, Truck, PackageCheck, XCircle } from "lucide-react";
import type { ProcurementStatus, ProcurementItemStatus } from "@prisma/client";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { PROC_STATUS_TH, procColumnOf } from "@/lib/procurement";
import { buildProcSteps, procItemSummary } from "@/lib/procurement-flow";
import { loanProgress } from "@/lib/loan-progress";
import { FlowTracker, type FlowStep, type FlowTone } from "@/components/ui/flow-tracker";

/**
 * ตัวติดตามคำขอเบิกอุปกรณ์ — โครงเดียวกับใบยืม (ดีไซน์ 2d/2b) เปลี่ยนเป็นภาษาของงานเบิก
 *
 * เส้นตายคือ `neededByDate` (วันที่ต้องการของ) แทน `endDate` ของใบยืม
 * และแถบล่างวัด **ความคืบหน้ารายรายการ** ไม่ใช่เวลา เพราะใบเดียวมีหลายรายการเป็นเรื่องปกติ
 */

const STEP_ICON: Record<string, ReactNode> = {
  requested: <FileText className="h-5 w-5" aria-hidden="true" />,
  review: <ClipboardCheck className="h-5 w-5" aria-hidden="true" />,
  awaiting: <Truck className="h-5 w-5" aria-hidden="true" />,
  issued: <PackageCheck className="h-5 w-5" aria-hidden="true" />,
};

const STATUS_CLS: Record<ProcurementStatus, string> = {
  requested: "border-border bg-muted/60 text-muted-foreground",
  verified: "border-violet/40 bg-violet/15 text-violet",
  approved: "border-violet/40 bg-violet/15 text-violet",
  ordered: "border-warm/40 bg-warm/15 text-warm",
  received: "border-violet/40 bg-violet/15 text-violet",
  issued: "border-primary/40 bg-primary/15 text-primary",
  rejected: "border-destructive/40 bg-destructive/15 text-destructive",
  cancelled: "border-border bg-muted/60 text-muted-foreground",
};

export type ProcTrackerData = {
  status: ProcurementStatus;
  createdAt: Date | string;
  neededByDate: Date | string | null;
  verifiedAt: Date | string | null;
  verifiedByEmail: string | null;
  closedAt: Date | string | null;
  reporterName: string;
  items: { status: ProcurementItemStatus; quantity: number; issuedQty: number }[];
};

const asDate = (v: Date | string | null | undefined): Date | null => {
  if (!v) return null;
  const d = typeof v === "string" ? new Date(v) : v;
  return isNaN(d.getTime()) ? null : d;
};

export function ProcurementTracker({ req, actions }: { req: ProcTrackerData; actions?: ReactNode }) {
  const created = asDate(req.createdAt) ?? new Date();
  const needed = asDate(req.neededByDate);
  const closed = asDate(req.closedAt);
  const summary = procItemSummary(req.items);
  const dead = req.status === "rejected" || req.status === "cancelled";
  const done = req.status === "issued";

  /* ใช้ตัวคำนวณเดียวกับใบยืม — คำถามเหมือนกันเป๊ะ ("เส้นตาย + วันนี้ + จบหรือยัง")
     แมป: ยังไม่จบ = picked_up (กำลังเดินเรื่อง) · จ่ายแล้ว = returned · ตีกลับ/ยกเลิก = cancelled */
  const p = needed
    ? loanProgress({
        startDate: created,
        endDate: needed,
        status: dead ? "cancelled" : done ? "returned" : "picked_up",
        returnedAt: closed,
        now: new Date(),
      })
    : null;

  const tone: FlowTone = dead ? "dead"
    : done ? (p?.tone === "returned-late" ? "done-late" : "done")
    : !p ? "pending"
    : p.tone === "overdue" ? "overdue"
    : p.tone === "due-soon" ? "due-soon"
    : "ok";

  const headline =
    dead ? `คำขอนี้${req.status === "rejected" ? "ไม่ได้รับการอนุมัติ" : "ถูกยกเลิก"}แล้ว — หยุดที่ขั้นที่ทำไปแล้ว`
    : done ? (p?.lateDays ? `จ่ายอุปกรณ์ครบแล้ว แต่ช้ากว่าที่ต้องการ ${p.lateDays} วัน` : "จ่ายอุปกรณ์ครบแล้ว")
    : !p ? "ยังไม่ได้ระบุวันที่ต้องการของ — ไม่มีเส้นตายให้ติดตาม"
    : p.tone === "overdue" ? `เลยวันที่ต้องการของมาแล้ว ${p.daysOverdue} วัน`
    : p.daysLeft === 0 ? "ต้องการของภายในวันนี้"
    : `ยังทันกำหนด — ต้องการของภายใน ${p.daysLeft} วัน`;

  // พูดได้เฉพาะสิ่งที่ระบบทำจริง — ไม่มีการแจ้งกลับผู้ขอ มีแต่กระดานงานของ IT
  const hint = dead || done ? null
    : summary.awaitingStock > 0 ? `มี ${summary.awaitingStock} รายการรอของเข้าคลัง`
    : null;

  const col = procColumnOf(req.status, req.items);
  const statusLabel = col === "awaiting" ? "รอของเข้า" : PROC_STATUS_TH[req.status];
  const steps: FlowStep[] = buildProcSteps(req, req.items).map((s) => {
    const at = s.key === "requested" ? created
      : s.key === "review" ? asDate(req.verifiedAt)
      : s.key === "issued" && done ? closed : null;
    const sub = s.key === "requested" ? req.reporterName
      : s.key === "review" ? req.verifiedByEmail
      : s.key === "awaiting" && summary.awaitingStock > 0 ? `${summary.awaitingStock} รายการ`
      : s.key === "issued" && summary.qtyTotal > 0 ? `${summary.qtyIssued}/${summary.qtyTotal} ชิ้น`
      : null;
    const isLastTodo = s.key === "issued" && s.state !== "done";

    return {
      key: s.key,
      label: s.label,
      state: s.state,
      icon: STEP_ICON[s.key],
      sub,
      time: at ? (
        <span className="text-2xs tabular-nums text-muted-foreground">{formatDateTime(at)}</span>
      ) : s.state === "done" && s.key !== "review" && s.key !== "awaiting" ? (
        // ใบเก่าที่คีย์ก่อนแก้บั๊กบันทึกเวลา — บอกตรง ๆ ห้าม backfill ด้วย createdAt (จะเป็นเวลาปลอม)
        <span className="text-2xs text-muted-foreground">ไม่ได้บันทึกเวลา</span>
      ) : isLastTodo && tone === "overdue" && needed ? (
        <span className="text-2xs font-medium text-destructive">เลยกำหนด {formatDate(needed)}</span>
      ) : (
        <span className="text-2xs text-muted-foreground">รอดำเนินการ</span>
      ),
      badge: !isLastTodo || dead ? undefined
        : tone === "overdue" && p ? (
          <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-2xs font-semibold text-destructive">ช้า {p.daysOverdue} วัน</span>
        ) : needed ? (
          <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-2xs text-muted-foreground">ต้องการ {formatDate(needed)}</span>
        ) : undefined,
    };
  });

  return (
    <FlowTracker
      tone={tone}
      headline={headline}
      hint={hint}
      statusSlot={
        <>
          <span className="text-xs text-muted-foreground">สถานะตอนนี้</span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", col === "awaiting" ? STATUS_CLS.ordered : STATUS_CLS[req.status])}>
            {dead && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
            {statusLabel}
          </span>
        </>
      }
      metaSlot={
        <>
          <span className="text-xs text-muted-foreground">
            ต้องการของภายใน{" "}
            <span className={cn("font-semibold tabular-nums", tone === "overdue" ? "text-destructive" : "text-foreground")}>
              {needed ? formatDate(needed) : "ไม่ได้ระบุ"}
            </span>
          </span>
          {actions}
        </>
      }
      steps={steps}
      /* แถบล่างวัดของที่จ่ายจริง ไม่ใช่เวลา — นับเป็น "ชิ้น" เพราะจ่ายบางส่วนได้แล้ว
         (ขอ 2 บรรทัด บรรทัดละ 5 ชิ้น จ่ายไป 9 ชิ้น ถ้านับเป็นรายการจะขึ้น "1 จาก 2" ทั้งที่เหลือชิ้นเดียว) */
      bar={summary.qtyTotal > 0 ? {
        label: "ความคืบหน้าการจ่าย",
        pct: summary.pct,
        ariaLabel: `จ่ายแล้ว ${summary.qtyIssued} จาก ${summary.qtyTotal} ชิ้น`,
        text: [
          `จ่ายแล้ว ${summary.qtyIssued} จาก ${summary.qtyTotal} ชิ้น`,
          summary.qtyTotal > summary.qtyIssued ? `ค้าง ${summary.qtyTotal - summary.qtyIssued}` : null,
          summary.rejected > 0 ? `ไม่อนุมัติ ${summary.rejected} รายการ` : null,
          summary.cancelled > 0 ? `ตัดออก ${summary.cancelled} รายการ` : null,
        ].filter(Boolean).join(" · "),
      } : null}
    />
  );
}
