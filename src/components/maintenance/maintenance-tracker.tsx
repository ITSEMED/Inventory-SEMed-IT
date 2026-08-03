import type { ReactNode } from "react";
import { ClipboardList, HardHat, PenLine, CheckCircle2 } from "lucide-react";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { FlowTracker, type FlowStep } from "@/components/ui/flow-tracker";
import {
  buildMaintenanceSteps, maintenanceHeadline, maintenanceTone,
  type MaintenanceTimelineInput, type MaintenanceStep,
} from "@/lib/maintenance-timeline";
import { VISIT_STATUS } from "@/lib/maintenance-status";

/**
 * ตัวติดตามใบงานช่างเข้าซ่อมบำรุง — โครงเดียวกับใบยืม/คำขอเบิก/ใบซ่อม (ดู FlowTracker)
 * ไฟล์นี้แค่แปลงข้อมูลใบงานเป็นขั้นตอน ตรรกะอยู่ที่ lib/maintenance-timeline.ts (pure + มีเทสต์)
 */

const STEP_ICON: Record<MaintenanceStep["key"], ReactNode> = {
  created: <ClipboardList className="h-5 w-5" aria-hidden="true" />,
  onsite: <HardHat className="h-5 w-5" aria-hidden="true" />,
  signed: <PenLine className="h-5 w-5" aria-hidden="true" />,
  done: <CheckCircle2 className="h-5 w-5" aria-hidden="true" />,
};

export function MaintenanceTracker({ visit, actions }: {
  visit: MaintenanceTimelineInput & { signerCount?: number };
  actions?: ReactNode;
}) {
  const tone = maintenanceTone(visit.status);
  const meta = VISIT_STATUS[visit.status];
  const signerCount = visit.signerCount ?? 0;

  const steps: FlowStep[] = buildMaintenanceSteps(visit).map((s) => ({
    key: s.key,
    label: s.label,
    state: s.state,
    icon: STEP_ICON[s.key],
    time: s.at ? (
      <span className="text-2xs tabular-nums text-muted-foreground">
        {s.key === "onsite" ? formatDate(s.at) : formatDateTime(s.at)}
      </span>
    ) : s.state === "done" ? (
      <span className="text-2xs text-muted-foreground/70">ไม่ได้บันทึกเวลา</span>
    ) : (
      <span className="text-2xs text-muted-foreground/70">รอดำเนินการ</span>
    ),
    // ช่างหลายคน/หลายรอบเป็นเรื่องปกติของงานหน้างาน — ต้องเห็นว่ามากี่รอบแล้ว
    badge: s.key === "signed" && signerCount > 1 ? (
      <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-2xs text-muted-foreground">
        เซ็นแล้ว {signerCount} คน
      </span>
    ) : undefined,
  }));

  return (
    <FlowTracker
      tone={tone}
      headline={maintenanceHeadline(visit)}
      statusSlot={
        <>
          <span className="text-xs text-muted-foreground">สถานะตอนนี้</span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", meta?.cls)}>
            <span className={cn("h-1.5 w-1.5 rounded-full", meta?.dot ?? "bg-muted")} aria-hidden="true" />
            {meta?.label ?? visit.status}
          </span>
        </>
      }
      metaSlot={
        <>
          <span className="text-xs text-muted-foreground">
            วันนัดช่าง <span className="font-semibold tabular-nums text-foreground">{formatDate(visit.visitDate)}</span>
          </span>
          {actions}
        </>
      }
      steps={steps}
    />
  );
}
