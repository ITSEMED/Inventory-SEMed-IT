import type { ReactNode } from "react";
import { ClipboardList, HardHat, PenLine, CheckCircle2 } from "lucide-react";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { FlowTracker, type FlowStep } from "@/components/ui/flow-tracker";
import {
  buildMaintenanceSteps, maintenanceHeadline, maintenanceTone,
  type MaintenanceTimelineInput, type MaintenanceStep,
} from "@/lib/maintenance-timeline";
import { formatDuration, totalOnSiteMinutes } from "@/lib/utils/visit-round";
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
  visit: MaintenanceTimelineInput;
  actions?: ReactNode;
}) {
  const tone = maintenanceTone(visit.status);
  const meta = VISIT_STATUS[visit.status];
  const rounds = [...visit.rounds].sort((a, b) => a.roundNo - b.roundNo);
  const signedCount = rounds.filter((r) => r.signedAt).length;
  const first = rounds[0];
  const onSite = formatDuration(totalOnSiteMinutes(rounds));

  const steps: FlowStep[] = buildMaintenanceSteps(visit).map((s) => ({
    key: s.key,
    label: s.label,
    state: s.state,
    icon: STEP_ICON[s.key],
    time: s.at ? (
      <span className="text-2xs tabular-nums text-muted-foreground">
        {/* ขั้น "ช่างเข้าทำงาน" เป็นวันนัด (DATE ล้วน) — โชว์เวลานัดต่อท้ายถ้ากรอกไว้ */}
        {s.key === "onsite"
          ? `${formatDate(s.at)}${first?.scheduledTime ? ` · นัด ${first.scheduledTime}` : ""}`
          : formatDateTime(s.at)}
      </span>
    ) : s.state === "done" ? (
      <span className="text-2xs text-muted-foreground/70">ไม่ได้บันทึกเวลา</span>
    ) : (
      <span className="text-2xs text-muted-foreground/70">รอดำเนินการ</span>
    ),
    // ช่างหลายคน/หลายรอบเป็นเรื่องปกติของงานหน้างาน — ต้องเห็นว่ามากี่รอบแล้ว
    badge: s.key === "signed" && signedCount > 1 ? (
      <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-2xs text-muted-foreground">
        เซ็นแล้ว {signedCount} รอบ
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
          {/* งานที่ช่างมาหลายรอบต้องเห็นตั้งแต่แถวบน ไม่ใช่ต้องเลื่อนลงไปนับการ์ดเอง */}
          {rounds.length > 1 && (
            <span className="rounded-full border border-border bg-foreground/[0.04] px-2.5 py-1 text-xs text-muted-foreground">
              ช่างเข้า {rounds.length} รอบ{onSite ? ` · รวม ${onSite}` : ""}
            </span>
          )}
        </>
      }
      metaSlot={
        <>
          {first && (
            <span className="text-xs text-muted-foreground">
              {rounds.length > 1 ? "รอบแรก" : "วันนัดช่าง"}{" "}
              <span className="font-semibold tabular-nums text-foreground">{formatDate(first.visitDate)}</span>
              {first.scheduledTime && <span className="tabular-nums text-foreground"> · {first.scheduledTime}</span>}
            </span>
          )}
          {actions}
        </>
      }
      steps={steps}
    />
  );
}
