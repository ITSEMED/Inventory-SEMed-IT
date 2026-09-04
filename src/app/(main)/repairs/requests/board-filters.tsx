"use client";

import { Clock, UserPlus, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT, COLUMNS, type ColumnKey } from "./shared";
import { useTicketLabels } from "./ticket-labels";

interface Props {
  overdueOnly: boolean;
  onOverdueOnly: (v: boolean) => void;
  unassignedOnly: boolean;
  onUnassignedOnly: (v: boolean) => void;
  kpiSlaBreachOnly: boolean;
  onKpiSlaBreachOnly: (v: boolean) => void;
  columnFilter: ColumnKey | null;
  onColumnFilter: (k: ColumnKey | null) => void;
  colCounts: Record<ColumnKey, number>;
  overdueCount: number;
  kpiSlaBreachCount: number;
  /** ตัวกรองประเภทคำร้อง — โผล่เฉพาะตอนบอร์ดมีมากกว่า 1 ประเภทปนกัน (เฟส 2: HIS/CRM) */
  streamOptions?: { code: string; name: string; count: number }[];
  streamFilter?: string | null;
  onStreamFilter?: (code: string | null) => void;
}

/**
 * ตัวกรองของโหมดบอร์ด — toggle อิสระ ผสมเงื่อนไขกันได้
 * (โหมดรายการใช้ tab แบบเลือกทีละอันแทน ดู request-list.tsx)
 */
export function BoardFilters({
  overdueOnly, onOverdueOnly, unassignedOnly, onUnassignedOnly,
  kpiSlaBreachOnly, onKpiSlaBreachOnly,
  columnFilter, onColumnFilter, colCounts, overdueCount, kpiSlaBreachCount,
  streamOptions, streamFilter, onStreamFilter,
}: Props) {
  const { status: statusLabels } = useTicketLabels();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* ตัวกรองประเภทคำร้อง — โผล่เฉพาะตอนมีมากกว่า 1 ประเภทปนกันในบอร์ด (เฟส 2: HIS/CRM) */}
      {streamOptions && streamOptions.length > 1 && onStreamFilter && (
        <>
          {streamOptions.map((s) => (
            <button key={s.code} type="button" onClick={() => onStreamFilter(streamFilter === s.code ? null : s.code)} aria-pressed={streamFilter === s.code}
              className={cn("flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0", streamFilter === s.code ? "neb-pill-active" : "neb-pill")}>
              {s.name} <span className="tabular-nums">({s.count})</span>
            </button>
          ))}
        </>
      )}
      <button onClick={() => onOverdueOnly(!overdueOnly)} aria-pressed={overdueOnly}
        className={cn("flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0", overdueOnly ? "border-destructive/40 bg-destructive/10 text-destructive" : "neb-pill")}>
        <Clock className="h-3.5 w-3.5" /> เกินกำหนด ({overdueCount})
      </button>
      <button onClick={() => onUnassignedOnly(!unassignedOnly)} aria-pressed={unassignedOnly}
        className={cn("flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0", unassignedOnly ? "neb-pill-active" : "neb-pill")}>
        <UserPlus className="h-3.5 w-3.5" /> ยังไม่มอบหมาย
      </button>
      {/* ให้ผลตรงกับ KPI M2 เดือนนี้เป๊ะ (ปิดเกิน SLA + ยังไม่ปิดแต่เลย SLA แล้ว) — ใช้ตรวจสอบตัวเลขที่รายงาน */}
      <button onClick={() => onKpiSlaBreachOnly(!kpiSlaBreachOnly)} aria-pressed={kpiSlaBreachOnly}
        className={cn("flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0", kpiSlaBreachOnly ? "border-destructive/40 bg-destructive/10 text-destructive" : "neb-pill")}>
        <Target className="h-3.5 w-3.5" /> เกิน SLA เดือนนี้ (KPI) ({kpiSlaBreachCount})
      </button>

      {/* ชิปนับจำนวนต่อสถานะ — กดเพื่อกรองเฉพาะคอลัมน์นั้น กดซ้ำเพื่อยกเลิก */}
      {COLUMNS.map((c) => (
        <button key={c.key} type="button" onClick={() => onColumnFilter(columnFilter === c.key ? null : c.key)} aria-pressed={columnFilter === c.key}
          className={cn("flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0",
            columnFilter === c.key ? cn("border-transparent bg-primary/10 ring-2", ACCENT[c.accent].text, ACCENT[c.accent].ring) : "neb-pill")}>
          <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
          {statusLabels[c.key] ?? c.label} <span className="tabular-nums">({colCounts[c.key]})</span>
        </button>
      ))}
    </div>
  );
}
