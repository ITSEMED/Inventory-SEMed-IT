import type { ReactNode } from "react";
import { ClipboardList, Truck, Wrench, PackageCheck, Ban } from "lucide-react";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { FlowTracker, type FlowStep } from "@/components/ui/flow-tracker";
import {
  buildRepairSteps, repairHeadline, repairTone,
  type RepairTimelineInput, type RepairStep,
} from "@/lib/repair-timeline-steps";
import { REPAIR_STATUS_META } from "@/lib/repair-status";

/**
 * ตัวติดตามใบงานซ่อม/เคลม — แทนไทม์ไลน์แนวตั้งเดิมที่เขียนเองใน repair-timeline.tsx
 * เพื่อให้ทุกหน้าที่มีสถานะใช้ stepper หน้าตาเดียวกัน (ดู FlowTracker)
 * ตรรกะขั้นตอนอยู่ที่ lib/repair-timeline-steps.ts (pure + มีเทสต์)
 */

const STEP_ICON: Record<RepairStep["key"], ReactNode> = {
  open: <ClipboardList className="h-5 w-5" aria-hidden="true" />,
  sent: <Truck className="h-5 w-5" aria-hidden="true" />,
  progress: <Wrench className="h-5 w-5" aria-hidden="true" />,
  done: <PackageCheck className="h-5 w-5" aria-hidden="true" />,
  cancel: <Ban className="h-5 w-5" aria-hidden="true" />,
};

export function RepairTracker({ ticket, actions, showStatus = true }: { ticket: RepairTimelineInput; actions?: ReactNode; /** false = ไม่ซ้ำป้ายสถานะ (หน้าที่มีป้ายสถานะที่หัวใบอยู่แล้ว) */ showStatus?: boolean }) {
  const tone = repairTone(ticket.status);
  const meta = REPAIR_STATUS_META[ticket.status as keyof typeof REPAIR_STATUS_META];
  const expected = ticket.expectedReturn ? new Date(ticket.expectedReturn) : null;
  const pendingReturn = ticket.status !== "returned" && ticket.status !== "cancelled";

  const steps: FlowStep[] = buildRepairSteps(ticket).map((s) => ({
    key: s.key,
    label: s.label,
    state: s.state,
    icon: STEP_ICON[s.key],
    sub: s.sub,
    time: s.at ? (
      <span className="text-2xs tabular-nums text-muted-foreground">{s.dateOnly ? formatDate(s.at) : formatDateTime(s.at)}</span>
    ) : s.state === "active" ? (
      <span className="text-2xs text-muted-foreground">กำลังดำเนินการ…</span>
    ) : s.state === "done" ? (
      <span className="text-2xs text-muted-foreground">ไม่ได้บันทึกเวลา</span>
    ) : (
      <span className="text-2xs text-muted-foreground">รอดำเนินการ</span>
    ),
    // วันคาดว่าจะได้คืนคือสิ่งที่คนถามบ่อยที่สุด — ติดไว้ที่ขั้นสุดท้ายให้เห็นตั้งแต่แรก
    badge: s.key === "done" && pendingReturn && expected && !isNaN(expected.getTime()) ? (
      <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-2xs text-muted-foreground">
        คาด {formatDate(expected)}
      </span>
    ) : undefined,
  }));

  return (
    <FlowTracker
      tone={tone}
      headline={repairHeadline(ticket)}
      statusSlot={
        showStatus ? (
        <>
          <span className="text-xs text-muted-foreground">สถานะตอนนี้</span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", meta?.cls)}>
            <span className={cn("h-1.5 w-1.5 rounded-full", meta?.dot ?? "bg-muted")} aria-hidden="true" />
            {meta?.label ?? ticket.status}
          </span>
        </>
        ) : undefined
      }
      metaSlot={actions}
      steps={steps}
    />
  );
}
