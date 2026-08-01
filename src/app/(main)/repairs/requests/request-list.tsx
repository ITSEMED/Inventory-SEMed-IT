"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDownWideNarrow, ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { COLUMN_BY_KEY, EDITABLE_STATUSES, type ColumnKey, type EditableStatus, type Row, type Staff } from "./shared";
import { useTicketLabels } from "./ticket-labels";
import { LIST_TABS, matchTab, tabCounts, listSort, paginate, type ListTabKey, type SortKey } from "./list-logic";
import { RequestRow, ROW_GRID } from "./request-row";
import { RequestCard } from "./request-card";
import { RequestDetailPanel } from "./request-detail-panel";
import { getRequestDetail } from "@/lib/actions/repair-requests";
import type { RepairCommentItem } from "@/components/repairs/repair-comments";

const PAGE_SIZE = 12;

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
  /** สำหรับ RequestDetailPanel (แปลงเป็นใบซ่อม + คอมเมนต์) */
  vendorNames: string[];
  currentEmail: string | null;
}

const HEAD = ["คำร้อง / รายละเอียด", "ประเภท", "ผู้แจ้ง", "สถานที่", "สถานะ", "ผู้รับผิดชอบ", "กำหนด"];

export function RequestList({ rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onBulkStatus, onBulkAssign, vendorNames, currentEmail }: Props) {
  const { status: statusLabels } = useTicketLabels();
  const [tab, setTab] = useState<ListTabKey>("all");
  const [sort, setSort] = useState<SortKey>("prio");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [comments, setComments] = useState<RepairCommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [, startDetailLoad] = useTransition();
  const latestRequestId = useRef<number | null>(null);

  function selectRow(r: Row) {
    setSelectedId(r.id);
    loadDetail(r.id);
  }

  function loadDetail(id: number) {
    latestRequestId.current = id;
    setComments([]);
    setCommentsError(null);
    setCommentsLoading(true);
    startDetailLoad(async () => {
      const result = await getRequestDetail(id);
      if (latestRequestId.current !== id) return; // มีการเลือกแถวใหม่แล้ว ผลลัพธ์นี้เก่าเกินไป ไม่ต้องอัปเดต
      setCommentsLoading(false);
      if (result.success) setComments(result.comments);
      else setCommentsError(result.error);
    });
  }

  // เรียกซ้ำแบบเงียบๆ หลังเพิ่ม/ลบคอมเมนต์ในคำร้องที่เลือกอยู่ — ไม่ toggle commentsLoading/ล้าง comments
  // ก่อน กัน panel ทั้งแผงกระพริบเป็น "กำลังโหลด" ทุกครั้งที่พิมพ์คอมเมนต์ (ต่างจาก loadDetail ที่ใช้ตอน
  // เลือกแถวใหม่ หรือกดปุ่ม "ลองใหม่" หลัง error ซึ่งควรโชว์ loading state เต็มแผงตามปกติ)
  function refreshComments(id: number) {
    startDetailLoad(async () => {
      const result = await getRequestDetail(id);
      if (latestRequestId.current !== id) return;
      if (result.success) setComments(result.comments);
      // พลาดตอน refresh เงียบๆ ปล่อยคอมเมนต์เดิมที่โชว์อยู่ไว้ ไม่ต้องพัง panel ทั้งแผง
    });
  }

  const counts = useMemo(() => tabCounts(rows), [rows]);
  const visible = useMemo(() => listSort(rows.filter((r) => matchTab(r, tab)), sort), [rows, tab, sort]);

  const tabLabel = (t: (typeof LIST_TABS)[number]) =>
    t.label ?? statusLabels[t.key] ?? COLUMN_BY_KEY[t.key as ColumnKey]?.label ?? t.key;

  // เปลี่ยนแท็บหรือคำค้น → ล้างการเลือก กันสั่งงานใส่แถวที่มองไม่เห็นอยู่
  // ใช้ id ทุกแถวต่อกันเป็น key แทนแค่ "จำนวนแถว" — ถ้าค้นแล้วได้ผลลัพธ์คนละชุดแต่จำนวนเท่าเดิม (เช่น 3 แถว
  // สลับเป็นอีก 3 แถว) จำนวนอย่างเดียวจะจับการเปลี่ยนแปลงไม่ได้ แถวที่เลือกค้างอยู่จะกลายเป็น "ไม่พบ" ผิดๆ
  const rowsKey = useMemo(() => rows.map((r) => r.id).join(","), [rows]);
  useEffect(() => { setSelected(new Set()); setPage(1); setSelectedId(null); setComments([]); setCommentsError(null); }, [tab, rowsKey]);

  const { items: pageItems, totalPages, page: clampedPage } = useMemo(() => paginate(visible, page, PAGE_SIZE), [visible, page]);
  useEffect(() => { if (clampedPage !== page) setPage(clampedPage); }, [clampedPage, page]);

  const pageIds = useMemo(() => pageItems.map((r) => r.id), [pageItems]);
  const selectedIds = useMemo(() => pageIds.filter((id) => selected.has(id)), [pageIds, selected]);
  const allSelected = pageIds.length > 0 && selectedIds.length === pageIds.length;

  const toggleRow = (id: number) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(pageIds));
  const clearSelection = () => setSelected(new Set());

  // checkbox หัวตาราง: indeterminate ตั้งผ่าน DOM ได้อย่างเดียว (ไม่มี attribute ใน React)
  const headRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headRef.current) headRef.current.indeterminate = selectedIds.length > 0 && !allSelected;
  }, [selectedIds.length, allSelected]);

  return (
    <div className="space-y-3">
      {/* ---------- แถบสถิติ (คลิกกรอง — ใช้ LIST_TABS/tab/counts เดิม แค่เปลี่ยนหน้าตา) ---------- */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {LIST_TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={active}
              className={cn("flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                active ? "border-primary/50 bg-primary/[0.07]" : "border-border hover:border-primary/30")}>
              <span className="flex items-center gap-1.5">
                {t.dot && <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />}
                <span className="text-2xs font-medium text-muted-foreground">{tabLabel(t)}</span>
              </span>
              <span className={cn("font-manrope text-lg font-bold tabular-nums", active ? "text-primary" : "text-foreground")}>{counts[t.key]}</span>
            </button>
          );
        })}
      </div>

      {/* ---------- ปุ่มเรียง ---------- */}
      <div className="flex justify-end">
        <button type="button" onClick={() => setSort((s) => (s === "prio" ? "recent" : "prio"))}
          className="flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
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

      {/* ---------- master-detail (จอกว้าง) ---------- */}
      <div className="hidden min-[1100px]:grid min-[1100px]:grid-cols-[1.15fr_0.9fr] min-[1100px]:items-start min-[1100px]:gap-3.5">
        <Card className="overflow-hidden p-0">
          {visible.length === 0 ? (
            <p className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</p>
          ) : (
            <>
              <div className={cn(ROW_GRID, "border-b border-border px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
                <span className="flex items-center">
                  <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll}
                    aria-label="เลือกทุกคำร้องในหน้านี้"
                    className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
                </span>
                {HEAD.map((h) => <span key={h}>{h}</span>)}
              </div>
              <div className="max-h-[calc(100dvh-22rem)] overflow-y-auto">
                {pageItems.map((r) => (
                  <div key={r.id} className={cn(selectedId === r.id && "bg-primary/[0.05]")}>
                    <RequestRow row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                      busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)}
                      onOpen={() => selectRow(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5">
                <span className="text-2xs text-muted-foreground">
                  แสดง {pageItems.length === 0 ? 0 : (clampedPage - 1) * PAGE_SIZE + 1}–{(clampedPage - 1) * PAGE_SIZE + pageItems.length} จาก {visible.length} รายการ
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" disabled={clampedPage === 1} onClick={() => setPage(clampedPage - 1)}
                    className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground">
                    ‹ ก่อนหน้า
                  </button>
                  <span className="px-1.5 text-2xs tabular-nums text-muted-foreground">{clampedPage} / {totalPages}</span>
                  <button type="button" disabled={clampedPage === totalPages} onClick={() => setPage(clampedPage + 1)}
                    className="rounded-lg border border-border px-2.5 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground">
                    ถัดไป ›
                  </button>
                </div>
              </div>
            </>
          )}
        </Card>

        {/* max-height ใช้สูตรเดียวกับ list ซ้าย (calc(100dvh-22rem)) ให้ขอบล่างของสองฝั่งอยู่แนวใกล้เคียงกัน
            แทนที่จะเป็นคนละสูตรที่ไม่เกี่ยวกันเลย (เดิม 100dvh-2rem ทำให้ panel ยาวเกินตารางไปมาก) */}
        <div className="sticky top-4 max-h-[calc(100dvh-22rem)] overflow-y-auto rounded-2xl border border-border bg-card">
          {selectedId == null ? (
            <p className="flex h-40 items-center justify-center p-6 text-center text-sm text-muted-foreground">เลือกคำร้องทางซ้ายเพื่อดูรายละเอียด</p>
          ) : commentsLoading ? (
            <p className="flex h-40 items-center justify-center p-6 text-center text-sm text-muted-foreground">กำลังโหลด…</p>
          ) : commentsError ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-sm text-destructive">โหลดรายละเอียดไม่สำเร็จ: {commentsError}</p>
              <button type="button" onClick={() => loadDetail(selectedId)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                ลองใหม่
              </button>
            </div>
          ) : (
            (() => {
              const selectedRow = rows.find((r) => r.id === selectedId);
              return selectedRow ? (
                // p-2.5 ไม่ใช่ p-5 — การ์ดข้างในมี p-5 ของตัวเองอยู่แล้ว เดิม wrapper นี้ซ้อน padding อีกชั้น
                // ทำให้เนื้อหา panel เว้นขอบเยอะกว่าตารางฝั่งซ้ายที่ใช้ px-3 เกือบเท่าตัว
                <div className="p-2.5">
                  <RequestDetailPanel request={selectedRow} staff={staff} vendorNames={vendorNames} comments={comments} currentEmail={currentEmail} variant="panel"
                    onCommentsChanged={() => refreshComments(selectedRow.id)} />
                </div>
              ) : (
                <p className="flex h-40 items-center justify-center p-6 text-center text-sm text-muted-foreground">ไม่พบคำร้องนี้ (อาจถูกลบไปแล้ว)</p>
              );
            })()
          )}
        </div>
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
