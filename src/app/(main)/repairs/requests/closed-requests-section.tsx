"use client";

import { forwardRef, useId } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT, type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { recentClosed } from "./list-logic";
import { HEAD, ROW_GRID, RequestRow } from "./request-row";
import { RequestCard } from "./request-card";
import { Card } from "@/components/ui/card";

/** กางแล้วโชว์กี่ใบ (ตอนไม่ได้ค้นหา) — ค้นย้อนหลังเต็ม ๆ เป็นงานของหน้าประวัติ */
const RECENT_LIMIT = 10;

interface Props {
  rows: Row[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** กำลังค้นหาอยู่ → แสดงทุกใบที่ตรง ไม่ตัดที่ 10 */
  searching: boolean;
  historyHref: string | null;
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busyIds: ReadonlySet<number>;
  selected: ReadonlySet<number>;
  onToggle: (id: number) => void;
  onToggleAll: (ids: number[]) => void;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, s: string) => void;
  onAssign: (r: Row, email: string | null) => void;
  onDelete: (r: Row) => void;
}

/**
 * การ์ดท้ายหน้าของโหมดรายการ — คำร้องที่อยู่ในคอลัมน์ที่หุบไว้บนกระดาน (ปกติคือ "ปิดแล้ว")
 * เดิมงานที่ปิดแล้วย้อนหลัง retentionDays ปนอยู่ในตารางหลักแท็บ "ทั้งหมด" จนงานที่ต้องทำจมหาย
 * (ผู้ใช้ขอแยก 2569-09-23) — ตอนนี้ตารางหลักเหลือแค่งานค้าง ส่วนงานปิดอยู่ที่นี่ หุบไว้เป็นค่าเริ่มต้น
 *
 * คู่กับ NewRequestsSection (บนสุด) — ใช้ RequestRow/RequestCard/ROW_GRID/HEAD ตัวเดียวกับตารางหลัก
 * ซ่อนทั้งกล่องเมื่อไม่มีรายการ (การ์ดสถิติด้านบนยังโชว์ 0 ให้อยู่แล้ว)
 */
export const ClosedRequestsSection = forwardRef<HTMLDivElement, Props>(function ClosedRequestsSection({
  rows, open, onOpenChange, searching, historyHref, staff, nameOf, nowMs, busyIds, selected,
  onToggle, onToggleAll, onOpen, onStatus, onAssign, onDelete,
}, ref) {
  const wf = useRequestWorkflow();
  const { status: statusLabels } = useTicketLabels();
  const bodyId = useId();
  const colKey = wf.collapseColumns[0];
  const col = wf.columns.find((c) => c.key === colKey);
  if (!col || rows.length === 0) return null;

  const expanded = open || searching;
  const accent = ACCENT[col.accent];
  const label = statusLabels[col.key] ?? col.label;
  const shown = recentClosed(rows, searching ? null : RECENT_LIMIT);
  const ids = shown.map((r) => r.id);
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  const hidden = rows.length - shown.length;

  return (
    <div ref={ref} className="scroll-mt-28">
      <Card className="overflow-hidden p-0">
        <header className="relative border-b border-border-strong bg-card/80">
          <span className={cn("absolute inset-x-0 top-0 h-0.5", accent.bar)} aria-hidden="true" />
          <button type="button" onClick={() => onOpenChange(!open)} disabled={searching}
            aria-expanded={expanded} aria-controls={bodyId}
            className="flex min-h-11 w-full items-center gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 disabled:cursor-default disabled:hover:bg-transparent">
            <span className={cn("h-2 w-2 shrink-0 rounded-full", accent.dot)} aria-hidden="true" />
            <h2 className="min-w-0 truncate font-manrope text-sm font-semibold tracking-tight text-foreground">คำร้องที่{label}</h2>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-2xs font-bold tabular-nums ring-1", accent.ring, accent.text)}>
              {rows.length}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-2xs text-muted-foreground">
              {searching ? "ตรงกับคำค้นหา" : expanded ? "ซ่อน" : "แสดง"}
              {!searching && <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} aria-hidden="true" />}
            </span>
          </button>
        </header>

        {expanded && (
          <div id={bodyId}>
            <p className="border-b border-border px-3.5 py-2 text-2xs text-muted-foreground">
              {searching
                ? `ทุกใบที่${label}และตรงกับคำค้นหา เรียงตามเวลาปิดล่าสุด`
                : `${shown.length} ใบที่${label}ล่าสุด เรียงตามเวลาปิด${hidden > 0 ? ` (ยังมีอีก ${hidden} ใบ)` : ""}`}
            </p>

            {/* เดสก์ท็อป: ตารางเต็มความกว้างเหมือนตารางหลักเป๊ะ */}
            <div className="hidden min-[1280px]:block">
              <div className={cn(ROW_GRID, "border-b border-border px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
                <span className="flex items-center">
                  <input type="checkbox" checked={allSelected} onChange={() => onToggleAll(ids)}
                    aria-label={`เลือกคำร้องที่${label}ทั้งหมดที่แสดง`}
                    className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
                </span>
                {HEAD.map((h, i) => <span key={i} className="min-w-0 truncate">{h}</span>)}
              </div>
              <div className="max-h-[40vh] overflow-y-auto">
                {shown.map((r) => (
                  <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                    busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => onToggle(r.id)}
                    onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)}
                    onDelete={() => onDelete(r)} />
                ))}
              </div>
            </div>

            {/* จอแคบ: การ์ดเหมือนตารางหลัก */}
            <div className="max-h-[60vh] space-y-2 overflow-y-auto p-2 min-[1280px]:hidden">
              {shown.map((r) => (
                <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs} busy={busyIds.has(r.id)} wide
                  onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
              ))}
            </div>

            {historyHref && (
              <div className="border-t border-border px-3.5 py-2.5 text-right">
                <Link href={historyHref}
                  className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0">
                  ดูทั้งหมดที่หน้าประวัติ →
                </Link>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
});
