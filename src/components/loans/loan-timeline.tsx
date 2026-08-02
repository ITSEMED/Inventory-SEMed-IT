import type { ReactNode } from "react";
import { FileText, CheckCircle2, Laptop, Undo2, XCircle } from "lucide-react";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { cn } from "@/lib/utils";
import { LOAN_STATUS_META } from "@/lib/loan-status";
import { buildLoanSteps, type LoanTimelineInput } from "@/lib/loan-timeline";

export type LoanTimelineData = LoanTimelineInput;

/** ไอคอนประจำขั้น — แยกจากตรรกะสถานะที่อยู่ใน src/lib/loan-timeline.ts (pure + มีเทสต์) */
const STEP_ICON: Record<string, ReactNode> = {
  requested: <FileText className="h-4 w-4" aria-hidden="true" />,
  approved: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
  picked_up: <Laptop className="h-4 w-4" aria-hidden="true" />,
  returned: <Undo2 className="h-4 w-4" aria-hidden="true" />,
};

/**
 * ไทม์ไลน์สถานะใบยืม — render ฝั่ง server ได้ (ไม่มี hook)
 *
 * ของเดิมมีแค่สองสถานะ (ผ่าน/ไม่ผ่าน) ขั้นที่ทำไปแล้วกับขั้นที่กำลังรอจึงหน้าตาเหมือนกันเป๊ะ
 * ทำให้ "แยกไม่ออกว่าถึงสถานะไหน" — ตอนนี้ใช้ StepTracker ตัวกลางที่มีสามสถานะจริง
 * และมีแถบสรุปสถานะเป็นตัวหนังสือกำกับด้านบน เพื่อไม่ต้องตีความจากสี/ไอคอนอย่างเดียว
 */
export function LoanTimeline({ loan }: { loan: LoanTimelineData }) {
  const meta = LOAN_STATUS_META[loan.status];
  const isCancelled = loan.status === "cancelled";
  const steps: StepItem[] = buildLoanSteps(loan).map((s) => ({
    ...s,
    icon: s.state === "todo" ? undefined : STEP_ICON[s.key],
  }));

  return (
    <div className="space-y-4">
      {/* ตอบ "ตอนนี้ถึงไหน" ทันทีเป็นข้อความ ไม่ต้องตีความไอคอนหรือสี */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">สถานะตอนนี้</span>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", meta.cls)}>
          {isCancelled && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
          {meta.label}
        </span>
        {isCancelled && <span className="text-xs text-muted-foreground">— หยุดที่ขั้นที่ทำไปแล้ว ไม่ได้ดำเนินการต่อ</span>}
      </div>

      {/* จอแคบให้เลื่อนแนวนอน ดีกว่าบีบ 4 ขั้นจนป้ายทับกันอ่านไม่ออก */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="min-w-[22rem]">
          <StepTracker steps={steps} />
        </div>
      </div>
    </div>
  );
}
