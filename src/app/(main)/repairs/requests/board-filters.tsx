"use client";

import { Clock, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT, COLUMNS, type ColumnKey } from "./shared";
import { useTicketLabels } from "./ticket-labels";

interface Props {
  overdueOnly: boolean;
  onOverdueOnly: (v: boolean) => void;
  unassignedOnly: boolean;
  onUnassignedOnly: (v: boolean) => void;
  columnFilter: ColumnKey | null;
  onColumnFilter: (k: ColumnKey | null) => void;
  colCounts: Record<ColumnKey, number>;
  overdueCount: number;
}

/**
 * ตัวกรองของโหมดบอร์ด — toggle อิสระ ผสมเงื่อนไขกันได้
 * (โหมดรายการใช้ tab แบบเลือกทีละอันแทน ดู request-list.tsx)
 */
export function BoardFilters({ overdueOnly, onOverdueOnly, unassignedOnly, onUnassignedOnly, columnFilter, onColumnFilter, colCounts, overdueCount }: Props) {
  const { status: statusLabels } = useTicketLabels();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={() => onOverdueOnly(!overdueOnly)} aria-pressed={overdueOnly}
        className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", overdueOnly ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400" : "border-border text-muted-foreground hover:text-foreground")}>
        <Clock className="h-3.5 w-3.5" /> เกินกำหนด ({overdueCount})
      </button>
      <button onClick={() => onUnassignedOnly(!unassignedOnly)} aria-pressed={unassignedOnly}
        className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", unassignedOnly ? "neb-pill-active" : "neb-pill")}>
        <UserPlus className="h-3.5 w-3.5" /> ยังไม่มอบหมาย
      </button>

      {/* ชิปนับจำนวนต่อสถานะ — กดเพื่อกรองเฉพาะคอลัมน์นั้น กดซ้ำเพื่อยกเลิก */}
      {COLUMNS.map((c) => (
        <button key={c.key} type="button" onClick={() => onColumnFilter(columnFilter === c.key ? null : c.key)} aria-pressed={columnFilter === c.key}
          className={cn("flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            columnFilter === c.key ? cn("border-transparent bg-primary/10 ring-2", ACCENT[c.accent].text, ACCENT[c.accent].ring) : "border-border text-muted-foreground hover:text-foreground")}>
          <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
          {statusLabels[c.key] ?? c.label} <span className="tabular-nums opacity-70">({colCounts[c.key]})</span>
        </button>
      ))}
    </div>
  );
}
