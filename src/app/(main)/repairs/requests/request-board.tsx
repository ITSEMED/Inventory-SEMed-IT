"use client";

import { RequestCard } from "./request-card";
import { KanbanBoard, type KanbanColumn } from "@/components/kanban/kanban-board";
import { COLUMNS, columnOf, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, status: EditableStatus) => void;
  onAssign: (r: Row, email: string | null) => void;
  /** ลากการ์ดหย่อนลงคอลัมน์ (เดสก์ท็อป) → เปลี่ยนสถานะ */
  onDropCard: (id: number, colKey: ColumnKey) => void;
  /** คอลัมน์ที่โชว์บนมือถือ (จอเล็กแสดงทีละคอลัมน์) */
  mobileColumn: ColumnKey;
}

export function RequestBoard({ rows, staff, nameOf, busyIds, onOpen, onStatus, onAssign, onDropCard, mobileColumn }: Props) {
  const { status: statusLabels } = useTicketLabels();
  // "repairing" เป็น pseudo-status ไม่มีใน labels → ใช้ค่า default ของคอลัมน์
  const colLabel = (c: KanbanColumn<ColumnKey>) => statusLabels[c.key] ?? c.label;

  return (
    <KanbanBoard
      columns={COLUMNS}
      rows={rows}
      columnOf={columnOf}
      rowKey={(r) => r.id}
      mobileColumn={mobileColumn}
      onDropCard={onDropCard}
      collapseColumns={["closed"]}
      labelOf={colLabel}
      renderCard={(r) => (
        <RequestCard
          row={r}
          staff={staff}
          nameOf={nameOf}
          busy={busyIds.has(r.id)}
          onOpen={() => onOpen(r)}
          onStatus={(s) => onStatus(r, s)}
          onAssign={(email) => onAssign(r, email)}
        />
      )}
    />
  );
}
