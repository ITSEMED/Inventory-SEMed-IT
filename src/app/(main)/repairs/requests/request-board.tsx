"use client";

import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { RequestCard } from "./request-card";
import { type Row, type Staff } from "./shared";
import { useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { stageVar } from "./quick-actions";

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  /** นาฬิกาเดินสำหรับหลอด SLA บนการ์ด */
  nowMs: number;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, status: string) => void;
  onAssign: (r: Row, email: string | null) => void;
  /** ลากการ์ดหย่อนลงช่อง (เดสก์ท็อป) → เปลี่ยนสถานะ */
  onDropCard: (id: number, colKey: string) => void;
  /** ช่องที่โชว์บนจอแคบ (แสดงทีละช่องตามแท็บ) */
  mobileColumn: string;
}

const FIRST = 10;
const MORE = 20;

/**
 * กระดานคำร้องในธีม nx — ไม่ใช้ <KanbanBoard> กลาง (ตัวนั้นเป็นธีมเดิมและกระดานจัดซื้อ/มอบหมายงานยังใช้อยู่)
 * ช่องที่ว่างหดแคบให้พื้นที่กับช่องที่มีงาน · ช่องที่จบแล้ว (ปิดแล้ว) เป็นการ์ดย่อและตัดจำนวนแสดง
 * จอแคบ (เนื้อหา ≤900px) แสดงทีละช่อง — สลับด้วย container query ใน nx-requests.css
 */
export function RequestBoard({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onDropCard, mobileColumn }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const wf = useRequestWorkflow();
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [over, setOver] = useState<string | null>(null);

  const by: Record<string, Row[]> = Object.fromEntries(wf.columns.map((c) => [c.key, [] as Row[]]));
  for (const r of rows) by[wf.columnOf(r)]?.push(r);

  const template = wf.columns
    .map((c) => (by[c.key].length === 0 ? "minmax(0,.55fr)" : wf.collapseColumns.includes(c.key) ? "minmax(0,.8fr)" : "minmax(0,1fr)"))
    .join(" ");

  return (
    <div className="nxr-board" style={{ gridTemplateColumns: template }}>
      {wf.columns.map((col) => {
        const all = by[col.key];
        const collapsed = wf.collapseColumns.includes(col.key);
        const limit = limits[col.key] ?? FIRST;
        const shown = collapsed ? all.slice(0, limit) : all;
        const label = statusLabels[col.key] ?? col.label;
        return (
          <section key={col.key} aria-label={label}
            style={{ "--c": stageVar(col.accent) } as CSSProperties}
            className={cn("nxr-lane", mobileColumn === col.key && "on", all.length === 0 && "empty", over === col.key && "over")}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== col.key) setOver(col.key); }}
            onDragLeave={(e) => { if (e.currentTarget === e.target && over === col.key) setOver(null); }}
            onDrop={(e) => { e.preventDefault(); const id = Number(e.dataTransfer.getData("text/plain")); setOver(null); if (id) onDropCard(id, col.key); }}>
            <header className="nxr-lh">
              <span className="nxr-dot" aria-hidden="true" />
              <h2>{label}</h2>
              <b className={all.length === 0 ? "zero" : undefined}>{all.length}</b>
              {col.hint && <p>{col.hint}</p>}
            </header>
            <div className="nxr-lb">
              {shown.length === 0
                ? <div className="nxr-void">ว่าง<br />ลากการ์ดมาวางได้</div>
                : shown.map((r) => (
                  <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs} busy={busyIds.has(r.id)}
                    onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(email) => onAssign(r, email)} />
                ))}
              {collapsed && all.length > shown.length && (
                <button type="button" className="nxr-more" onClick={() => setLimits((s) => ({ ...s, [col.key]: limit + MORE }))}>
                  ดูเพิ่ม {all.length - shown.length} รายการ
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
