"use client";

import type { LeaveType } from "@prisma/client";
import { LEAVE_LABELS } from "@/lib/performance/constants";
import type { BoardLeaveEntry } from "./types";
import { TH_TIME_ZONE } from "@/lib/utils";

const TYPE_COLOR: Record<LeaveType, string> = {
  annual: "var(--pb-acc)",
  personal: "var(--pb-acc2)",
  sick: "var(--pb-warn)",
  other: "hsl(var(--violet))",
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

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: "var(--pb-fdisp)", fontSize: "10.5px", letterSpacing: ".26em", textTransform: "uppercase", color: "var(--pb-ghost)", marginBottom: 16 }}>
        ประวัติการลา
        <span style={{ flex: 1, height: 1, background: "var(--pb-line)" }} />
        {canEdit && (
          <button onClick={onAdd} style={{ fontSize: 11, letterSpacing: ".06em", textTransform: "none", color: "var(--pb-dim)" }}>
            + บันทึกการลา
          </button>
        )}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: canEdit ? "96px minmax(0,1fr) 74px 64px 26px" : "96px minmax(0,1fr) 74px 64px",
          gap: 10, fontFamily: "var(--pb-fdisp)", fontSize: "10.5px", letterSpacing: ".18em",
          textTransform: "uppercase", color: "var(--pb-ghost)", paddingBottom: 10,
        }}
      >
        <span>วันที่</span><span>ประเภท / หมายเหตุ</span><span>จำนวน</span><span>สถานะ</span>{canEdit && <span />}
      </div>
      <div role="log" aria-live="polite">
        {rows.map((r) => (
          <div
            key={r.id}
            style={{
              display: "grid", gridTemplateColumns: canEdit ? "96px minmax(0,1fr) 74px 64px 26px" : "96px minmax(0,1fr) 74px 64px", gap: 10, alignItems: "center",
              padding: "11px 0", borderTop: "1px solid var(--pb-line)", fontSize: "13.5px", color: "var(--pb-dim)",
            }}
          >
            <span style={{ fontFamily: "var(--font-plex-mono),monospace", color: "var(--pb-text)" }}>{formatDate(r.date)}</span>
            <span style={{ minWidth: 0, overflowWrap: "break-word" }}>
              <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 999, fontSize: "11.5px", background: `color-mix(in oklch, ${TYPE_COLOR[r.type]} 18%, transparent)`, color: TYPE_COLOR[r.type] }}>
                {LEAVE_LABELS[r.type]}
              </span>{" "}
              {r.note}
            </span>
            <span style={{ fontFamily: "var(--font-plex-mono),monospace" }}>{r.days}&nbsp;วัน</span>
            <span style={{ fontSize: "11.5px", color: r.planned ? "var(--pb-dim)" : "var(--pb-warn)" }}>{r.planned ? "แจ้งล่วงหน้า" : "ไม่แจ้ง"}</span>
            {canEdit && (
              <button
                onClick={() => onDelete(r.id)}
                aria-label="ลบรายการลา"
                style={{ color: "var(--pb-ghost)", fontSize: 12, minHeight: 24, minWidth: 24, padding: "4px 6px", justifySelf: "end", touchAction: "manipulation" }}
              >
                ลบ
              </button>
            )}
          </div>
        ))}
      </div>
      {rows.length === 0 && <div style={{ color: "var(--pb-ghost)", fontSize: 13, padding: "18px 0" }}>ยังไม่มีบันทึกการลาในปีนี้</div>}
    </div>
  );
}
