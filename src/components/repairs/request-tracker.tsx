import type { ReactNode } from "react";
import { Inbox, Search, PackageSearch, Truck, CheckCircle2 } from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import { FlowTracker, type FlowStep, type FlowTone } from "@/components/ui/flow-tracker";
import { STATUS_META, WORKFLOW_STEPS, stepIndexOf } from "@/app/(main)/repairs/requests/shared";

/**
 * ตัวติดตามคำร้องแจ้งปัญหา — แทน Card "ขั้นตอนงาน" ที่เคยเขียน stepper เองในหน้ารายละเอียด
 * ขั้นตอน/ลำดับมาจาก WORKFLOW_STEPS + stepIndexOf ใน requests/shared.ts (มีเทสต์อยู่แล้ว)
 */

const STEP_ICON: Record<string, ReactNode> = {
  new: <Inbox className="h-5 w-5" aria-hidden="true" />,
  reviewing: <Search className="h-5 w-5" aria-hidden="true" />,
  waiting_parts: <PackageSearch className="h-5 w-5" aria-hidden="true" />,
  converted: <Truck className="h-5 w-5" aria-hidden="true" />,
  closed: <CheckCircle2 className="h-5 w-5" aria-hidden="true" />,
};

const HEADLINE: Record<string, string> = {
  new: "คำร้องใหม่ — ยังไม่มีใครรับเรื่อง",
  reviewing: "กำลังตรวจสอบ — อยู่ในมือทีม IT",
  waiting_parts: "รออะไหล่ — สั่งของแล้ว รอของถึงก่อนดำเนินการต่อ",
  converted: "ส่งซ่อมอยู่ — ระบบจะปิดคำร้องนี้ให้เองเมื่อรับเครื่องคืน",
  closed: "ปิดงานแล้ว",
  on_hold: "กำลังตรวจสอบ — อยู่ในมือทีม IT",
};

export function RequestTracker({ request, ticketNo, actions }: {
  request: { status: string; createdAt: string | Date; respondedAt?: string | Date | null; closedAt?: string | Date | null };
  /** เลขใบซ่อมที่แปลงไป — โชว์เป็นป้ายที่ขั้น "ส่งซ่อมอยู่" ให้ตามต่อได้ */
  ticketNo?: string | null;
  actions?: ReactNode;
}) {
  const current = stepIndexOf(request.status);
  const closed = request.status === "closed";
  const tone: FlowTone = closed ? "done" : request.status === "waiting_parts" ? "due-soon" : "pending";
  const meta = STATUS_META[request.status];

  // เวลาที่ระบบเก็บจริงมีแค่ 3 จุด — ขั้นที่ไม่มีเวลาห้ามเดา ให้บอกตรง ๆ ว่าไม่ได้บันทึก
  const timeOf = (key: string): Date | null => {
    const raw =
      key === "new" ? request.createdAt
      : key === "reviewing" ? request.respondedAt
      : key === "closed" ? request.closedAt
      : null;
    if (!raw) return null;
    const d = typeof raw === "string" ? new Date(raw) : raw;
    return isNaN(d.getTime()) ? null : d;
  };

  const steps: FlowStep[] = WORKFLOW_STEPS.map((s, i) => {
    const state = i < current ? "done" : i === current ? (closed ? "done" : "active") : "todo";
    const at = timeOf(s.key);
    return {
      key: s.key,
      label: s.label,
      state,
      icon: STEP_ICON[s.key],
      time: at ? (
        <span className="text-2xs tabular-nums text-muted-foreground">{formatDateTime(at)}</span>
      ) : state === "done" ? (
        <span className="text-2xs text-muted-foreground/70">ไม่ได้บันทึกเวลา</span>
      ) : state === "active" ? (
        <span className="text-2xs text-muted-foreground/70">กำลังดำเนินการ…</span>
      ) : (
        <span className="text-2xs text-muted-foreground/70">รอดำเนินการ</span>
      ),
      badge: s.key === "converted" && ticketNo ? (
        <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 font-mono text-2xs text-muted-foreground">{ticketNo}</span>
      ) : undefined,
    };
  });

  return (
    <FlowTracker
      tone={tone}
      headline={HEADLINE[request.status] ?? meta?.label ?? request.status}
      statusSlot={
        <>
          <span className="text-xs text-muted-foreground">สถานะตอนนี้</span>
          <span className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",
            closed ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "border-primary/30 bg-primary/10 text-primary",
          )}>
            {meta?.label ?? request.status}
          </span>
        </>
      }
      metaSlot={actions}
      steps={steps}
    />
  );
}
