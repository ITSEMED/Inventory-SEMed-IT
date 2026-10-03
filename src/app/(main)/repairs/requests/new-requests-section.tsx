"use client";

import { makeTriageSort, type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { RequestRow, RequestTableHead } from "./request-row";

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
 * ยังไม่มีใครแตะเลย) เดิมสถานะนี้เป็นแค่แท็บหนึ่งในตารางเดียวกัน ต้องกดถึงจะเห็น (ผู้ใช้แจ้ง 2569-09-08)
 *
 * ซ่อนทั้งกล่อง (return null) เมื่อไม่มีรายการ — เป็นกล่องเรียกให้ลงมือ ไม่ใช่ของประดับหน้าจอ
 * ใช้แถว/หัวตารางตัวเดียวกับตารางหลัก (RequestRow/RequestTableHead) — request-list.tsx เป็นคนตัดคอลัมน์นี้
 * ออกจากตารางล่างและแท็บแล้ว ที่นี่แค่โชว์กองที่ถูกตัดออกมา
 */
export function NewRequestsSection({
  rows, staff, nameOf, nowMs, busyIds, selected, onToggle, onToggleAll, onOpen, onStatus, onAssign, onDelete,
}: Props) {
  const wf = useRequestWorkflow();
  const { status: statusLabels } = useTicketLabels();
  const col = wf.columns.find((c) => c.key === wf.spotlightColumn);
  if (!col || rows.length === 0) return null;

  const label = statusLabels[col.key] ?? col.label;
  const sorted = [...rows].sort(makeTriageSort(wf.isOpenish));
  const ids = sorted.map((r) => r.id);
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));

  return (
    <section>
      <div className="nxr-sech">
        <h2 className="hot">คำร้อง{label} {col.hint ?? ""}</h2>
        <span>{rows.length} ใบ · กดรับเรื่องหรือเลือกผู้รับผิดชอบ แล้วรายการจะย้ายลงตารางด้านล่าง</span>
      </div>
      <div className="nxr-tblw hot">
        <table className="nxr-tbl">
          <RequestTableHead allSelected={allSelected} onToggleAll={() => onToggleAll(ids)} selectLabel={`เลือกคำร้อง${label}ทั้งหมด`} />
          <tbody>
            {sorted.map((r) => (
              <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => onToggle(r.id)}
                onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)}
                onDelete={() => onDelete(r)} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
