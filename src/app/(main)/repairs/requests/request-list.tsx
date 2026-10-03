"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownWideNarrow, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { makeTriageSort, type Row, type Staff } from "./shared";
import { columnByKey, useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { buildListTabs, matchTab, tabCounts, listSort, paginate, splitClosed, type ListTab, type ListTabKey, type SortKey } from "./list-logic";
import { RequestRow, RequestTableHead } from "./request-row";
import { NewRequestsSection } from "./new-requests-section";
import { ClosedRequestsSection } from "./closed-requests-section";
import { useUrlState } from "./use-url-state";

const PAGE_SIZE = 12;

interface Props {
  rows: Row[];
  staff: Staff[];
  nameOf: (email: string | null) => string | null;
  nowMs: number;
  busyIds: ReadonlySet<number>;
  onOpen: (r: Row) => void;
  onStatus: (r: Row, s: string) => void;
  onAssign: (r: Row, email: string | null) => void;
  onBulkStatus: (ids: number[], s: string) => void;
  onBulkAssign: (ids: number[], email: string | null) => void;
  onDelete: (r: Row) => void;
  /** กำลังค้นหาอยู่ (ค้นที่ RequestsInbox) → แถบงานปิดแล้วกางเองและแสดงทุกใบที่ตรง */
  searching: boolean;
  /** หน้าประวัติงานปิดของกระดานนี้ — ลิงก์ท้ายแถบงานปิดแล้ว (null = ไม่มีลิงก์) */
  historyHref: string | null;
}

/**
 * โหมดรายการ (ธีม nx) — ลำดับการอ่าน: คำร้องใหม่ที่ยังไม่มีใครรับ → ชิปขั้นของงาน → ตารางงานค้าง → งานที่ปิดแล้ว (พับ)
 * การ์ดสถิติ 6 ใบเดิมตัดออกแล้ว (ตัวเลขชุดเดียวกับชิป) — ตัวเลขงานค้างรวมอยู่ที่หัวหน้า (RequestsInbox)
 */
export function RequestList({
  rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onBulkStatus, onBulkAssign, onDelete, searching, historyHref,
}: Props) {
  const { status: statusLabels } = useTicketLabels();
  const { params, set: setUrl } = useUrlState();
  const wf = useRequestWorkflow();
  const listTabs = useMemo(() => buildListTabs(wf), [wf]);
  const triage = useMemo(() => makeTriageSort(wf.isOpenish), [wf]);

  // `rows` ผ่านตัวกรองขอบเขต (งานของฉัน / ประเภทคำร้อง) จาก RequestsInbox มาแล้ว — ที่นี่เหลือแค่มิติ "ขั้นของงาน"

  // แท็บ/หน้า อ่านจาก URL — ค่าที่ไม่รู้จักตกกลับเป็นค่าตั้งต้น ไม่เชื่อ query string ดิบ
  const rawTab = params.get("tab");
  // ลิงก์/บุ๊กมาร์กเก่าที่ค้าง ?tab=closed → กางแถบงานปิดแทน ตารางกลับเป็น "ทั้งหมด"
  const legacyClosedTab = rawTab !== null && wf.collapseColumns.includes(rawTab);
  const tab: ListTabKey = listTabs.some((t) => t.key === rawTab) ? (rawTab as ListTabKey) : "all";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const setTab = (t: ListTabKey) => setUrl({ tab: t === "all" ? null : t, page: null, id: null });
  const setPage = (p: number) => setUrl({ page: p === 1 ? null : p });

  const [sort, setSort] = useState<SortKey>("prio");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  // คอลัมน์ spotlight ("ใหม่") ถูกยกไปเป็นตารางแยกบนสุด — แท็บ/นับ/แบ่งหน้าของตารางล่างคิดจากที่เหลือเท่านั้น
  const spotlightRows = useMemo(
    () => (wf.spotlightColumn ? rows.filter((r) => wf.columnOf(r) === wf.spotlightColumn) : []),
    [rows, wf]
  );
  const nonSpotlight = useMemo(
    () => (wf.spotlightColumn ? rows.filter((r) => wf.columnOf(r) !== wf.spotlightColumn) : rows),
    [rows, wf]
  );
  // งานที่อยู่คอลัมน์ที่หุบไว้ (ปิดแล้ว) ยกไปแถบท้ายหน้า
  const { open: restRows, closed: closedRows } = useMemo(
    () => splitClosed(nonSpotlight, wf.columnOf, wf.collapseColumns),
    [nonSpotlight, wf]
  );
  const [closedOpen, setClosedOpen] = useState(() => legacyClosedTab);

  const counts = useMemo(() => tabCounts(restRows, listTabs, wf.columnOf), [restRows, listTabs, wf]);
  const visible = useMemo(
    () => listSort(restRows.filter((r) => matchTab(r, tab, wf.columnOf)), sort, triage),
    [restRows, tab, sort, wf, triage]
  );

  const tabLabel = (t: ListTab) => t.label ?? statusLabels[t.key] ?? columnByKey(wf, t.key)?.label ?? t.key;

  // เปลี่ยนแท็บหรือคำค้น → ล้างการเลือก กันสั่งงานใส่แถวที่มองไม่เห็นอยู่
  // ใช้ id ทุกแถวต่อกันเป็น key แทนแค่จำนวนแถว (ผลค้นคนละชุดแต่จำนวนเท่าเดิมต้องจับได้)
  const rowsKey = useMemo(() => rows.map((r) => r.id).join(","), [rows]);
  useEffect(() => { setSelected(new Set()); }, [tab, rowsKey]);

  const { items: pageItems, totalPages, page: clampedPage } = useMemo(() => paginate(visible, page, PAGE_SIZE), [visible, page]);
  useEffect(() => { if (clampedPage !== page) setPage(clampedPage); }, [clampedPage, page]);

  const pageIds = useMemo(() => pageItems.map((r) => r.id), [pageItems]);
  const pageSelectedIds = useMemo(() => pageIds.filter((id) => selected.has(id)), [pageIds, selected]);
  const allSelected = pageIds.length > 0 && pageSelectedIds.length === pageIds.length;

  // สามตาราง (ใหม่ / งานค้าง / ปิดแล้ว) เลือกร่วมกันในชุด selected เดียว — แถบสั่งงานหลายใบรวมทั้งหมด
  const spotlightSelectedIds = useMemo(() => spotlightRows.filter((r) => selected.has(r.id)).map((r) => r.id), [spotlightRows, selected]);
  const closedSelectedIds = useMemo(() => closedRows.filter((r) => selected.has(r.id)).map((r) => r.id), [closedRows, selected]);
  const selectedIds = useMemo(() => [...pageSelectedIds, ...spotlightSelectedIds, ...closedSelectedIds], [pageSelectedIds, spotlightSelectedIds, closedSelectedIds]);

  const toggleRow = (id: number) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // เลือก/ยกเลิกทั้งชุด — แต่ละตารางมีชุด id ของตัวเอง ไม่ให้กดชุดหนึ่งไปยกเลิกของอีกชุด
  const toggleMany = (ids: number[]) =>
    setSelected((s) => {
      const allSel = ids.length > 0 && ids.every((id) => s.has(id));
      const n = new Set(s);
      for (const id of ids) { if (allSel) n.delete(id); else n.add(id); }
      return n;
    });
  const clearSelection = () => setSelected(new Set());

  // checkbox หัวตาราง: indeterminate ตั้งผ่าน DOM ได้อย่างเดียว (ไม่มี attribute ใน React)
  const headRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headRef.current) headRef.current.indeterminate = pageSelectedIds.length > 0 && !allSelected;
  }, [pageSelectedIds.length, allSelected]);

  const from = pageItems.length === 0 ? 0 : (clampedPage - 1) * PAGE_SIZE + 1;

  return (
    <div className="nxr-stack">
      {/* ---------- แถบสั่งงานหลายรายการ ---------- */}
      {selectedIds.length > 0 && (
        <div role="status" aria-live="polite" className="nxr-bulk">
          <b>เลือกไว้ {selectedIds.length} ใบ</b>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="nxr-btn">มอบหมาย <ChevronDown aria-hidden="true" /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-72 overflow-y-auto">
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
              <button type="button" className="nxr-btn">เปลี่ยนสถานะ <ChevronDown aria-hidden="true" /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {wf.editableStatuses.map((k) => (
                <DropdownMenuItem key={k} onSelect={() => { onBulkStatus(selectedIds, k); clearSelection(); }}>
                  {statusLabels[k] ?? columnByKey(wf, k)?.label ?? k}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <button type="button" className="nxr-btn" onClick={clearSelection}>ยกเลิกการเลือก</button>
        </div>
      )}

      {/* ---------- คำร้องใหม่ — โผล่เฉพาะตอนมีของ ---------- */}
      <NewRequestsSection
        rows={spotlightRows} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
        selected={selected} onToggle={toggleRow} onToggleAll={toggleMany}
        onOpen={onOpen} onStatus={onStatus} onAssign={onAssign} onDelete={onDelete}
      />

      {/* ---------- งานค้าง: ชิปขั้นของงาน + ตาราง ---------- */}
      <section>
        <div className="nxr-stage" role="group" aria-label="ขั้นของงาน">
          {listTabs.map((t) => (
            <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className="nxr-chip">
              {t.dot && <span aria-hidden="true" className={cn("h-2 w-2 shrink-0 rounded-full", t.dot)} />}
              {tabLabel(t)}<i>{counts[t.key]}</i>
            </button>
          ))}
          <span className="sp" />
          <button type="button" className="nxr-chip" onClick={() => setSort((s) => (s === "prio" ? "recent" : "prio"))}>
            <ArrowDownWideNarrow className="h-4 w-4" aria-hidden="true" />
            เรียง: {sort === "prio" ? "ความเร่งด่วน" : "ล่าสุด"}
          </button>
        </div>

        {visible.length === 0 ? (
          <p className="nxr-none">ไม่มีคำร้องในขั้นนี้</p>
        ) : (
          <div className="nxr-tblw">
            <table className="nxr-tbl">
              <RequestTableHead headRef={headRef} allSelected={allSelected} onToggleAll={() => toggleMany(pageIds)} selectLabel="เลือกทุกคำร้องในหน้านี้" />
              <tbody>
                {pageItems.map((r) => (
                  <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                    busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)}
                    onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)}
                    onDelete={() => onDelete(r)} />
                ))}
              </tbody>
            </table>
            <div className="nxr-tfoot">
              <span>แสดง {from}–{from + pageItems.length - 1} จาก {visible.length} รายการ</span>
              {totalPages > 1 && (
                <span className="pg">
                  <button type="button" className="nxr-btn" disabled={clampedPage === 1} onClick={() => setPage(clampedPage - 1)}>ก่อนหน้า</button>
                  <span>{clampedPage} / {totalPages}</span>
                  <button type="button" className="nxr-btn" disabled={clampedPage === totalPages} onClick={() => setPage(clampedPage + 1)}>ถัดไป</button>
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ---------- งานที่ปิดแล้ว — แถบพับท้ายหน้า ---------- */}
      <ClosedRequestsSection
        rows={closedRows} open={closedOpen} onOpenChange={setClosedOpen} searching={searching} historyHref={historyHref}
        staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
        selected={selected} onToggle={toggleRow} onToggleAll={toggleMany}
        onOpen={onOpen} onStatus={onStatus} onAssign={onAssign} onDelete={onDelete}
      />
    </div>
  );
}
