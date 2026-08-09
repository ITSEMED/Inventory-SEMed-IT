"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Inbox } from "lucide-react";
import { RequestCard } from "./request-card";
import { ACCENT, COLUMNS, columnOf, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";

const CLOSED_INITIAL = 10;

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
  const [closedLimit, setClosedLimit] = useState(CLOSED_INITIAL);
  const [overCol, setOverCol] = useState<ColumnKey | null>(null);
  const { status: statusLabels } = useTicketLabels();
  // "repairing" เป็น pseudo-status ไม่มีใน labels → ใช้ค่า default ของคอลัมน์
  const colLabel = (c: (typeof COLUMNS)[number]) => statusLabels[c.key] ?? c.label;

  const byColumn = COLUMNS.reduce((acc, c) => { acc[c.key] = []; return acc; }, {} as Record<ColumnKey, Row[]>);
  for (const r of rows) byColumn[columnOf(r)].push(r);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
      {COLUMNS.map((col) => {
        const accent = ACCENT[col.accent];
        const all = byColumn[col.key];
        // cap เฉพาะคอลัมน์ "ปิดแล้ว" — คอลัมน์ที่งานยังค้างต้องเห็นครบทุกใบเสมอ
        const shown = col.key === "closed" ? all.slice(0, closedLimit) : all;
        return (
          <section
            key={col.key}
            aria-label={colLabel(col)}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overCol !== col.key) setOverCol(col.key); }}
            onDragLeave={(e) => { if (e.currentTarget === e.target && overCol === col.key) setOverCol(null); }}
            onDrop={(e) => { e.preventDefault(); const id = Number(e.dataTransfer.getData("text/plain")); setOverCol(null); if (id) onDropCard(id, col.key); }}
            className={cn(
              "flex min-w-0 flex-col rounded-2xl border bg-card/30 backdrop-blur-sm transition-colors",
              overCol === col.key ? "border-primary/60 ring-2 ring-primary/30 bg-primary/[0.04]" : "border-border-strong",
              // มือถือ: แสดงทีละคอลัมน์ตามแท็บที่เลือก
              mobileColumn === col.key ? "flex" : "hidden lg:flex"
            )}
          >
            <header className="sticky top-0 z-10 rounded-t-2xl border-b border-border-strong bg-card/80 px-3 py-2.5 backdrop-blur-md">
              <span className={cn("absolute inset-x-0 top-0 h-0.5 rounded-t-2xl", accent.bar)} />
              <div className="flex items-center gap-2">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", accent.dot)} />
                <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">{colLabel(col)}</h2>
                <span className={cn("ml-auto rounded-full px-2 py-0.5 text-2xs font-bold tabular-nums ring-1", accent.ring, accent.text)}>{all.length}</span>
              </div>
              <p className="mt-0.5 text-2xs text-muted-foreground">{col.hint}</p>
            </header>

            <div className="flex-1 space-y-2 overflow-y-auto p-2 lg:max-h-[calc(100dvh-19rem)]">
              {shown.length === 0 ? (
                <div className="flex flex-col items-center gap-1 py-8 text-center text-muted-foreground/70">
                  <Inbox className="h-6 w-6" />
                  <p className="text-xs">ว่าง</p>
                </div>
              ) : (
                shown.map((r) => (
                  <RequestCard
                    key={r.id}
                    row={r}
                    staff={staff}
                    nameOf={nameOf}
                    busy={busyIds.has(r.id)}
                    onOpen={() => onOpen(r)}
                    onStatus={(s) => onStatus(r, s)}
                    onAssign={(email) => onAssign(r, email)}
                  />
                ))
              )}
              {col.key === "closed" && all.length > shown.length && (
                <button
                  onClick={() => setClosedLimit((n) => n + 20)}
                  className="w-full rounded-xl border border-border-strong py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  ดูเพิ่ม ({all.length - shown.length} รายการ)
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
