import type { ReactNode } from "react";
import {
  FileText, CheckCircle2, Laptop, Undo2, XCircle, AlertTriangle, CircleCheck, Clock, PauseCircle,
} from "lucide-react";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { LOAN_STATUS_META } from "@/lib/loan-status";
import { buildLoanSteps, type LoanTimelineInput, type LoanStepState } from "@/lib/loan-timeline";
import { loanProgress, type LoanTone } from "@/lib/loan-progress";

/**
 * ไทม์ไลน์ใบยืมแบบเต็ม (ดีไซน์ 2d = ปกติ · 2b = เกินกำหนด)
 *
 * render ฝั่ง server ได้ (ไม่มี hook) — สถานะ 4 ขั้นมาจาก buildLoanSteps ตัวเดิม
 * และตัวเลขเวลามาจาก loanProgress ทั้งคู่เป็น pure มีเทสต์คุม
 *
 * ทำไมไม่ใช้ <StepTracker> กลาง: ตัวนั้นเป็น stepper แนวนอนแบบทั่วไป ไม่มีเส้นเชื่อมที่บอก
 * "กำลังรอขั้นนี้", ไม่มีเวลา/ผู้ทำต่อขั้น และไม่มีแถบเวลาที่ใช้ไป — เป็นของเฉพาะใบยืม
 * (บันทึกไว้ใน DESIGN.md §3 แล้วว่าหน้าไหนใช้ตัวไหน)
 */

const STEP_ICON: Record<string, ReactNode> = {
  requested: <FileText className="h-5 w-5" aria-hidden="true" />,
  approved: <CheckCircle2 className="h-5 w-5" aria-hidden="true" />,
  picked_up: <Laptop className="h-5 w-5" aria-hidden="true" />,
  returned: <Undo2 className="h-5 w-5" aria-hidden="true" />,
};

/** โทนเดียวคุมทั้งแถบบน เส้นเชื่อม และแถบเวลา — เปลี่ยนที่เดียวเปลี่ยนทั้งใบ */
const TONE: Record<LoanTone, {
  banner: string; icon: typeof AlertTriangle; text: string; line: string; bar: string;
}> = {
  ok: {
    banner: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: CircleCheck, text: "text-emerald-700 dark:text-emerald-300",
    line: "text-primary", bar: "bg-gradient-to-r from-emerald-500 to-primary",
  },
  "due-soon": {
    banner: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: Clock, text: "text-amber-700 dark:text-amber-300",
    line: "text-amber-500", bar: "bg-gradient-to-r from-emerald-500 to-amber-500",
  },
  overdue: {
    banner: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: AlertTriangle, text: "text-destructive",
    line: "text-destructive", bar: "bg-gradient-to-r from-emerald-500 to-amber-500",
  },
  returned: {
    banner: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: CircleCheck, text: "text-emerald-700 dark:text-emerald-300",
    line: "text-emerald-500", bar: "bg-emerald-500",
  },
  "returned-late": {
    banner: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: AlertTriangle, text: "text-amber-700 dark:text-amber-300",
    line: "text-amber-500", bar: "bg-gradient-to-r from-emerald-500 to-amber-500",
  },
  pending: {
    banner: "border-border bg-muted/60 text-muted-foreground",
    icon: Clock, text: "text-muted-foreground",
    line: "text-primary", bar: "bg-primary",
  },
  cancelled: {
    banner: "border-border bg-muted/60 text-muted-foreground",
    icon: PauseCircle, text: "text-muted-foreground",
    line: "text-muted-foreground", bar: "bg-muted-foreground",
  },
};

export type LoanTrackerStep = {
  /** เวลาจริงของขั้นนั้น — null = ไม่มีการบันทึกเวลาไว้ (ห้ามเดา) */
  at?: Date | string | null;
  /** ใคร/ที่ไหน */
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

/** วงกลมของแต่ละขั้น — รูปทรงต่างกันด้วย (ทึบ/เส้นประ) ไม่พึ่งสีอย่างเดียว */
function StepCircle({ state, tone, children }: { state: LoanStepState; tone: LoanTone; children: ReactNode }) {
  const t = TONE[tone];
  if (state === "done") {
    return (
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
        {children}
      </span>
    );
  }
  if (state === "active") {
    return (
      <span className={cn("loan-step-pulse flex h-12 w-12 items-center justify-center rounded-full border bg-card", t.line, tone === "overdue" ? "border-destructive/60 bg-destructive/10" : "border-current/60 bg-primary/10")}>
        {children}
      </span>
    );
  }
  return (
    <span className="flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-border bg-foreground/[0.02] text-muted-foreground/50">
      {children}
    </span>
  );
}

export function LoanTracker({ loan, steps: meta, actions }: {
  loan: LoanTrackerData;
  /** ข้อมูลประกอบต่อขั้น (เวลา/ผู้ทำ) ตามลำดับ requested → approved → picked_up → returned */
  steps: LoanTrackerStep[];
  /** ปุ่มจริงของหน้า (รับคืน / คัดลอกลิงก์ติดตาม) — ส่งเข้ามาเพื่อไม่ให้คอมโพเนนต์นี้ผูกกับ action */
  actions?: ReactNode;
}) {
  const start = asDate(loan.startDate) ?? new Date();
  const end = asDate(loan.endDate) ?? start;
  const p = loanProgress({
    startDate: start, endDate: end, status: loan.status,
    returnedAt: asDate(loan.returnedAtDate), now: new Date(),
  });
  const t = TONE[p.tone];
  const BannerIcon = t.icon;
  const statusMeta = LOAN_STATUS_META[loan.status];
  const extensions = loan.extensions ?? [];
  const steps = buildLoanSteps(loan);
  const activeIndex = steps.findIndex((s) => s.state === "active");

  // ข้อความหลักบนแถบบน — เป็นคำเสมอ ไม่ให้ต้องตีความจากสี (DESIGN.md §6)
  const headline =
    p.tone === "overdue" ? `เกินกำหนดคืน ${p.daysOverdue} วัน`
    : p.tone === "due-soon" ? (p.daysLeft === 0 ? "ครบกำหนดคืนวันนี้" : `ใกล้ถึงกำหนด — เหลืออีก ${p.daysLeft} วัน`)
    : p.tone === "ok" ? `อยู่ในกำหนด — เหลืออีก ${p.daysLeft} วัน ก่อนถึงกำหนดคืน`
    : p.tone === "returned-late" ? `คืนแล้ว แต่ช้ากว่ากำหนด ${p.lateDays} วัน`
    : p.tone === "returned" ? "คืนเรียบร้อยตามกำหนด"
    : p.tone === "cancelled" ? "ใบยืมนี้ถูกยกเลิก — หยุดที่ขั้นที่ทำไปแล้ว"
    : "ยังไม่ได้ส่งมอบเครื่อง — ยังไม่เริ่มนับเวลายืม";

  // ⚠️ ระบบยังไม่มีบันทึกว่า "แจ้งเตือนผู้ยืมไปกี่ครั้ง" (ไม่มีตารางรองรับ) จึงไม่เขียนตัวเลขนั้น
  // สิ่งที่พูดได้จริงคือใบที่เกินกำหนดเข้าสรุปแจ้งเตือนรายวันของทีม IT (ดู registry หมวด overdueLoan)
  const hint =
    p.tone === "overdue" ? "อยู่ในสรุปแจ้งเตือนรายวันของทีม IT แล้ว"
    : p.tone === "ok" || p.tone === "due-soon" ? "ระบบจะแจ้งเตือนทีม IT เมื่อเลยกำหนดคืน"
    : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      {/* ── แถบสรุปด้านบน ── */}
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5 text-xs font-semibold sm:px-5", t.banner)}>
        <BannerIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{headline}</span>
        {hint && <span className="ml-auto font-normal opacity-80">{hint}</span>}
      </div>

      <div className="space-y-6 p-4 sm:p-5">
        {/* ── สถานะ + กำหนดคืน + ปุ่ม ── */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">สถานะตอนนี้</span>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", statusMeta.cls)}>
              {loan.status === "cancelled" && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
              {statusMeta.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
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
          </div>
        </div>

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

        {/* ── 4 ขั้น ── */}
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <ol className="relative grid min-w-[30rem] grid-cols-4">
            {/* เส้นเชื่อมระหว่างจุดกึ่งกลางของแต่ละขั้น — ขั้นที่กำลังรอเป็นเส้นประไหล */}
            {[0, 1, 2].map((i) => {
              const flowing = activeIndex === i + 1;
              const passed = steps[i + 1].state === "done";
              return (
                <span
                  key={i}
                  aria-hidden="true"
                  className={cn(
                    "absolute top-[1.4375rem] h-1 rounded-full",
                    flowing ? cn("loan-connector-active", t.line) : passed ? "bg-emerald-500/70" : "bg-border"
                  )}
                  style={{ left: `calc(${12.5 + i * 25}% + 1.9rem)`, width: `calc(25% - 3.8rem)` }}
                />
              );
            })}

            {steps.map((s, i) => {
              const info = meta[i] ?? {};
              const at = asDate(info.at);
              const isLastTodo = s.key === "returned" && s.state !== "done";
              return (
                <li key={s.key} className="relative flex flex-col items-center gap-2 px-1 text-center">
                  <StepCircle state={s.state} tone={p.tone}>{STEP_ICON[s.key]}</StepCircle>
                  <span className={cn("text-sm font-semibold", s.state === "todo" ? "text-muted-foreground/60" : "text-foreground")}>
                    {s.label}
                  </span>

                  {/* เวลา: ใช้ค่าจริงเท่านั้น ไม่มีก็บอกตรง ๆ ว่าไม่ได้บันทึก */}
                  {at ? (
                    <span className="text-2xs tabular-nums text-muted-foreground">{formatDateTime(at)}</span>
                  ) : s.state === "done" ? (
                    <span className="text-2xs text-muted-foreground/70">ไม่ได้บันทึกเวลา</span>
                  ) : isLastTodo && p.tone === "overdue" ? (
                    <span className="text-2xs font-medium text-destructive">เลยกำหนด {formatDate(end)}</span>
                  ) : (
                    <span className="text-2xs text-muted-foreground/70">รอดำเนินการ</span>
                  )}

                  {info.by && <span className="max-w-full truncate text-2xs text-muted-foreground/70">{info.by}</span>}

                  {/* ป้ายท้ายขั้นสุดท้ายที่ยังไม่เกิดขึ้น — บอกกำหนด หรือบอกว่าช้าไปเท่าไหร่ */}
                  {isLastTodo && p.tone === "overdue" && (
                    <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-2xs font-semibold text-destructive">
                      ช้า {p.daysOverdue} วัน
                    </span>
                  )}
                  {isLastTodo && p.tone !== "overdue" && p.tone !== "cancelled" && (
                    <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-2xs text-muted-foreground">
                      คาด {formatDate(end)}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* ── แถบเวลาที่ใช้ไป ── */}
        {p.showBar && (
          <div className={cn(
            "flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3",
            p.tone === "overdue" ? "border-destructive/25 bg-destructive/[0.06]" : "border-border bg-foreground/[0.03]"
          )}>
            <span className="whitespace-nowrap text-xs text-muted-foreground">เวลาที่ใช้ไป</span>
            <div
              className="flex h-2 min-w-[8rem] flex-1 overflow-hidden rounded-full bg-foreground/10"
              role="img"
              aria-label={`ใช้ไป ${p.elapsedDays} วัน จากกำหนด ${p.totalDays} วัน`}
            >
              <span className={cn("h-full", t.bar)} style={{ width: `${p.pct}%` }} />
              {p.overflowPct > 0 && (
                /* ส่วนเกินเป็นลายทแยง ไม่ใช่แค่สีแดง — คนตาบอดสีต้องแยกออกเหมือนกัน */
                <span
                  className="h-full"
                  style={{
                    width: `${p.overflowPct}%`,
                    backgroundImage:
                      "repeating-linear-gradient(45deg, hsl(var(--destructive)) 0 5px, hsl(var(--destructive)/0.45) 5px 10px)",
                  }}
                />
              )}
            </div>
            <span className={cn("whitespace-nowrap text-xs font-semibold tabular-nums", t.text)}>
              {p.tone === "overdue"
                ? `${p.elapsedDays} วัน จากกำหนด ${p.totalDays} วัน · เกิน ${p.daysOverdue} วัน`
                : p.tone === "returned" || p.tone === "returned-late"
                  ? `ใช้จริง ${p.elapsedDays} วัน จากกำหนด ${p.totalDays} วัน`
                  : `${p.elapsedDays} จาก ${p.totalDays} วัน · เหลือ ${p.daysLeft} วัน`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
