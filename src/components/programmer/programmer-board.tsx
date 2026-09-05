"use client";

import { ProgrammerCard } from "./programmer-card";
import { KanbanBoard } from "@/components/kanban/kanban-board";
import { PROGRAMMER_COLUMNS, programmerColumnOf, type ProgrammerStatus } from "@/lib/programmer-workflow";
import type { Row, Staff } from "@/app/(main)/repairs/requests/shared";

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, status: ProgrammerStatus) => void;
  onAssign: (r: Row, email: string | null) => void;
  onDropCard: (id: number, colKey: ProgrammerStatus) => void;
  mobileColumn: ProgrammerStatus;
}

/** บอร์ดคัมบังของ /his, /crm — มิเรอร์ RequestBoard (repairs/requests/request-board.tsx) แต่ใช้
 *  PROGRAMMER_COLUMNS/programmerColumnOf ของตัวเอง (ดู lib/programmer-workflow.ts) */
export function ProgrammerBoard({ rows, staff, nameOf, busyIds, onOpen, onStatus, onAssign, onDropCard, mobileColumn }: Props) {
  return (
    <KanbanBoard
      columns={PROGRAMMER_COLUMNS}
      rows={rows}
      columnOf={(r) => programmerColumnOf(r.status)}
      rowKey={(r) => r.id}
      mobileColumn={mobileColumn}
      onDropCard={onDropCard}
      collapseColumns={["closed"]}
      renderCard={(r) => (
        <ProgrammerCard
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
