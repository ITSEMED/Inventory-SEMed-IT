"use client";

import type { LeaveType } from "@prisma/client";
import { LEAVE_LABELS } from "@/lib/performance/constants";
import { Tag } from "@/components/settings/nx-data-parts";
import type { BoardLeaveEntry } from "./types";
import { TH_TIME_ZONE } from "@/lib/utils";

/** สีจุดประจำประเภทการลา (token ธีม nx) — ใช้ร่วมกับวงแหวนโควตาใน performance-board.tsx · มีชื่อประเภทกำกับเสมอ ไม่ใช้สีอย่างเดียว */
export const LEAVE_TYPE_COLOR: Record<LeaveType, string> = {
  annual: "var(--nx-info)",
  personal: "var(--nx-ok)",
  sick: "var(--nx-crit)",
  other: "var(--nx-warn)",
};

function formatDate(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
}

export function LeaveLog({
  entries,
  filter,
  canEdit,
  onAdd,
  onDelete,
}: {
  entries: BoardLeaveEntry[];
  filter: LeaveType | null;
  canEdit: boolean;
  onAdd: () => void;
  onDelete: (id: number) => void;
}) {
  const rows = entries.filter((e) => !filter || e.type === filter).sort((a, b) => b.date.localeCompare(a.date));
  const rowClass = `nxpb-lrow${canEdit ? " edit" : ""}`;

  return (
    <div className="nxpb-sec">
      <h2>
        ประวัติการลา
        {canEdit && (
          <button type="button" className="nxr-btn" onClick={onAdd}>
            + บันทึกการลา
          </button>
        )}
      </h2>
      <div className={`${rowClass} head`}>
        <span>วันที่</span><span>ประเภท / หมายเหตุ</span><span>จำนวน</span><span>สถานะ</span>{canEdit && <span />}
      </div>
      <div role="log" aria-live="polite">
        {rows.map((r) => (
          <div key={r.id} className={rowClass}>
            <span className="d">{formatDate(r.date)}</span>
            <span className="n">
              <span className="nxpb-type" style={{ "--c": LEAVE_TYPE_COLOR[r.type] } as React.CSSProperties}>
                <i aria-hidden="true" />{LEAVE_LABELS[r.type]}
              </span>
              {r.note}
            </span>
            <span className="q">{r.days}&nbsp;วัน</span>
            <span>{r.planned ? <Tag>แจ้งล่วงหน้า</Tag> : <Tag tone="warn">ไม่แจ้ง</Tag>}</span>
            {canEdit && (
              <span className="x">
                <button type="button" className="nxr-btn dng" onClick={() => onDelete(r.id)} aria-label="ลบรายการลา">
                  ลบ
                </button>
              </span>
            )}
          </div>
        ))}
      </div>
      {rows.length === 0 && <div className="nxdm-empty">ยังไม่มีบันทึกการลาในปีนี้</div>}
    </div>
  );
}
