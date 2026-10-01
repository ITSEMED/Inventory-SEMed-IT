"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownWideNarrow, ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ACCENT, makeTriageSort, type Row, type Staff } from "./shared";
import { columnByKey, useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { buildListTabs, matchTab, tabCounts, listSort, paginate, splitClosed, type ListTab, type ListTabKey, type SortKey } from "./list-logic";
import { RequestRow, ROW_GRID, HEAD } from "./request-row";
import { RequestCard } from "./request-card";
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
  /** กำลังค้นหาอยู่ (ค้นที่ RequestsInbox) → การ์ดงานปิดแล้วกางเองและแสดงทุกใบที่ตรง */
  searching: boolean;
  /** หน้าประวัติงานปิดของกระดานนี้ — ลิงก์ท้ายการ์ดงานปิดแล้ว (null = ไม่มีลิงก์) */
  historyHref: string | null;
}

/**
 * การ์ดสถิติ — เลือกจาก LIST_TABS เดิม ไม่แตะ logic การกรอง
 * ต้องครบทุกขั้นของงาน ไม่งั้นจะมีสถานะที่ "มีอยู่จริงแต่ไม่มีการ์ด" แล้วคนหาไม่เจอ
 * (เดิมขาดขั้น "พักไว้" — คำร้องที่รออะไหล่จึงตกจากสายตา เข้าถึงได้แค่ทางแถบชิปด้านล่าง)
 * ตัวที่ยังไม่ขึ้นการ์ดคือ "ยังไม่มอบหมาย" ซึ่งเป็นมุมมองไขว้ ไม่ใช่ขั้นของงาน
 */
/** จำนวนคอลัมน์ของแถวการ์ดสถิติ — Tailwind ต้องเห็นคลาสเป็น literal จึงต้องแจกแจงทีละค่า */
const STAT_GRID: Record<number, string> = {
  5: "min-[1600px]:grid-cols-5",
  6: "min-[1600px]:grid-cols-6",
  7: "min-[1600px]:grid-cols-7",
};

export function RequestList({
  rows, staff, nameOf, nowMs, busyIds, onOpen, onStatus, onAssign, onBulkStatus, onBulkAssign, onDelete, searching, historyHref,
}: Props) {
  const { status: statusLabels } = useTicketLabels();
  const { params, set: setUrl } = useUrlState();
  const wf = useRequestWorkflow();
  const listTabs = useMemo(() => buildListTabs(wf), [wf]);
  const tabByKey = useMemo(
    () => Object.fromEntries(listTabs.map((t) => [t.key, t])) as Record<ListTabKey, ListTab>,
    [listTabs]
  );
  const triage = useMemo(() => makeTriageSort(wf.isOpenish), [wf]);

  // `rows` ที่ส่งเข้ามาผ่านตัวกรองขอบเขต (งานของฉัน / ประเภทคำร้อง) จาก RequestsInbox มาแล้ว —
  // ที่นี่จึงเหลือแค่มิติ "ขั้นของงาน" อย่างเดียว เดิมโหมดนี้กรอง stream ซ้ำเองอีกชุดหนึ่ง
  // (ตรรกะเดียวกันอยู่สองที่) และมีแถบชิปประเภทคำร้องเป็นสำนวนของตัวเองคนละแบบกับโหมดบอร์ด

  // แท็บ/หน้า/คำร้องที่เปิดอยู่ อ่านจาก URL — ค่าที่ไม่รู้จักตกกลับเป็นค่าตั้งต้น ไม่เชื่อ query string ดิบ
  const rawTab = params.get("tab");
  // ลิงก์/บุ๊กมาร์กเก่าที่ค้าง ?tab=closed (ก่อนย้ายงานปิดไปการ์ดท้ายหน้า) → กางการ์ดงานปิดแทน ตารางกลับเป็น "ทั้งหมด"
  const legacyClosedTab = rawTab !== null && wf.collapseColumns.includes(rawTab);
  const tab: ListTabKey = listTabs.some((t) => t.key === rawTab) ? (rawTab as ListTabKey) : "all";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const setTab = (t: ListTabKey) => setUrl({ tab: t === "all" ? null : t, page: null, id: null });
  const setPage = (p: number) => setUrl({ page: p === 1 ? null : p });

  // เดิมมี panel รายละเอียดฝั่งขวาที่โผล่เฉพาะ ≥1536px ตัดออกแล้วเพราะ:
  //   1. คลิกแถวเคยทำคนละอย่างกับคลิกการ์ดบนกระดาน (กระดานไปหน้าเต็ม ตารางเปิด panel) — สับสน
  //   2. panel กว้างคงที่ 340px บีบตารางจนต้องเขียนโค้ดรองรับคอลัมน์แคบเป็นพิเศษ
  //   3. หน้า /repairs/requests/[requestId] เรนเดอร์ RequestDetailPanel ตัวเดียวกันอยู่แล้ว
  //      (variant="full") จึงไม่มีฟีเจอร์ไหนหายไป แถมได้ความกว้างเต็มทั้งตารางและรายละเอียด
  // ผลพลอยได้: ตัดการ fetch คอมเมนต์ฝั่ง client (loadDetail/refreshComments/สถานะ error) ทิ้งได้ทั้งชุด
  const [sort, setSort] = useState<SortKey>("prio");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  // คอลัมน์ spotlight ("ใหม่") ถูกยกไปเป็นตารางแยกบนสุด — ตัวกรอง/แท็บ/นับ/แบ่งหน้าที่เหลือของ
  // ตารางล่างคิดจาก restRows เท่านั้น ไม่งั้นจะเห็นซ้ำสองที่ (ดู workflow.tsx: spotlightColumn)
  const spotlightRows = useMemo(
    () => (wf.spotlightColumn ? rows.filter((r) => wf.columnOf(r) === wf.spotlightColumn) : []),
    [rows, wf]
  );
  const nonSpotlight = useMemo(
    () => (wf.spotlightColumn ? rows.filter((r) => wf.columnOf(r) !== wf.spotlightColumn) : rows),
    [rows, wf]
  );
  // งานที่อยู่คอลัมน์ที่หุบไว้ (ปิดแล้ว) ยกไปการ์ดท้ายหน้า — ตารางหลัก/แท็บ/นับ/แบ่งหน้าคิดจากงานค้างเท่านั้น
  const { open: restRows, closed: closedRows } = useMemo(
    () => splitClosed(nonSpotlight, wf.columnOf, wf.collapseColumns),
    [nonSpotlight, wf]
  );
  const [closedOpen, setClosedOpen] = useState(() => legacyClosedTab);
  const closedRef = useRef<HTMLDivElement>(null);
  const revealClosed = () => {
    setClosedOpen(true);
    requestAnimationFrame(() => closedRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const counts = useMemo(() => tabCounts(restRows, listTabs, wf.columnOf), [restRows, listTabs, wf]);
  const visible = useMemo(
    () => listSort(restRows.filter((r) => matchTab(r, tab, wf.columnOf)), sort, triage),
    [restRows, tab, sort, wf, triage]
  );

  const tabLabel = (t: ListTab) => t.label ?? statusLabels[t.key] ?? columnByKey(wf, t.key)?.label ?? t.key;

  // เปลี่ยนแท็บหรือคำค้น → ล้างการเลือก กันสั่งงานใส่แถวที่มองไม่เห็นอยู่
  // ใช้ id ทุกแถวต่อกันเป็น key แทนแค่ "จำนวนแถว" — ถ้าค้นแล้วได้ผลลัพธ์คนละชุดแต่จำนวนเท่าเดิม (เช่น 3 แถว
  // สลับเป็นอีก 3 แถว) จำนวนอย่างเดียวจะจับการเปลี่ยนแปลงไม่ได้ แถวที่เลือกค้างอยู่จะกลายเป็น "ไม่พบ" ผิดๆ
  const rowsKey = useMemo(() => rows.map((r) => r.id).join(","), [rows]);
  useEffect(() => { setSelected(new Set()); }, [tab, rowsKey]);

  const { items: pageItems, totalPages, page: clampedPage } = useMemo(() => paginate(visible, page, PAGE_SIZE), [visible, page]);
  useEffect(() => { if (clampedPage !== page) setPage(clampedPage); }, [clampedPage, page]);

  const pageIds = useMemo(() => pageItems.map((r) => r.id), [pageItems]);
  const pageSelectedIds = useMemo(() => pageIds.filter((id) => selected.has(id)), [pageIds, selected]);
  const allSelected = pageIds.length > 0 && pageSelectedIds.length === pageIds.length;

  // ตาราง "คำร้องใหม่" ด้านบนเลือกร่วมกับตารางล่างได้ในชุด selected เดียวกัน — แถบสั่งงานหลายรายการ
  // (selectedIds ด้านล่าง) จึงเป็นผลรวมของทั้งสองตาราง ไม่ใช่แค่หน้าปัจจุบันของตารางล่างอย่างเดียว
  const spotlightIds = useMemo(() => spotlightRows.map((r) => r.id), [spotlightRows]);
  const spotlightSelectedIds = useMemo(() => spotlightIds.filter((id) => selected.has(id)), [spotlightIds, selected]);
  const closedSelectedIds = useMemo(() => closedRows.filter((r) => selected.has(r.id)).map((r) => r.id), [closedRows, selected]);
  const selectedIds = useMemo(() => [...pageSelectedIds, ...spotlightSelectedIds, ...closedSelectedIds], [pageSelectedIds, spotlightSelectedIds, closedSelectedIds]);

  const toggleRow = (id: number) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // เลือก/ยกเลิกทั้งชุด — ใช้ร่วมกันทั้ง checkbox หัวตารางล่าง (pageIds) และ checkbox ของตารางคำร้องใหม่
  // (spotlightIds) แยกกันคนละชุด ไม่ให้กดชุดหนึ่งไปยกเลิกการเลือกของอีกชุด
  const toggleMany = (ids: number[]) =>
    setSelected((s) => {
      const allSel = ids.length > 0 && ids.every((id) => s.has(id));
      const n = new Set(s);
      for (const id of ids) { if (allSel) n.delete(id); else n.add(id); }
      return n;
    });
  const toggleAll = () => toggleMany(pageIds);
  const clearSelection = () => setSelected(new Set());

  // checkbox หัวตาราง: indeterminate ตั้งผ่าน DOM ได้อย่างเดียว (ไม่มี attribute ใน React)
  const headRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headRef.current) headRef.current.indeterminate = pageSelectedIds.length > 0 && !allSelected;
  }, [pageSelectedIds.length, allSelected]);

  const cardKeys = new Set<string>(wf.cardTabs.map((c) => c.key));

  return (
    <div className="space-y-3">
      {/* ---------- การ์ดสถิติ (คลิกกรอง — ใช้ LIST_TABS/tab/counts เดิม แค่เปลี่ยนหน้าตา) ----------
          ป้ายของสถานะมาจาก useTicketLabels() ที่แอดมินแก้เองได้ ยาวแค่ไหนก็ได้ → ต้อง truncate ทุกใบ */}
      {/* เรียงเดียวเริ่มที่ 1600px ไม่ใช่ xl(1280) — media query วัดจากความกว้างจอ แต่พื้นที่จริง
          ถูกหักด้วย sidebar 16rem ไปแล้ว ที่จอ 1280 การ์ดจะเหลือใบละ ~155px ซึ่งป้ายยาว ๆ อยู่ไม่ได้
          จำนวนคอลัมน์ต้องเท่ากับจำนวนการ์ดจริง ไม่งั้นใบสุดท้ายจะตกลงไปอยู่แถวล่างคนเดียว */}
      {/* มือถือ: การ์ดย่อ (padding/ตัวเลขเล็กลง) ให้รายการคำร้องขึ้นในจอแรก — เดิมการ์ด 6 ใบกินจอแรกทั้งจอ */}
      <div className={cn("grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5", STAT_GRID[wf.cardTabs.length] ?? STAT_GRID[7])}>
        {wf.cardTabs.map(({ key: rawKey, accent }) => {
          const key = rawKey as ListTabKey;
          // การ์ด "ปิดแล้ว" ไม่ใช่แท็บของตารางหลักอีกต่อไป (งานปิดอยู่การ์ดท้ายหน้า) — กดแล้วเลื่อนลงไปกาง
          if (wf.collapseColumns.includes(key)) {
            const label = statusLabels[key] ?? columnByKey(wf, key)?.label ?? key;
            const dot = columnByKey(wf, key);
            return (
              <button key={key} type="button" onClick={revealClosed}
                aria-label={`${label} ${closedRows.length} ใบ — แสดงรายการท้ายหน้า`}
                className="surface flex min-w-0 flex-col items-start gap-1 rounded-xl p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 sm:gap-1.5 sm:p-3.5">
                <span className="flex min-w-0 max-w-full items-center gap-1.5">
                  {dot && <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", ACCENT[dot.accent].dot)} />}
                  <span className="truncate text-2xs font-medium text-muted-foreground">{label}</span>
                </span>
                <span className={cn("font-manrope text-xl font-bold tabular-nums leading-none sm:text-2xl", accent)}>
                  {closedRows.length}
                </span>
              </button>
            );
          }
          const t = tabByKey[key];
          if (!t) return null;
          const active = tab === key;
          return (
            <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={active}
              className={cn("surface flex min-w-0 flex-col items-start gap-1 rounded-xl p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 sm:gap-1.5 sm:p-3.5",
                active && "border-primary/50 ring-1 ring-primary/40")}>
              <span className="flex min-w-0 max-w-full items-center gap-1.5">
                {t.dot && <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", t.dot)} />}
                <span className="truncate text-2xs font-medium text-muted-foreground">{tabLabel(t)}</span>
              </span>
              <span className={cn("font-manrope text-xl font-bold tabular-nums leading-none sm:text-2xl", active ? "text-primary" : accent)}>
                {counts[key]}
              </span>
            </button>
          );
        })}
      </div>

      {/* ---------- ชิปกรอง — ครบทั้ง 8 ตัว รวมที่ไม่ได้ขึ้นการ์ด (ยังไม่มอบหมาย / รอข้อมูลผู้แจ้ง) ----------
          อยู่เหนือ "คำร้องใหม่" เสมอ (ผู้ใช้ทักจาก /repairs/requests 2569-09-18) — ลำดับการอ่านคือ
          ภาพรวม (การ์ดสถิติ) → ตัวกรอง (ชิปนี้) → จุดที่ต้องลงมือทำก่อน (คำร้องใหม่) → ตารางเต็ม */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-2xs font-medium text-muted-foreground">ขั้นของงาน:</span>
        {listTabs.map((t) => {
          const active = tab === t.key;
          // มือถือ: ชิปที่ซ้ำกับการ์ดด้านบน (ตัวเลขเดียวกัน กดแล้วกรองเหมือนกัน) ซ่อนไว้ เหลือเฉพาะชิปที่ไม่มีการ์ด
          // เช่น "ยังไม่มอบหมาย" — จอ sm ขึ้นไปโชว์ครบเหมือนเดิม
          const onCard = cardKeys.has(t.key);
          return (
            <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={active}
              className={cn("neb-pill h-11 items-center gap-1.5 rounded-xl px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:flex sm:h-8",
                onCard ? "hidden" : "flex", active && "neb-pill-active")}>
              {t.dot && <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", t.dot)} />}
              <span>{tabLabel(t)}</span>
              <span className={cn("font-semibold tabular-nums", !active && "text-foreground")}>{counts[t.key]}</span>
            </button>
          );
        })}
      </div>

      {/* ---------- คำร้องใหม่ — ยกออกมาจากตารางล่าง โผล่เฉพาะตอนมีของ ----------
          อยู่ใต้การ์ดสถิติ+ชิปกรองเสมอ (เดิมอยู่บนสุดเหนือการ์ด อ่านแล้วดูแปลก — การ์ดสถิติควรเป็นภาพรวม
          บนสุดเสมอ ตามด้วยจุดที่ต้องลงมือทำ ผู้ใช้ทักจาก /crm 2569-09-09) */}
      <NewRequestsSection
        rows={spotlightRows} staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
        selected={selected} onToggle={toggleRow} onToggleAll={toggleMany}
        onOpen={onOpen} onStatus={onStatus} onAssign={onAssign} onDelete={onDelete}
      />

      {/* ---------- ปุ่มเรียง ---------- */}
      <div className="flex justify-end">
        <button type="button" onClick={() => setSort((s) => (s === "prio" ? "recent" : "prio"))}
          className="flex h-11 items-center gap-1.5 rounded-xl border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-8">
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
              {wf.editableStatuses.map((k) => (
                <DropdownMenuItem key={k} onSelect={() => { onBulkStatus(selectedIds, k); clearSelection(); }}>
                  {statusLabels[k] ?? columnByKey(wf, k)?.label ?? k}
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

      {/* ---------- ตาราง (เต็มความกว้าง) ----------
          ต่ำกว่า 1280px กลับไปใช้การ์ด เพราะ 8 คอลัมน์ต้องการอย่างน้อย ~594px
          และจอ 1280 หัก sidebar 16rem แล้วเหลือเนื้อหาราว 1008px — พอดีสำหรับตารางเต็ม
          (เดิมเจียด 340px ให้ panel ขวา ตารางจึงเหลือ ~646px จนคอลัมน์อาการ/ผู้แจ้งแทบไม่เหลือที่) */}
      <div className="hidden min-[1280px]:block">
        <Card className="overflow-hidden p-0">
          {visible.length === 0 ? (
            <p className="p-10 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</p>
          ) : (
            <>
              {/* py-2.5 ให้เท่ากับแถวท้ายตาราง — เดิมมีแต่ pb-2 หัวคอลัมน์เลยแนบขอบบนการ์ด (Card เป็น p-0) */}
              <div className={cn(ROW_GRID, "border-b border-border px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground")}>
                <span className="flex items-center">
                  <input ref={headRef} type="checkbox" checked={allSelected} onChange={toggleAll}
                    aria-label="เลือกทุกคำร้องในหน้านี้"
                    className="h-4 w-4 cursor-pointer rounded border-muted-foreground/40 accent-primary" />
                </span>
                {/* min-w-0 + truncate สำคัญ: ถ้าไม่ใส่ หัวคอลัมน์ยาว ๆ จะตั้ง min-content ให้ทั้ง grid track */}
                {HEAD.map((h, i) => <span key={i} className="min-w-0 truncate">{h}</span>)}
              </div>
              <div className="max-h-[calc(100dvh-22rem)] overflow-y-auto">
                {pageItems.map((r) => (
                  <RequestRow key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs}
                    busy={busyIds.has(r.id)} selected={selected.has(r.id)} onToggle={() => toggleRow(r.id)}
                    onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)}
                    onDelete={() => onDelete(r)} />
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
      </div>

      {/* ---------- จอแคบ: กลับไปใช้การ์ดเดิม (grid 8 คอลัมน์แคบเกินไป) ----------
          แบ่งหน้าเหมือนตารางเดสก์ท็อป — เดิมเรนเดอร์ทุกใบรวดเดียวบนมือถือ ซึ่งเป็นจอที่เลื่อนแพงที่สุด */}
      <div className="space-y-2 min-[1280px]:hidden">
        {pageItems.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">ไม่มีคำร้องในหมวดนี้</Card>
        ) : (
          <>
            {pageItems.map((r) => (
              <RequestCard key={r.id} row={r} staff={staff} nameOf={nameOf} nowMs={nowMs} busy={busyIds.has(r.id)} wide
                onOpen={() => onOpen(r)} onStatus={(s) => onStatus(r, s)} onAssign={(e) => onAssign(r, e)} />
            ))}
            {totalPages > 1 && (
              <Card className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <span className="text-2xs text-muted-foreground">
                  แสดง {(clampedPage - 1) * PAGE_SIZE + 1}–{(clampedPage - 1) * PAGE_SIZE + pageItems.length} จาก {visible.length} รายการ
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" disabled={clampedPage === 1} onClick={() => setPage(clampedPage - 1)}
                    className="min-h-11 rounded-lg border border-border px-2.5 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 sm:min-h-0 sm:py-1">
                    ‹ ก่อนหน้า
                  </button>
                  <span className="px-1.5 text-2xs tabular-nums text-muted-foreground">{clampedPage} / {totalPages}</span>
                  <button type="button" disabled={clampedPage === totalPages} onClick={() => setPage(clampedPage + 1)}
                    className="min-h-11 rounded-lg border border-border px-2.5 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 sm:min-h-0 sm:py-1">
                    ถัดไป ›
                  </button>
                </div>
              </Card>
            )}
          </>
        )}
      </div>

      {/* ---------- งานที่ปิดแล้ว — การ์ดแยกท้ายหน้า หุบไว้เป็นค่าเริ่มต้น (คู่กับ "คำร้องใหม่" ด้านบน) ---------- */}
      <ClosedRequestsSection ref={closedRef}
        rows={closedRows} open={closedOpen} onOpenChange={setClosedOpen} searching={searching} historyHref={historyHref}
        staff={staff} nameOf={nameOf} nowMs={nowMs} busyIds={busyIds}
        selected={selected} onToggle={toggleRow} onToggleAll={toggleMany}
        onOpen={onOpen} onStatus={onStatus} onAssign={onAssign} onDelete={onDelete}
      />
    </div>
  );
}
