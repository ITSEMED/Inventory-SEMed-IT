import type { ReactNode } from "react";
import { FileText, CheckCircle2, Laptop, Undo2, XCircle } from "lucide-react";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { LOAN_STATUS_META } from "@/lib/loan-status";
import { buildLoanSteps, type LoanTimelineInput } from "@/lib/loan-timeline";
import { loanProgress, type LoanTone } from "@/lib/loan-progress";
import { FlowTracker, type FlowStep, type FlowTone } from "@/components/ui/flow-tracker";

/**
 * ตัวติดตามใบยืม (ดีไซน์ 2d = อยู่ในกำหนด · 2b = เกินกำหนด)
 *
 * โครงหน้าตาอยู่ที่ <FlowTracker> ที่ใช้ร่วมกับคำขอเบิกอุปกรณ์ — ไฟล์นี้แค่แปลง
 * ข้อมูลใบยืมเป็นขั้นตอน/ข้อความ ตรรกะตัวเลขอยู่ที่ loan-progress.ts (pure + มีเทสต์)
 */

const STEP_ICON: Record<string, ReactNode> = {
  requested: <FileText className="h-5 w-5" aria-hidden="true" />,
  approved: <CheckCircle2 className="h-5 w-5" aria-hidden="true" />,
  picked_up: <Laptop className="h-5 w-5" aria-hidden="true" />,
  returned: <Undo2 className="h-5 w-5" aria-hidden="true" />,
};

/** โทนเฉพาะของใบยืม → โทนกลางของ FlowTracker */
const TONE_MAP: Record<LoanTone, FlowTone> = {
  ok: "ok", "due-soon": "due-soon", overdue: "overdue",
  returned: "done", "returned-late": "done-late",
  pending: "pending", cancelled: "dead",
};

export type LoanTrackerStep = {
  /** เวลาจริงของขั้นนั้น — null = ไม่มีการบันทึกเวลาไว้ (ห้ามเดา) */
  at?: Date | string | null;
  by?: string | null;
};

export type LoanTrackerData = LoanTimelineInput & {
  startDate: Date | string;
  endDate: Date | string;
  returnedAtDate: Date | string | null;
  /** ประวัติการต่ออายุ เรียงเก่า→ใหม่ — ใบที่ถูกเลื่อนกำหนดต้องบอกให้รู้ ไม่ใช่แสดงแค่วันปัจจุบัน */
  extensions?: { previousEnd: Date | string; newEnd: Date | string; reason: string; extendedByEmail: string | null }[];
};

const asDate = (v: Date | string | null | undefined): Date | null => {
  if (!v) return null;
  const d = typeof v === "string" ? new Date(v) : v;
  return isNaN(d.getTime()) ? null : d;
};

export function LoanTracker({ loan, steps: meta, actions }: {
  loan: LoanTrackerData;
  /** ข้อมูลประกอบต่อขั้น ตามลำดับ requested → approved → picked_up → returned */
  steps: LoanTrackerStep[];
  /** ปุ่มจริงของหน้า — ส่งเข้ามาเพื่อไม่ให้คอมโพเนนต์นี้ผูกกับ action */
  actions?: ReactNode;
}) {
  const start = asDate(loan.startDate) ?? new Date();
  const end = asDate(loan.endDate) ?? start;
  const p = loanProgress({
    startDate: start, endDate: end, status: loan.status,
    returnedAt: asDate(loan.returnedAtDate), now: new Date(),
  });
  const tone = TONE_MAP[p.tone];
  const statusMeta = LOAN_STATUS_META[loan.status];
  const extensions = loan.extensions ?? [];

  const headline =
    p.tone === "overdue" ? `เกินกำหนดคืน ${p.daysOverdue} วัน`
    : p.tone === "due-soon" ? (p.daysLeft === 0 ? "ครบกำหนดคืนวันนี้" : `ใกล้ถึงกำหนด — เหลืออีก ${p.daysLeft} วัน`)
    : p.tone === "ok" ? `อยู่ในกำหนด — เหลืออีก ${p.daysLeft} วัน ก่อนถึงกำหนดคืน`
    : p.tone === "returned-late" ? `คืนแล้ว แต่ช้ากว่ากำหนด ${p.lateDays} วัน`
    : p.tone === "returned" ? "คืนเรียบร้อยตามกำหนด"
    : p.tone === "cancelled" ? "ใบยืมนี้ถูกยกเลิก — หยุดที่ขั้นที่ทำไปแล้ว"
    : "ยังไม่ได้ส่งมอบเครื่อง — ยังไม่เริ่มนับเวลายืม";

  // ⚠️ ระบบยังไม่มีบันทึกว่า "แจ้งเตือนผู้ยืมไปกี่ครั้ง" (ไม่มีตารางรองรับ) จึงไม่เขียนตัวเลขนั้น
  const hint =
    p.tone === "overdue" ? "อยู่ในสรุปแจ้งเตือนรายวันของทีม IT แล้ว"
    : p.tone === "ok" || p.tone === "due-soon" ? "ระบบจะแจ้งเตือนทีม IT เมื่อเลยกำหนดคืน"
    : null;

  const steps: FlowStep[] = buildLoanSteps(loan).map((s, i) => {
    const info = meta[i] ?? {};
    const at = asDate(info.at);
    const isLastTodo = s.key === "returned" && s.state !== "done";
    return {
      key: s.key,
      label: s.label,
      state: s.state,
      icon: STEP_ICON[s.key],
      sub: info.by ?? null,
      time: at ? (
        <span className="text-2xs tabular-nums text-muted-foreground">{formatDateTime(at)}</span>
      ) : s.state === "done" ? (
        <span className="text-2xs text-muted-foreground/70">ไม่ได้บันทึกเวลา</span>
      ) : isLastTodo && p.tone === "overdue" ? (
        <span className="text-2xs font-medium text-destructive">เลยกำหนด {formatDate(end)}</span>
      ) : (
        <span className="text-2xs text-muted-foreground/70">รอดำเนินการ</span>
      ),
      badge: !isLastTodo ? undefined
        : p.tone === "overdue" ? (
          <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-2xs font-semibold text-destructive">ช้า {p.daysOverdue} วัน</span>
        ) : p.tone !== "cancelled" ? (
          <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-2xs text-muted-foreground">คาด {formatDate(end)}</span>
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
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", statusMeta.cls)}>
            {loan.status === "cancelled" && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
            {statusMeta.label}
          </span>
        </>
      }
      metaSlot={
        <>
          <span className="text-xs text-muted-foreground">
            กำหนดคืน{" "}
            <span className={cn("font-semibold tabular-nums", p.tone === "overdue" ? "text-destructive" : "text-foreground")}>
              {formatDate(end)}
            </span>
            {/* ใบที่ถูกเลื่อนต้องเห็นวันเดิมด้วย ไม่งั้นดูไม่ออกว่ากำหนดนี้ถูกขยับมาแล้ว */}
            {extensions.length > 0 && (
              <span className="ml-1.5 text-muted-foreground/80">
                (ต่ออายุ {extensions.length} ครั้ง · เดิม <span className="tabular-nums">{formatDate(extensions[0].previousEnd)}</span>)
              </span>
            )}
          </span>
          {actions}
        </>
      }
      steps={steps}
      bar={p.showBar ? {
        label: "เวลาที่ใช้ไป",
        pct: p.pct,
        overflowPct: p.overflowPct,
        ariaLabel: `ใช้ไป ${p.elapsedDays} วัน จากกำหนด ${p.totalDays} วัน`,
        text: p.tone === "overdue"
          ? `${p.elapsedDays} วัน จากกำหนด ${p.totalDays} วัน · เกิน ${p.daysOverdue} วัน`
          : p.tone === "returned" || p.tone === "returned-late"
            ? `ใช้จริง ${p.elapsedDays} วัน จากกำหนด ${p.totalDays} วัน`
            : `${p.elapsedDays} จาก ${p.totalDays} วัน · เหลือ ${p.daysLeft} วัน`,
      } : null}
    >
      {extensions.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-border bg-foreground/[0.03] px-4 py-3">
          {extensions.map((e, i) => (
            <li key={i} className="text-2xs text-muted-foreground">
              <span className="tabular-nums text-foreground">{formatDate(e.previousEnd)} → {formatDate(e.newEnd)}</span>
              {` · ${e.reason}`}
              {e.extendedByEmail ? ` · โดย ${e.extendedByEmail}` : ""}
            </li>
          ))}
        </ul>
      )}
    </FlowTracker>
  );
}
