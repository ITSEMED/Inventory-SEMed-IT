import { FileText, CheckCircle2, Laptop, Undo2, XCircle, type LucideIcon } from "lucide-react";
import { formatDateTime } from "@/lib/utils";

export type LoanTimelineData = {
  status: "requested" | "approved" | "picked_up" | "returned" | "cancelled";
  createdAt: string;
  approvedAt: string | null;
  handoverAt: string | null;
  returnedAt: string | null;
};

type Step = { key: string; label: string; date: string | null; reached: boolean; Icon: LucideIcon };

/** ไทม์ไลน์สถานะใบยืม — render ฝั่ง server ได้ (ไม่มี hook) เหมือน RepairTimeline */
export function LoanTimeline({ loan }: { loan: LoanTimelineData }) {
  if (loan.status === "cancelled") {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-muted-foreground/20 bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <XCircle className="h-4 w-4" aria-hidden="true" /> ใบนี้ถูกยกเลิกแล้ว
      </div>
    );
  }

  const STATUS_ORDER = ["requested", "approved", "picked_up", "returned"] as const;
  const currentIndex = STATUS_ORDER.indexOf(loan.status as (typeof STATUS_ORDER)[number]);
  const reachedAt = (stepIndex: number) => currentIndex >= stepIndex;

  const steps: Step[] = [
    { key: "requested", label: "ขอยืม", date: loan.createdAt, reached: reachedAt(0), Icon: FileText },
    { key: "approved", label: "อนุมัติ", date: loan.approvedAt, reached: reachedAt(1), Icon: CheckCircle2 },
    { key: "picked_up", label: "ส่งมอบ", date: loan.handoverAt, reached: reachedAt(2), Icon: Laptop },
    { key: "returned", label: "รับคืน", date: loan.returnedAt, reached: reachedAt(3), Icon: Undo2 },
  ];

  return (
    <ol className="flex flex-col gap-0 sm:flex-row sm:items-start">
      {steps.map((s, i) => {
        const done = s.reached;
        return (
          <li key={s.key} className="flex flex-1 items-start gap-2 sm:flex-col sm:items-center sm:text-center">
            <div className="flex flex-col items-center sm:w-full">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${done ? "border-primary bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground"}`}>
                <s.Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              {i < steps.length - 1 && <span className={`hidden h-0.5 w-full sm:block ${done ? "bg-primary/40" : "bg-border"}`} />}
            </div>
            <div className="pt-1 sm:pt-0">
              <p className={`text-xs font-semibold ${done ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</p>
              <p className="text-2xs text-muted-foreground">{s.date ? formatDateTime(s.date) : done ? "—" : "ยังไม่ถึง"}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
