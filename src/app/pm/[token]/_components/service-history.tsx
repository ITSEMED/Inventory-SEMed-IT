import type { MaintenanceKind, MaintenanceStatus, RepairStatus, RepairType } from "@prisma/client";
import { formatDate } from "@/lib/utils";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";

export type PublicRepair = {
  ticketNo: string;
  type: RepairType;
  status: RepairStatus;
  symptom: string | null;
  sentDate: Date | null;
  returnedDate: Date | null;
  createdAt: Date;
};

export type PublicVisit = {
  visitNo: string;
  kind: MaintenanceKind;
  status: MaintenanceStatus;
  visitDate: Date;
  completedDate: Date | null;
  workSummary: string | null;
};

const VISIT_KIND: Record<MaintenanceKind, string> = { corrective: "ช่างเข้าซ่อม", preventive: "ช่างเข้าบำรุงรักษา" };
const VISIT_STATUS: Record<MaintenanceStatus, string> = { open: "กำลังดำเนินการ", completed: "จบงานแล้ว", cancelled: "ยกเลิก" };

const OPEN_TONE = "bg-amber-500/10 text-amber-500";
const DONE_TONE = "bg-emerald-500/10 text-emerald-500";
const DEAD_TONE = "bg-foreground/10 text-muted-foreground";

type Entry = { key: string; date: Date; heading: string; statusLabel: string; tone: string; detail: string | null };

function toEntries(repairs: PublicRepair[], visits: PublicVisit[]): Entry[] {
  const fromRepairs = repairs.map<Entry>((r) => ({
    key: `r-${r.ticketNo}`,
    date: r.returnedDate ?? r.sentDate ?? r.createdAt,
    heading: REPAIR_TYPE_LABEL[r.type],
    statusLabel: REPAIR_STATUS_LABEL[r.status],
    tone: r.status === "returned" ? DONE_TONE : r.status === "cancelled" ? DEAD_TONE : OPEN_TONE,
    detail: r.symptom,
  }));
  const fromVisits = visits.map<Entry>((v) => ({
    key: `v-${v.visitNo}`,
    date: v.completedDate ?? v.visitDate,
    heading: VISIT_KIND[v.kind],
    statusLabel: VISIT_STATUS[v.status],
    tone: v.status === "completed" ? DONE_TONE : v.status === "cancelled" ? DEAD_TONE : OPEN_TONE,
    detail: v.workSummary,
  }));
  return [...fromRepairs, ...fromVisits].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 10);
}

export function ServiceHistory({ repairs, visits }: { repairs: PublicRepair[]; visits: PublicVisit[] }) {
  const entries = toEntries(repairs, visits);
  if (entries.length === 0) return null;

  return (
    <ul className="space-y-2">
      {entries.map((e) => (
        <li key={e.key} className="rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">{e.heading}</span>
            <span className={`rounded-full px-2 py-0.5 text-2xs font-medium ${e.tone}`}>{e.statusLabel}</span>
          </div>
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">{formatDate(e.date)}</p>
          {e.detail && <p className="mt-1 break-words text-xs text-foreground/80">{e.detail}</p>}
        </li>
      ))}
    </ul>
  );
}
