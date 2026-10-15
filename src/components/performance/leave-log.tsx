"use client";

import type { LeaveType } from "@prisma/client";
import { Plus, X } from "lucide-react";
import { LEAVE_LABELS } from "@/lib/performance/constants";
import { Tag } from "@/components/settings/nx-data-parts";
import type { BoardLeaveEntry } from "./types";
import { TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";

/** สีจุดประจำประเภทการลา (token ธีม nx) — ใช้ร่วมกับแถบโควตาใน performance-board.tsx · มีชื่อประเภทกำกับเสมอ ไม่ใช้สีอย่างเดียว */
export const LEAVE_TYPE_COLOR: Record<LeaveType, string> = {
  annual: "var(--nx-info)",
  personal: "var(--nx-ok)",
  sick: "var(--nx-crit)",
  other: "var(--nx-warn)",
};

const MONTHS_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function formatDate(d: string): string {
  return new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
}

/**
 * เส้นเวลา 12 เดือน + ประวัติการลา — กรองตามประเภทได้จากแถบโควตา (filter) ทั้งเส้นเวลาและรายการ
 * จุดบนเส้นเวลา = 1 บันทึก · จุดมีขอบสีเตือน = ลาไม่แจ้งล่วงหน้า (ในรายการมีป้ายกำกับเป็นข้อความด้วย)
 */
export function LeaveLog({
  entries,
  year,
  filter,
  canEdit,
  onAdd,
  onDelete,
}: {
  entries: BoardLeaveEntry[];
  year: number;
  filter: LeaveType | null;
  canEdit: boolean;
  onAdd: () => void;
  onDelete: (id: number) => void;
}) {
  const rows = entries.filter((e) => !filter || e.type === filter).sort((a, b) => b.date.localeCompare(a.date));
  const today = todayISOInThailand();

  return (
    <>
      <h2>
        <span>ประวัติการลา {year}{filter ? ` · ${LEAVE_LABELS[filter]}` : ""}</span>
        {canEdit && (
          <button type="button" className="nxr-btn" onClick={onAdd}><Plus aria-hidden="true" />บันทึกวันลา</button>
        )}
      </h2>

      <div className="nxpb-tl" role="img" aria-label={`เส้นเวลาวันลา 12 เดือนของปี ${year} มีบันทึก ${rows.length} รายการ`}>
        {MONTHS_TH.map((m, mi) => {
          const key = `${year}-${String(mi + 1).padStart(2, "0")}`;
          const items = rows.filter((r) => r.date.startsWith(key));
          return (
            <div key={key} className={today.startsWith(key) ? "now" : undefined}>
              <span>{m}</span>
              <span className="dots">
                {items.map((r) => (
                  <i key={r.id} className={r.planned ? undefined : "un"} style={{ "--c": LEAVE_TYPE_COLOR[r.type] } as React.CSSProperties} />
                ))}
              </span>
            </div>
          );
        })}
      </div>

      {rows.length > 0 && (
        <div className="nxpb-lrow head">
          <span>วันที่</span><span>ประเภท / หมายเหตุ</span><span>จำนวน</span><span>สถานะ</span><span />
        </div>
      )}
      <div role="log" aria-live="polite">
        {rows.map((r) => (
          <div key={r.id} className="nxpb-lrow">
            <span className="d">{formatDate(r.date)}</span>
            <span className="n">
              <span className="nxpb-type" style={{ "--c": LEAVE_TYPE_COLOR[r.type] } as React.CSSProperties}>
                <i aria-hidden="true" />{LEAVE_LABELS[r.type]}
              </span>
              {r.note}
            </span>
            <span className="q">{r.days}&nbsp;วัน</span>
            <span>{r.planned ? <Tag>แจ้งล่วงหน้า</Tag> : <Tag tone="warn">ไม่แจ้ง</Tag>}</span>
            <span className="x">
              {canEdit && (
                <button type="button" className="nxr-btn nxpb-icon" onClick={() => onDelete(r.id)} aria-label={`ลบบันทึกการลา ${formatDate(r.date)}`}>
                  <X aria-hidden="true" />
                </button>
              )}
            </span>
          </div>
        ))}
      </div>
      {rows.length === 0 && (
        <div className="nxdm-empty">
          <b>{filter ? `ไม่มีบันทึก${LEAVE_LABELS[filter]}` : "ปีนี้ยังไม่มีบันทึกการลา"}</b>
          {canEdit ? "กด “บันทึกวันลา” เพื่อเพิ่ม" : ""}
        </div>
      )}
    </>
  );
}
