"use client";

import { PORT_MODE_LABEL, PORT_STATUS_LABEL, type PortStatus, type RackPort } from "@/lib/racks/rack-view.pure";

/** ชิ้นส่วนที่หน้ารายการตู้ (nx-racks.tsx) และหน้าในตู้ (nx-rack-detail.tsx) ใช้ร่วมกัน */

/** ชื่อคลาสของสถานะพอร์ตใน nx-racks.css */
export const STATUS_CLASS: Record<PortStatus, string> = { empty: "empty", in_use: "use", faulty: "bad" };

export function PortTag({ status }: { status: PortStatus }) {
  return <span className={`nxrk-tag ${status === "faulty" ? "bad" : ""}`}><i className={`nxrk-sw ${STATUS_CLASS[status]}`} />{PORT_STATUS_LABEL[status]}</span>;
}

export function ModeTag({ port }: { port: Pick<RackPort, "portMode" | "vlanIds"> }) {
  if (port.portMode) return <span className="nxrk-mode">{PORT_MODE_LABEL[port.portMode]}{port.vlanIds ? ` · VLAN ${port.vlanIds}` : ""}</span>;
  return port.vlanIds ? <>VLAN {port.vlanIds}</> : null;
}

export interface SortState<K extends string> { key: K; dir: 1 | -1 }

export function SortTh<K extends string>({ k, label, sort, onSort }: { k: K; label: string; sort: SortState<K>; onSort: (next: SortState<K>) => void }) {
  const on = sort.key === k;
  return (
    <th aria-sort={on ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => onSort(on ? { key: k, dir: sort.dir > 0 ? -1 : 1 } : { key: k, dir: 1 })}>{label}</button>
    </th>
  );
}

export function Pager({ page, pages, from, count, total, unit, onPage }: { page: number; pages: number; from: number; count: number; total: number; unit: string; onPage: (p: number) => void }) {
  if (total <= count && page === 1) return null;
  return (
    <div className="nxrk-pgr">
      <span>{from + 1}–{from + count} จาก {total} {unit}</span>
      <div>
        <button type="button" className="nx-chip" disabled={page <= 1} onClick={() => onPage(page - 1)}>ก่อนหน้า</button>
        <button type="button" className="nx-chip" disabled={page >= pages} onClick={() => onPage(page + 1)}>ถัดไป</button>
      </div>
    </div>
  );
}

/** แถวของตารางกดได้ทั้งแถวและใช้คีย์บอร์ดได้ (Enter / Space) */
export function rowKeys(run: () => void) {
  return {
    tabIndex: 0,
    onClick: run,
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); run(); } },
  };
}
