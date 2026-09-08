"use client";

import { RequestCard } from "./request-card";
import { KanbanBoard, type KanbanColumn } from "@/components/kanban/kanban-board";
import { type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  /** นาฬิกาเดินสำหรับหลอด SLA บนการ์ด (ดูคอมเมนต์ใน request-card.tsx/sla-bar.tsx) */
  nowMs: number;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, status: string) => void;
  onAssign: (r: Row, email: string | null) => void;
  /** ลากการ์ดหย่อนลงคอลัมน์ (เดสก์ท็อป) → เปลี่ยนสถานะ */
  onDropCard: (id: number, colKey: string) => void;
  /** คอลัมน์ที่โชว์บนมือถือ (จอเล็กแสดงทีละคอลัมน์) */
  mobileColumn: string;
}

export function RequestBoard({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onDropCard, mobileColumn }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const wf = useRequestWorkflow();
  // คอลัมน์บางตัวไม่มีป้ายที่แอดมินตั้งได้ → ใช้ค่า default ของคอลัมน์
  const colLabel = (c: KanbanColumn<string>) => statusLabels[c.key] ?? c.label;

  return (
    <KanbanBoard
      columns={wf.columns}
      rows={rows}
      columnOf={wf.columnOf}
      rowKey={(r) => r.id}
      mobileColumn={mobileColumn}
      onDropCard={onDropCard}
      collapseColumns={wf.collapseColumns}
      labelOf={colLabel}
      renderCard={(r) => (
        <RequestCard
          row={r}
          staff={staff}
          nameOf={nameOf}
          nowMs={nowMs}
          busy={busyIds.has(r.id)}
          onOpen={() => onOpen(r)}
          onStatus={(s) => onStatus(r, s)}
          onAssign={(email) => onAssign(r, email)}
        />
      )}
    />
  );
}
