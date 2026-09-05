"use client";

import { Clock, UserPlus, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";

interface Props {
  overdueOnly: boolean;
  onOverdueOnly: (v: boolean) => void;
  unassignedOnly: boolean;
  onUnassignedOnly: (v: boolean) => void;
  kpiSlaBreachOnly: boolean;
  onKpiSlaBreachOnly: (v: boolean) => void;
  columnFilter: string | null;
  onColumnFilter: (k: string | null) => void;
  colCounts: Record<string, number>;
  overdueCount: number;
  kpiSlaBreachCount: number;
}

const CHIP = "flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-9";

/**
 * ตัวกรองของโหมดบอร์ด — toggle อิสระ ผสมเงื่อนไขกันได้
 * (โหมดรายการใช้ tab แบบเลือกทีละอันแทน ดู request-list.tsx)
 *
 * ⚠️ **ที่นี่มีแต่มิติ "ขั้นของงาน" เท่านั้น** — ตัวกรอง "ใครและหมวดไหน" (งานของฉัน / ประเภทคำร้อง)
 * ย้ายไป <ScopeFilters> ที่อยู่เหนือขึ้นไปและใช้ร่วมกับโหมดรายการแล้ว ห้ามเอากลับมาปนแถวเดียวกันอีก
 * เดิมทั้งสองมิติเรียงติดกันเป็นชิปหน้าตาเดียวกันสูงสุด 11 ตัวก่อนถึงการ์ดใบแรก
 */
export function BoardFilters({
  overdueOnly, onOverdueOnly, unassignedOnly, onUnassignedOnly,
  kpiSlaBreachOnly, onKpiSlaBreachOnly,
  columnFilter, onColumnFilter, colCounts, overdueCount, kpiSlaBreachCount,
}: Props) {
  const { status: statusLabels } = useTicketLabels();
  const wf = useRequestWorkflow();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-2xs font-medium text-muted-foreground">ตัวกรองด่วน:</span>
      <button onClick={() => onOverdueOnly(!overdueOnly)} aria-pressed={overdueOnly}
        className={cn(CHIP, overdueOnly ? "border-destructive/40 bg-destructive/10 text-destructive" : "neb-pill")}>
        <Clock className="h-3.5 w-3.5" /> เกินกำหนด ({overdueCount})
      </button>
      <button onClick={() => onUnassignedOnly(!unassignedOnly)} aria-pressed={unassignedOnly}
        className={cn(CHIP, unassignedOnly ? "neb-pill-active" : "neb-pill")}>
        <UserPlus className="h-3.5 w-3.5" /> ยังไม่มอบหมาย
      </button>
      {/* ให้ผลตรงกับ KPI ของทีมนั้นเป๊ะ — IT = M2 (แก้ไขเสร็จ), โปรแกรมเมอร์ = P1 (ตอบรับ) ดู workflow.tsx */}
      <button onClick={() => onKpiSlaBreachOnly(!kpiSlaBreachOnly)} aria-pressed={kpiSlaBreachOnly}
        className={cn(CHIP, kpiSlaBreachOnly ? "border-destructive/40 bg-destructive/10 text-destructive" : "neb-pill")}>
        <Target className="h-3.5 w-3.5" /> {wf.kpiFilter.label} ({kpiSlaBreachCount})
      </button>

      {/* ชิปนับจำนวนต่อสถานะ — กดเพื่อกรองเฉพาะคอลัมน์นั้น กดซ้ำเพื่อยกเลิก
          ซ่อนต่ำกว่า lg เพราะ <KanbanColumnTabs> (lg:hidden) แสดงชิปคอลัมน์ชุดเดียวกันอยู่แล้วอีกชุด
          ติดกันพอดี — บนมือถือจึงเคยเห็นชิปคอลัมน์ 5 ตัวสองชุดซ้อนกัน และบนบอร์ดจอเล็กที่แสดงทีละ
          คอลัมน์อยู่แล้ว ตัวกรองคอลัมน์ที่นี่ก็ไม่มีความหมายเพิ่มขึ้นจากแท็บด้านล่างเลย */}
      <span aria-hidden="true" className="hidden h-5 w-px bg-border lg:block" />
      <span className="hidden text-2xs font-medium text-muted-foreground lg:inline">ขั้นของงาน:</span>
      {wf.columns.map((c) => (
        <button key={c.key} type="button" onClick={() => onColumnFilter(columnFilter === c.key ? null : c.key)} aria-pressed={columnFilter === c.key}
          className={cn(CHIP, "hidden lg:flex",
            columnFilter === c.key ? cn("border-transparent bg-primary/10 ring-2", ACCENT[c.accent].text, ACCENT[c.accent].ring) : "neb-pill")}>
          <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
          {statusLabels[c.key] ?? c.label} <span className="tabular-nums">({colCounts[c.key]})</span>
        </button>
      ))}
    </div>
  );
}
