"use client";

import { cn } from "@/lib/utils";
import { ACCENT, makeTriageSort, type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { HEAD, ROW_GRID, RequestRow } from "./request-row";
import { RequestCard } from "./request-card";
import { Card } from "@/components/ui/card";

interface Props {
  rows: Row[];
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
 * ตารางแยกบนสุดของโหมดรายการ — คำร้องที่ยังอยู่ในคอลัมน์ spotlight ของกระดานนี้ (ปกติคือ "ใหม่":
 * ยังไม่มีใครแตะเลย) เดิมสถานะนี้เป็นแค่แท็บหนึ่งในตารางเดียวกัน ต้องกดถึงจะเห็น — ผู้แจ้งเข้ามาใหม่จึง
 * ปนอยู่ในกองเดียวกับงานที่รับไปแล้วเงียบ ๆ (ผู้ใช้แจ้ง 2569-09-08)
 *
 * ซ่อนทั้งกล่อง (return null) เมื่อไม่มีรายการ — เป็นกล่องเรียกให้ลงมือ ไม่ใช่ของประดับหน้าจอ
 * เนื้อในใช้คอมโพเนนต์เดียวกับตารางล่างทั้งหมด (RequestRow/RequestCard/ROW_GRID/HEAD) ไม่มีแถวแบบ
 * พิเศษของตัวเอง กันหน้าตาเพี้ยนไปคนละทางกับตารางหลัก — request-list.tsx เป็นคนตัดคอลัมน์นี้ออกจาก
 * ตารางล่าง/แท็บ/การ์ดสถิติแล้ว ที่นี่แค่โชว์กองที่ถูกตัดออกมา
 */
export function NewRequestsSection({
  rows, staff, nameOf, nowMs, busyIds, selected, onToggle, onToggleAll, onOpen, onStatus, onAssign, onDelete,
}: Props) {
  const wf = useRequestWorkflow();
  const { status: statusLabels } = useTicketLabels();
  const col = wf.columns.find((c) => c.key === wf.spotlightColumn);
  if (!col || rows.length === 0) return null;

  const accent = ACCENT[col.accent];
  const label = statusLabels[col.key] ?? col.label;
  const sorted = [...rows].sort(makeTriageSort(wf.isOpenish));
  const ids = sorted.map((r) => r.id);
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));

  return (
    <Card className="overflow-hidden p-0">
      <header className="relative border-b border-border-strong bg-card/80 px-3.5 py-2.5">
        <span className={cn("absolute inset-x-0 top-0 h-0.5", accent.bar)} aria-hidden="true" />
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", accent.dot)} aria-hidden="true" />
          <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">คำร้อง{label}</h2>
          <span className={cn("rounded-full px-2 py-0.5 text-2xs font-bold tabular-nums ring-1", accent.ring, accent.text)}>
            {rows.length}
          </span>
        </div>
        <p className="mt-0.5 text-2xs text-muted-foreground">
          {col.hint ? `${col.hint} — ` : ""}เปลี่ยนสถานะหรือมอบหมายจากตารางนี้แล้ว รายการจะย้ายลงตารางด้านล่างทันที
        </p>
      </header>

      {/* เดสก์ท็อป: ตารางเต็มความกว้างเหมือนตารางล่างเป๊ะ */}
      <div className="hidden min-[1280px]:block">
        <div className={cn(ROW_GRID, "border-b border-border px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
          <span className="flex items-center">
            <input type="checkbox" checked={allSelected} onChange={() => onToggleAll(ids)}
              aria-label={`เลือกคำร้อง${label}ทั้งหมด`}
              className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
          </span>
          {HEAD.map((h, i) => <span key={i} className="min-w-0 truncate">{h}</span>)}
        </div>
        <div className="max-h-[40vh] overflow-y-auto">
          {sorted.map((r) => (
            <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
              busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => onToggle(r.id)}
              onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)}
              onDelete={() => onDelete(r)} />
          ))}
        </div>
      </div>

      {/* จอแคบ: การ์ดเหมือนตารางล่าง — ไม่แบ่งหน้า ปกติมีไม่กี่ใบ */}
      <div className="max-h-[60vh] space-y-2 overflow-y-auto p-2 min-[1280px]:hidden">
        {sorted.map((r) => (
          <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs} busy={busyIds.has(r.id)} wide
            onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
        ))}
      </div>
    </Card>
  );
}
