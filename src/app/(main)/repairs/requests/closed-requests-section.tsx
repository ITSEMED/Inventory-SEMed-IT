"use client";

import { forwardRef, useId, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { recentClosed } from "./list-logic";
import { RequestRow, RequestTableHead } from "./request-row";
import { stageVar } from "./quick-actions";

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
 * แถบพับท้ายหน้าของโหมดรายการ — คำร้องที่อยู่ในคอลัมน์ที่หุบไว้บนกระดาน (ปกติคือ "ปิดแล้ว")
 * ตารางหลักเหลือแค่งานค้าง งานปิดอยู่ที่นี่ หุบไว้เป็นค่าเริ่มต้น (ผู้ใช้ขอแยก 2569-09-23)
 * ซ่อนทั้งกล่องเมื่อไม่มีรายการ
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
  const label = statusLabels[col.key] ?? col.label;
  const shown = recentClosed(rows, searching ? null : RECENT_LIMIT);
  const ids = shown.map((r) => r.id);
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  const hidden = rows.length - shown.length;

  return (
    <section ref={ref} className="nxr-fold" style={{ "--c": stageVar(col.accent) } as CSSProperties}>
      <button type="button" className="nxr-foldh" onClick={() => onOpenChange(!open)} disabled={searching}
        aria-expanded={expanded} aria-controls={bodyId}>
        <span className="nxr-dot" aria-hidden="true" />
        <h2>คำร้องที่{label}</h2>
        <b>{rows.length}</b>
        <span className="t">{searching ? "ตรงกับคำค้นหา" : expanded ? "ซ่อน" : "แสดง"}</span>
      </button>

      {expanded && (
        <div id={bodyId}>
          <table className="nxr-tbl">
            <RequestTableHead allSelected={allSelected} onToggleAll={() => onToggleAll(ids)} selectLabel={`เลือกคำร้องที่${label}ทั้งหมดที่แสดง`} />
            <tbody>
              {shown.map((r) => (
                <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                  busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => onToggle(r.id)}
                  onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)}
                  onDelete={() => onDelete(r)} />
              ))}
            </tbody>
          </table>
          <div className="nxr-tfoot">
            <span>
              {searching
                ? `ทุกใบที่${label}และตรงกับคำค้นหา`
                : `${shown.length} ใบล่าสุด${hidden > 0 ? ` · ยังมีอีก ${hidden} ใบ` : ""}`}
            </span>
            {historyHref && <Link href={historyHref}>ดูทั้งหมดที่หน้าประวัติ</Link>}
          </div>
        </div>
      )}
    </section>
  );
});
