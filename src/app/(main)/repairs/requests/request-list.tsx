"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownWideNarrow, ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { COLUMN_BY_KEY, EDITABLE_STATUSES, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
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
  onBulkStatus: (ids: number[], s: EditableStatus) => void;
  onBulkAssign: (ids: number[], email: string | null) => void;
}

const HEAD = ["คำร้อง / รายละเอียด", "ประเภท", "ผู้แจ้ง", "สถานที่", "สถานะ", "ผู้รับผิดชอบ", "กำหนด"];

export function RequestList({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onBulkStatus, onBulkAssign }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const [tab, setTab] = useState<ListTabKey>("all");
  const [sort, setSort] = useState<SortKey>("prio");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  const counts = useMemo(() => tabCounts(rows), [rows]);
  const visible = useMemo(() => listSort(rows.filter((r) => matchTab(r, tab)), sort), [rows, tab, sort]);

  const tabLabel = (t: (typeof LIST_TABS)[number]) =>
    t.label ?? statusLabels[t.key] ?? COLUMN_BY_KEY[t.key as ColumnKey]?.label ?? t.key;

  // เปลี่ยนแท็บหรือคำค้น (จำนวนแถวเปลี่ยน) → ล้างการเลือก กันสั่งงานใส่แถวที่มองไม่เห็นอยู่
  const rowsKey = rows.length;
  useEffect(() => { setSelected(new Set()); }, [tab, rowsKey]);

  const visibleIds = useMemo(() => visible.map((r) => r.id), [visible]);
  const selectedIds = useMemo(() => visibleIds.filter((id) => selected.has(id)), [visibleIds, selected]);
  const allSelected = visibleIds.length > 0 && selectedIds.length === visibleIds.length;

  const toggleRow = (id: number) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(visibleIds));
  const clearSelection = () => setSelected(new Set());

  // checkbox หัวตาราง: indeterminate ตั้งผ่าน DOM ได้อย่างเดียว (ไม่มี attribute ใน React)
  const headRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headRef.current) headRef.current.indeterminate = selectedIds.length > 0 && !allSelected;
  }, [selectedIds.length, allSelected]);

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

      {/* ---------- แถบสั่งงานหลายรายการ ---------- */}
      {selectedIds.length > 0 && (
        <div role="status" aria-live="polite"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.07] px-4 py-2.5">
          <span className="text-xs font-semibold text-primary">เลือก {selectedIds.length} รายการ</span>
          <span className="h-4 w-px bg-border" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 py-1.5 text-2xs text-foreground transition-colors hover:border-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                มอบหมาย <ChevronDown className="h-3 w-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
              <DropdownMenuItem onSelect={() => { onBulkAssign(selectedIds, null); clearSelection(); }}>ยังไม่มอบหมาย</DropdownMenuItem>
              {staff.map((s) => s.email ? (
                <DropdownMenuItem key={s.email} onSelect={() => { onBulkAssign(selectedIds, s.email); clearSelection(); }}>
                  <span className="truncate">{s.fullName ?? s.email}</span>
                </DropdownMenuItem>
              ) : null)}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 py-1.5 text-2xs text-foreground transition-colors hover:border-primary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                เปลี่ยนสถานะ <ChevronDown className="h-3 w-3" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {EDITABLE_STATUSES.map((k) => (
                <DropdownMenuItem key={k} onSelect={() => { onBulkStatus(selectedIds, k); clearSelection(); }}>
                  {statusLabels[k] ?? COLUMN_BY_KEY[k].label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <button type="button" onClick={clearSelection}
            className="ml-auto text-2xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            ยกเลิก
          </button>
        </div>
      )}

      {/* ---------- ตาราง (จอกว้าง) ---------- */}
      <div className="hidden min-[1100px]:block">
        {visible.length === 0 ? (
          <Card className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</Card>
        ) : (
          <>
            <div className={cn(ROW_GRID, "border-b border-border px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
              <span className="flex items-center">
                <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll}
                  aria-label="เลือกทุกคำร้องที่แสดงอยู่"
                  className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
              </span>
              {HEAD.map((h) => <span key={h}>{h}</span>)}
            </div>
            <div>
              {visible.map((r) => (
                <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                  busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)}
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
