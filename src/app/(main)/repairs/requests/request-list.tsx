"use client";

import { useMemo, useState } from "react";
import { ArrowDownWideNarrow } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { COLUMN_BY_KEY, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { LIST_TABS, matchTab, tabCounts, listSort, type ListTabKey, type SortKey } from "./list-logic";
import { RequestRow, ROW_GRID } from "./request-row";
import { RequestCard } from "./request-card";

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, s: EditableStatus) => void;
  onAssign: (r: Row, email: string | null) => void;
}

const HEAD = ["คำร้อง / รายละเอียด", "ประเภท", "ผู้แจ้ง", "สถานะ", "ผู้รับผิดชอบ", "กำหนด"];

export function RequestList({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const [tab, setTab] = useState<ListTabKey>("all");
  const [sort, setSort] = useState<SortKey>("prio");

  const counts = useMemo(() => tabCounts(rows), [rows]);
  const visible = useMemo(() => listSort(rows.filter((r) => matchTab(r, tab)), sort), [rows, tab, sort]);

  const tabLabel = (t: (typeof LIST_TABS)[number]) =>
    t.label ?? statusLabels[t.key] ?? COLUMN_BY_KEY[t.key as ColumnKey]?.label ?? t.key;

  return (
    <div className="space-y-3">
      {/* ---------- toolbar: แท็บกรอง (เลือกทีละอัน) + ปุ่มเรียง ---------- */}
      <div className="flex flex-wrap items-center gap-2">
        {LIST_TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={active}
              className={cn("flex h-8 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                active ? "neb-pill-active" : "neb-pill")}>
              {!active && t.dot && <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />}
              {tabLabel(t)}
              <span className={cn("rounded-full px-1.5 text-2xs font-semibold tabular-nums", active ? "bg-primary/20" : "bg-muted text-muted-foreground")}>
                {counts[t.key]}
              </span>
            </button>
          );
        })}

        <button type="button" onClick={() => setSort((s) => (s === "prio" ? "recent" : "prio"))}
          className="ml-auto flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <ArrowDownWideNarrow className="h-3.5 w-3.5" />
          เรียง: {sort === "prio" ? "ความเร่งด่วน" : "ล่าสุด"}
        </button>
      </div>

      {/* ---------- ตาราง (จอกว้าง) ---------- */}
      <div className="hidden min-[1100px]:block">
        {visible.length === 0 ? (
          <Card className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</Card>
        ) : (
          <>
            <div className={cn(ROW_GRID, "px-3 pb-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground/70")}>
              <span />
              {HEAD.map((h) => <span key={h}>{h}</span>)}
            </div>
            <div>
              {visible.map((r) => (
                <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                  busy={busyIds.has(r.id)} selected={false} onToggle={() => {}}
                  onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
              ))}
            </div>
          </>
        )}
      </div>

      {/* ---------- จอแคบ: กลับไปใช้การ์ดเดิม (grid 7 คอลัมน์แคบเกินไป) ---------- */}
      <div className="space-y-2 min-[1100px]:hidden">
        {visible.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</Card>
        ) : (
          visible.map((r) => (
            <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} busy={busyIds.has(r.id)} wide
              onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
          ))
        )}
      </div>
    </div>
  );
}
