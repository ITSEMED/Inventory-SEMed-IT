"use client";

import { useState, useMemo, useEffect, useCallback, useRef, Suspense, Fragment, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Search, ChevronUp, ChevronDown, ChevronRight, ChevronsUpDown, Inbox, SlidersHorizontal, Columns3, Download, Table2, ArrowDownWideNarrow } from "lucide-react";
import { cn } from "@/lib/utils";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { inDateRange } from "@/lib/utils/date-range";
import { DataTableUrlSync } from "@/components/ui/data-table-url-sync";
import type { TableUrlState } from "@/lib/utils/table-url-state";

export type Column<T> = {
  key: string;
  label: string;
  sortable?: boolean;
  /** Value used for sorting when sortable. */
  sortValue?: (row: T) => string | number;
  /** Plain text used for per-column filtering + export. Falls back to sortValue. */
  filterText?: (row: T) => string;
  /** Plain value for Excel export (falls back to filterText/sortValue). */
  exportValue?: (row: T) => string | number;
  /** Set false to hide from the column-visibility menu and filters. */
  fixed?: boolean;
  /** Hidden by default (still available in the คอลัมน์ menu). */
  defaultHidden?: boolean;
  render: (row: T) => ReactNode;
  className?: string;
  thClassName?: string;
};

export type StatusFilter = {
  key: string;
  label: string;
  count: number;
  /** ชิปที่ครอบหลายสถานะในอันเดียว (เช่น "มีของ" = ok + low) — ไม่ใส่ = จับคู่กับ key ตรง ๆ เหมือนเดิม
   *  จำเป็นเพราะ statusOf() คืนสถานะได้แถวละหนึ่งค่า แต่บางมุมมองอยากรวมหลายสถานะเป็นชิปเดียว */
  keys?: string[];
};

export type ViewCtx<T> = {
  visibleKeys: Set<string>;
  selected: ReadonlySet<string | number>;
  toggle: (key: string | number) => void;
  toggleAll: (rows: T[]) => void;
  allSelected: (rows: T[]) => boolean;
  /**
   * สถานะการเรียงชุดเดียวกับหัวคอลัมน์ของมุมมองตาราง — view ที่มีหัวคอลัมน์ของตัวเอง
   * (เช่น มุมมองแถว) เอาไปทำปุ่มกดเรียงได้ สลับมุมมองแล้วการเรียงจึงไม่หาย
   * และถูก sync ขึ้น URL ผ่าน DataTableUrlSync ให้เองอยู่แล้ว
   */
  sortKey: string | null;
  sortDir: "asc" | "desc";
  /** คีย์เดิม = สลับ asc/desc, คีย์ใหม่ = เรียง asc */
  toggleSort: (key: string) => void;
};

export type DataTableView<T> = {
  key: string;
  label: string;
  icon: ReactNode;
  render: (rows: T[], ctx: ViewCtx<T>) => ReactNode;
};

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  getRowKey: (row: T) => string | number;
  /** Concatenated searchable text for a row. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  /** Returns the status key of a row (for status filter buttons). */
  statusOf?: (row: T) => string;
  statusFilters?: StatusFilter[];
  /** ชิปที่เลือกไว้ตอนเปิดหน้าครั้งแรก — ไม่ใส่ = "all" (เห็นทุกแถว) ตามเดิม
   *  ใช้เมื่อ "ทุกแถว" ไม่ใช่มุมมองที่มีประโยชน์ที่สุด เช่นคลังที่มีรายการซื้อครั้งเดียวจบค้างอยู่เยอะ */
  defaultStatusFilter?: string;
  /** Extra toolbar content on the right (e.g. add button). */
  toolbar?: ReactNode;
  onRowClick?: (row: T) => void;
  emptyText?: string;
  emptyIcon?: ReactNode;
  perPage?: number;
  /** Stable id → persists column visibility in localStorage. */
  tableId?: string;
  /** Enable Excel export with this file/sheet base name. */
  exportName?: string;
  /** Enable row selection; renders bulkActions bar when rows are selected. */
  selectable?: boolean;
  bulkActions?: (selected: T[], clear: () => void) => ReactNode;
  /** มุมมองทางเลือกนอกจากตาราง (เช่น การ์ด/แถว) — ปุ่มสลับโผล่ใน toolbar อัตโนมัติ */
  views?: DataTableView<T>[];
  /** ตัวกรองช่วงวันที่ (ออปชัน) — โผล่ในแผงตัวกรองเดียวกับ per-column filter */
  dateRange?: { key: string; label: string; valueOf: (row: T) => Date | string | null };
  /**
   * เก็บคำค้น/ตัวกรอง/การเรียง/หน้า ไว้ใน URL — **ไม่ใส่ = พฤติกรรมเดิมเป๊ะ**
   * เปิดให้ตารางที่คนกรองแล้วอยากกด Back กลับมาเจอของเดิม หรืออยากแชร์ลิงก์
   * หน้าที่มีสองตารางต้องส่ง `tableId` ต่างกัน (ใช้เป็น namespace ของ param)
   */
  urlState?: boolean;
  /**
   * แจ้งชุดข้อมูล "หลังกรอง" ทั้งหมด (ไม่ตัดหน้า) กลับไปยังหน้าที่เรียกใช้ —
   * สำหรับหน้าที่ต้องเอาไปสร้าง export/สรุปเอง (เช่น Report Builder)
   * ออปชัน ไม่ใส่ = พฤติกรรมเดิมเป๊ะ, ไม่กระทบตารางอื่นที่ไม่ได้ใช้ prop นี้
   */
  onFilteredChange?: (rows: T[]) => void;
  /**
   * แถวกางได้ — ไม่ใส่ = พฤติกรรมเดิมเป๊ะ (opt-in เหมือน urlState) กดปุ่มลูกศรที่ต้นแถวแล้วกาง
   * แถวที่สองข้างล่างแสดงเนื้อหานี้เต็มความกว้างจอ (ไม่ใช่เต็มความกว้างตาราง — ตารางกว้างกว่าจอได้
   * เวลาคอลัมน์เยอะเพราะอยู่ใน overflow-x-auto) ใช้ได้เฉพาะในมุมมองตาราง ("table") เท่านั้น —
   * มุมมองทางเลือกใน `views` ไม่ได้แตะ tbody นี้เลย (view.render() ควบคุมการแสดงผลของตัวเอง)
   * ต่ำกว่า md ให้ผู้ใช้ทำ disclosure ในการ์ดของ view เอง แทนการกางแถวตาราง (จอแคบเกินจะกางให้อ่านง่าย)
   */
  expandedContent?: (row: T) => ReactNode;
  /**
   * มุมมองเริ่มต้นครั้งแรกที่เปิดหน้า (ก่อนอ่านค่าจำใน localStorage) — ไม่ใส่ = พฤติกรรมเดิมเป๊ะ
   * (มุมมองแรกใน `views` ชนะเสมอ) ใช้เมื่อมี `views` แต่อยากให้ตารางเป็นค่าเริ่มต้นบนจอกว้าง
   * (เดิมไม่มีทางเลือกนี้ — ตารางที่มี views มุมมองเดียวเป็นการ์ด เลยเปิดมาเป็นการ์ดเสมอทุกขนาดจอ)
   */
  defaultView?: string;
  /**
   * มือถือ (<sm) แสดงแถวละการ์ดแทนตารางกว้าง — ค่าเริ่มต้นเปิด (ตารางตั้งแต่ MOBILE_CARD_MIN_COLS คอลัมน์)
   * ปิดเฉพาะตารางที่ต้องเทียบคอลัมน์กันเป็นหลักจริง ๆ (เช่นตารางตัวเลขที่อ่านแนวตั้งไม่รู้เรื่อง)
   */
  mobileCards?: boolean;
}

/** ตารางที่มีคอลัมน์มองเห็นตั้งแต่เท่านี้ขึ้นไป ต้องปัดข้างบนจอ 360px (ตารางตรึง min-w 760px ที่ 5 คอลัมน์) */
const MOBILE_CARD_MIN_COLS = 4;

export function DataTable<T>({
  data,
  columns,
  getRowKey,
  searchText,
  searchPlaceholder = "ค้นหา...",
  statusOf,
  statusFilters,
  defaultStatusFilter,
  toolbar,
  onRowClick,
  emptyText = "ไม่พบข้อมูล",
  emptyIcon,
  perPage = 20,
  tableId,
  exportName,
  selectable,
  bulkActions,
  views,
  dateRange,
  urlState,
  onFilteredChange,
  expandedContent,
  defaultView,
  mobileCards = true,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [viewMode, setViewMode] = useState<string>("table");
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const [expandedKeys, setExpandedKeys] = useState<Set<string | number>>(new Set());
  const [statusFilter, setStatusFilter] = useState(defaultStatusFilter ?? "all");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [showColMenu, setShowColMenu] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [colFilters, setColFilters] = useState<Record<string, string>>({});

  /**
   * เมนูเรียง/คอลัมน์วางด้วย position:fixed คำนวณตำแหน่งจริงจากปุ่มเสมอ (ไม่ใช่ absolute left-0/right-0
   * แบบเดิม) — ทั้งแนวตั้งและแนวนอน มีบั๊ก 2 ชั้นที่เจอจากการสแกนจริง:
   *
   * 1) แนวตั้ง (สแกน 2569-08-30 เจอ 32 หน้า): บนมือถือแถบเครื่องมือมักอยู่ค่อนล่างของหน้า เมนูสูง 288px
   *    จึงยื่นพ้นขอบล่างจอไป 91-111px แล้ว "เลื่อนลงไปดูไม่ได้" ด้วย เพราะตัวดักคลิกนอกเมนู
   *    (fixed inset-0) กินการปัดจอ พอปัดเพื่อเลื่อนหน้าเมนูก็ปิดทันที
   *
   * 2) แนวนอน (สแกน 2569-08-30 รอบ 2 เจอ 13 จุดในตารางที่มีคอลัมน์เยอะ เช่น agent-computers/devices):
   *    absolute left-0 ยึดกับขอบซ้ายของปุ่มเอง ไม่ใช่ขอบจอ — พอแถบเครื่องมือ flex-wrap แล้วปุ่มไปตกอยู่
   *    ค่อนขวาของแถว (เช่นหลังปุ่ม "เรียง" ที่ยาว) เมนูกว้าง 208px ที่กางจากจุดนั้นจะยื่นเกินขอบขวาจอไป
   *    เพราะ absolute ผูกกับ "ตำแหน่งของปุ่มในหน้า" ไม่ใช่ "พื้นที่ว่างที่เหลือจริง" — ต้องวัดจริงเหมือนกัน
   */
  const sortWrapRef = useRef<HTMLDivElement>(null);
  const colWrapRef = useRef<HTMLDivElement>(null);
  const [sortPos, setSortPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [colPos, setColPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const MENU_MAX_H = 288; // = max-h-72
  const SORT_MENU_W = 192; // = w-48 (12rem)
  const COL_MENU_W = 208; // = w-52 (13rem)
  function placeMenu(el: HTMLElement | null, wantedWidthPx: number): { top: number; left: number; width: number } {
    if (!el) return { top: 8, left: 8, width: wantedWidthPx };
    const r = el.getBoundingClientRect();
    // หนีบความกว้างไม่ให้เกินจอแคบสุด (375px) เหมือน w-[min(...,calc(100vw-2rem))] เดิม
    const width = Math.min(wantedWidthPx, window.innerWidth - 16);
    // พลิกขึ้นเฉพาะตอน "ล่างไม่พอ และ บนพอจริง" — ไม่งั้นพลิกไปแล้วโดนขอบบนแทน
    const dropUp = window.innerHeight - r.bottom < MENU_MAX_H + 16 && r.top > MENU_MAX_H + 16;
    const top = dropUp ? r.top - MENU_MAX_H - 4 : r.bottom + 4;
    // หนีบซ้าย-ขวาให้อยู่ในจอเสมอ ไม่ผูกกับขอบปุ่มตรง ๆ เหมือน DatePicker (ui/date-picker.tsx)
    const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - width - 8));
    return { top: Math.max(8, top), left, width };
  }

  // เมนูเรียง/คอลัมน์ เดิมปิดได้แค่คลิกนอกเมนู (fixed inset-0 click-catcher) — กด Escape ไม่มีผล
  useEffect(() => {
    if (!showSortMenu && !showColMenu) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") { setShowSortMenu(false); setShowColMenu(false); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showSortMenu, showColMenu]);

  // Load persisted column visibility, else fall back to columns' defaultHidden
  useEffect(() => {
    if (typeof window === "undefined") return;
    let loaded = false;
    if (tableId) {
      try {
        const raw = localStorage.getItem(`cols:${tableId}`);
        if (raw) { setHidden(new Set(JSON.parse(raw))); loaded = true; }
      } catch {}
    }
    if (!loaded) {
      const def = columns.filter((c) => c.defaultHidden).map((c) => c.key);
      if (def.length) setHidden(new Set(def));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  function toggleCol(key: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      if (tableId) try { localStorage.setItem(`cols:${tableId}`, JSON.stringify([...next])); } catch {}
      return next;
    });
  }

  // จำมุมมองล่าสุด (ตาราง/แถว/การ์ด) — ค่าเริ่มต้นครั้งแรก = view แรกที่ส่งมา
  useEffect(() => {
    if (typeof window === "undefined" || !views || views.length === 0) return;
    const valid = new Set(["table", ...views.map((v) => v.key)]);
    let next = defaultView && valid.has(defaultView) ? defaultView : views[0].key; // ครั้งแรก = defaultView ถ้ามีและถูกต้อง ไม่งั้น view แรก (เช่น "row")
    if (tableId) {
      try {
        const raw = localStorage.getItem(`view:${tableId}`);
        if (raw && valid.has(raw)) next = raw;
      } catch {}
    }
    setViewMode(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  const changeView = (v: string) => {
    setViewMode(v);
    if (tableId) try { localStorage.setItem(`view:${tableId}`, v); } catch {}
  };

  const sortableColumns = columns.filter((c) => c.sortable);

  const colText = (col: Column<T>, r: T): string =>
    col.filterText ? col.filterText(r) : col.sortValue ? String(col.sortValue(r)) : "";
  // เฉพาะคอลัมน์ที่มี filterText เท่านั้นที่ให้กรองได้ (sortValue อย่างเดียว เช่น วันที่เป็น epoch จะกรองเพี้ยน)
  const filterableColumns = columns.filter((c) => !c.fixed && !!c.filterText);
  // ตัวเลือกสำหรับ dropdown (combobox) ของแต่ละคอลัมน์ — ค่าที่มีจริงในข้อมูล
  const colOptions = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const c of filterableColumns) {
      const set = new Set<string>();
      for (const r of data) { const v = (c.filterText!(r) ?? "").trim(); if (v && v !== "-") set.add(v); }
      m[c.key] = Array.from(set).sort((a, b) => a.localeCompare(b, "th")).slice(0, 200);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, columns]);
  const visibleColumns = columns.filter((c) => !hidden.has(c.key));

  const [exporting, setExporting] = useState(false);
  async function exportXlsx(rows: T[]) {
    setExporting(true);
    try {
      // helper กลาง (โหลด xlsx เฉพาะตอนกด) — รูปแบบไฟล์มาตรฐานเดียวกับทั้งเว็บ
      const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
      const cols = visibleColumns.filter((c) => c.label && c.key !== "actions");
      const objRows = rows.map((r) => Object.fromEntries(cols.map((c) => [
        c.label,
        c.exportValue ? c.exportValue(r) : c.filterText ? c.filterText(r) : c.sortValue ? c.sortValue(r) : "",
      ])));
      await downloadXlsxSingle(exportName ?? "export", "export", objRows);
    } finally {
      setExporting(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const activeFilters = Object.entries(colFilters).filter(([, v]) => v.trim());
    let rows = data.filter((r) => {
      if (statusFilter !== "all" && statusOf) {
        const chip = statusFilters?.find((f) => f.key === statusFilter);
        const allowed = chip?.keys ?? [statusFilter];
        if (!allowed.includes(statusOf(r))) return false;
      }
      if (q && searchText && !searchText(r).toLowerCase().includes(q)) return false;
      for (const [key, val] of activeFilters) {
        const col = columns.find((c) => c.key === key);
        if (col && !colText(col, r).toLowerCase().includes(val.toLowerCase())) return false;
      }
      if (dateRange && !inDateRange(dateRange.valueOf(r), dateFrom, dateTo)) return false;
      return true;
    });
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col?.sortValue) {
        rows = [...rows].sort((a, b) => {
          const av = col.sortValue!(a);
          const bv = col.sortValue!(b);
          if (typeof av === "number" && typeof bv === "number") {
            return sortDir === "asc" ? av - bv : bv - av;
          }
          return sortDir === "asc"
            ? String(av).localeCompare(String(bv), "th")
            : String(bv).localeCompare(String(av), "th");
        });
      }
    }
    return rows;
  }, [data, search, statusFilter, statusFilters, statusOf, searchText, sortKey, sortDir, columns, colFilters, dateRange, dateFrom, dateTo]);

  // แจ้งชุดกรองล่าสุด (ครบทุกแถว ไม่ตัดหน้า) ให้ผู้เรียกที่ขอไว้ — ไม่ใส่ prop นี้ไม่มีผลอะไรเลย
  useEffect(() => {
    onFilteredChange?.(filtered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  // ตารางคอลัมน์น้อยพอดีจอมือถืออยู่แล้ว — สลับเป็นการ์ดเฉพาะตารางที่กว้าง (ดู MOBILE_CARD_MIN_COLS)
  const useMobileCards = mobileCards && visibleColumns.length >= MOBILE_CARD_MIN_COLS;
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  // ล้างแถวที่กางไว้ทุกครั้งที่เปลี่ยนหน้า/ตัวกรอง — ไม่งั้น key เดิมของหน้าก่อนอาจไปตรงกับแถวอื่น
  // ในหน้าใหม่โดยบังเอิญ (getRowKey เป็น id เฉพาะแถว แต่ expandedKeys ไม่รู้ว่าแถวไหนยังอยู่ในมุมมองปัจจุบัน)
  useEffect(() => {
    if (expandedKeys.size > 0) setExpandedKeys(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safePage, filtered]);

  const toggleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  };

  const urlSnapshot: TableUrlState = { search, statusFilter, sortKey, sortDir, page, dateFrom, dateTo, colFilters };
  const restoreFromUrl = useCallback((s: TableUrlState) => {
    setSearch(s.search);
    setStatusFilter(s.statusFilter);
    setSortKey(s.sortKey);
    setSortDir(s.sortDir);
    setPage(s.page);
    setDateFrom(s.dateFrom);
    setDateTo(s.dateTo);
    setColFilters(s.colFilters);
  }, []);

  return (
    // nx-dt: ในแอป (.nxs) หัวตาราง/เส้น/ขนาดอักษรเป็นแบบธีม nx (กฎใน styles/nx-shell.css) — สีมาจาก token ที่ .nxs ตั้งใหม่แล้ว
    <div className="nx-dt space-y-4">
      {/* useSearchParams ต้องมี Suspense ครอบ ไม่งั้น next build ล้มในหน้าที่ยัง prerender ได้
          ครอบไว้ที่นี่ทีเดียว หน้าที่เรียก DataTable จึงไม่ต้องรู้เรื่องนี้ */}
      {urlState && (
        <Suspense fallback={null}>
          <DataTableUrlSync ns={tableId} state={urlSnapshot} onRestore={restoreFromUrl} defaultStatusFilter={defaultStatusFilter} />
        </Suspense>
      )}
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusFilters?.map((f) => (
            <button
              key={f.key}
              onClick={() => { setStatusFilter(f.key); setPage(1); }}
              className={cn(
                // py-1.5 (~35px รวม line-height) ขาดเกณฑ์ 44px มือถือ — บังคับขั้นต่ำเฉพาะจอแคบ
                "flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium tracking-tight transition-colors sm:min-h-0",
                statusFilter === f.key ? "neb-pill-active" : "neb-pill"
              )}
            >
              {f.label}
              <span className={cn(
                "rounded-md px-1.5 py-0.5 text-xs tabular-nums",
                statusFilter === f.key ? "bg-primary/20" : "bg-muted"
              )}>
                {f.count}
              </span>
            </button>
          ))}
        </div>

        {/* จอแคบ: ช่องค้นหา + ตัวกรอง + Export + ปุ่มเพิ่ม เรียงแถวเดียวจนล้นขอบขวา
            ปุ่มท้ายแถวถูกตัดหายโดยไม่มีแถบเลื่อนให้เห็น — ให้ตกบรรทัดได้ และช่องค้นหายืดเต็มแถวบนมือถือ */}
        <div className="flex flex-wrap items-center gap-2">
          {searchText && (
            <div className="relative w-full sm:w-auto">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder={searchPlaceholder}
                // h-9 (36px) ขาดเกณฑ์ 44px มือถือ (DESIGN.md §6) — ขยายเฉพาะจอแคบ จอใหญ่คงเดิม
                className="h-11 w-full rounded-xl border border-border bg-card/50 pl-9 pr-4 text-xs text-foreground placeholder:text-muted-foreground backdrop-blur-sm transition-colors focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15 sm:h-9 sm:w-56"
              />
            </div>
          )}
          {(filterableColumns.length > 0 || dateRange) && (
            <button
              onClick={() => setShowFilters((s) => !s)}
              className={cn("flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors sm:h-9",
                showFilters ? "neb-pill-active" : "neb-toolbar-btn")}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> ตัวกรอง
            </button>
          )}
          {exportName && (
            <button
              onClick={() => exportXlsx(filtered)}
              disabled={exporting}
              className="neb-toolbar-btn flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors disabled:opacity-60 sm:h-9"
            >
              <Download className="h-3.5 w-3.5" /> {exporting ? "กำลังส่งออก..." : "Export"}
            </button>
          )}
          {/* ปุ่มสลับมุมมอง — จาก views (ใหม่) หรือ cardView (เดิม) */}
          {views && views.length > 0 ? (
            <div className="flex items-center gap-0.5 rounded-xl border border-border bg-card/50 p-0.5">
              <button onClick={() => changeView("table")} title="มุมมองตาราง"
                className={cn("flex h-11 w-11 items-center justify-center rounded-lg transition-colors sm:h-8 sm:w-8",
                  viewMode === "table" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>
                <Table2 className="h-3.5 w-3.5" />
              </button>
              {views.map((v) => (
                <button key={v.key} onClick={() => changeView(v.key)} title={v.label}
                  className={cn("flex h-11 w-11 items-center justify-center rounded-lg transition-colors sm:h-8 sm:w-8",
                    viewMode === v.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}>
                  {v.icon}
                </button>
              ))}
            </div>
          ) : null}
          {/* ปุ่มเรียง — เฉพาะมุมมอง view (ตารางเรียงจากหัวคอลัมน์อยู่แล้ว) */}
          {views && viewMode !== "table" && sortableColumns.length > 0 && (
            <div ref={sortWrapRef} className="relative">
              <button onClick={() => { setSortPos(placeMenu(sortWrapRef.current, SORT_MENU_W)); setShowSortMenu((s) => !s); }}
                aria-haspopup="menu" aria-expanded={showSortMenu}
                className="neb-toolbar-btn flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors sm:h-9">
                <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                เรียง: {sortKey ? (columns.find((c) => c.key === sortKey)?.label ?? "—") : "รหัสอุปกรณ์"}
                {sortKey && (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
              </button>
              {showSortMenu && sortPos && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowSortMenu(false)} />
                  {/* position:fixed คำนวณจริงจาก placeMenu() — ดูคอมเมนต์เต็มที่ประกาศฟังก์ชันด้านบน
                      ว่าทำไมเลิกใช้ absolute left-0/right-0 (ยึดกับตำแหน่งปุ่มในหน้า ไม่ใช่พื้นที่ว่างจริง) */}
                  <div
                    style={{ top: sortPos.top, left: sortPos.left, width: sortPos.width }}
                    className="surface-menu fixed z-50 max-h-72 overflow-y-auto rounded-xl p-1.5 shadow-xl"
                  >
                    {sortableColumns.map((c) => (
                      <button key={c.key} onClick={() => { toggleSort(c.key); setShowSortMenu(false); }}
                        className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-foreground/[0.05]",
                          sortKey === c.key ? "text-primary" : "text-foreground")}>
                        {c.label}
                        {sortKey === c.key && (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          <div ref={colWrapRef} className="relative">
            <button
              onClick={() => { setColPos(placeMenu(colWrapRef.current, COL_MENU_W)); setShowColMenu((s) => !s); }}
              aria-haspopup="menu" aria-expanded={showColMenu}
              className="neb-toolbar-btn flex h-11 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors sm:h-9"
            >
              <Columns3 className="h-3.5 w-3.5" /> คอลัมน์
            </button>
            {showColMenu && colPos && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowColMenu(false)} />
                {/* position:fixed คำนวณจริงจาก placeMenu() — ดูคอมเมนต์เต็มที่ประกาศฟังก์ชันด้านบน */}
                <div
                  style={{ top: colPos.top, left: colPos.left, width: colPos.width }}
                  className="surface-menu fixed z-50 max-h-72 overflow-y-auto rounded-xl p-1.5 shadow-xl"
                >
                  {columns.filter((c) => !c.fixed && c.label).map((c) => (
                    <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-foreground/[0.05]">
                      <input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} />
                      {c.label}
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
          {toolbar}
        </div>
      </div>

      {/* Per-column filters + ช่วงวันที่ */}
      {showFilters && (filterableColumns.length > 0 || dateRange) && (
        <div className="surface relative z-30 flex flex-wrap gap-2 rounded-xl p-3">
          {dateRange && (
            <div className="flex flex-col gap-1">
              <span className="px-1 text-xs text-muted-foreground">{dateRange.label}</span>
              {/* DatePicker 2 ตัวไม่ตั้ง width (w-full ตามค่าเริ่มต้น) ในแถวไม่มี wrap —
                  ล้นขอบจอ 320px ได้ (ใช้ร่วมกันทุกตารางในระบบที่มี dateRange filter) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <DatePicker value={dateFrom} onChange={(v) => { setDateFrom(v); setPage(1); }} max={dateTo || undefined} />
                <span className="text-xs text-muted-foreground">–</span>
                <DatePicker value={dateTo} onChange={(v) => { setDateTo(v); setPage(1); }} min={dateFrom || undefined} />
              </div>
            </div>
          )}
          {filterableColumns.filter((c) => !hidden.has(c.key)).map((c) => (
            <div key={c.key} className="flex flex-col gap-1">
              <span className="px-1 text-xs text-muted-foreground">{c.label}</span>
              {/* เดิม w-40 (160px) แคบไป ตัวเลือกที่เป็นข้อความยาว (ชื่อโปรแกรม/ชื่อแผนกรวมกันหลายแผนก
                  เช่น "บัญชี, จัดซื้อ, IT") ถูก truncate จนอ่านไม่ออกทั้ง trigger และรายการในแผง (แผงเปิดกว้าง
                  เท่า trigger เป๊ะ — ดู Combobox: "absolute ... w-full") ผู้ใช้แจ้งจริงที่ /software/register */}
              <div className="w-56">
                <Combobox
                  value={colFilters[c.key] ?? ""}
                  onChange={(v) => { setColFilters((s) => ({ ...s, [c.key]: v })); setPage(1); }}
                  options={colOptions[c.key] ?? []}
                  allowCreate={false}
                  placeholder="เลือกหรือพิมพ์..."
                />
              </div>
            </div>
          ))}
          {(Object.values(colFilters).some((v) => v.trim()) || dateFrom || dateTo) && (
            <button
              onClick={() => { setColFilters({}); setDateFrom(""); setDateTo(""); }}
              className="self-end text-xs text-muted-foreground hover:text-foreground"
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>
      )}

      {/* Bulk action bar */}
      {selectable && selected.size > 0 && bulkActions && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-2.5">
          <span className="text-xs font-medium text-primary">เลือก {selected.size} รายการ</span>
          {/* เช็กบ็อกซ์หัวตารางเลือกได้แค่แถวในหน้าปัจจุบัน — งานที่ต้องสั่งทีเดียวทั้งชุด
              (เช่น พิมพ์สติ๊กเกอร์ทั้งหมวด) จะต้องไล่กดทีละหน้า จึงมีทางลัดนี้ให้ */}
          {filtered.length > selected.size && (
            <button
              type="button"
              onClick={() => setSelected(new Set(filtered.map(getRowKey)))}
              className="text-xs font-medium text-primary underline-offset-2 hover:underline"
            >
              เลือกทั้งหมด {filtered.length} รายการที่กรองอยู่
            </button>
          )}
          {bulkActions(data.filter((r) => selected.has(getRowKey(r))), () => setSelected(new Set()))}
          <button onClick={() => setSelected(new Set())} className="ml-auto text-xs text-muted-foreground hover:text-foreground">ยกเลิกเลือก</button>
        </div>
      )}

      {/* Empty state */}
      {filtered.length === 0 && (
        <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <span style={{ filter: "drop-shadow(0 0 14px hsl(var(--primary) / 0.5))" }}>
            {emptyIcon ?? <Inbox className="h-10 w-10 text-primary/35" />}
          </span>
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        </Card>
      )}

      {/* Custom views (row / card) */}
      {filtered.length > 0 && viewMode !== "table" && views && (() => {
        const view = views.find((v) => v.key === viewMode);
        if (!view) return null;
        const ctx: ViewCtx<T> = {
          visibleKeys: new Set(visibleColumns.map((c) => c.key)),
          selected,
          toggle: (key) => setSelected((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; }),
          toggleAll: (rows) => setSelected((prev) => {
            const all = rows.length > 0 && rows.every((r) => prev.has(getRowKey(r)));
            const n = new Set(prev);
            rows.forEach((r) => all ? n.delete(getRowKey(r)) : n.add(getRowKey(r)));
            return n;
          }),
          allSelected: (rows) => rows.length > 0 && rows.every((r) => selected.has(getRowKey(r))),
          sortKey,
          sortDir,
          toggleSort,
        };
        return (
          <div className="space-y-4">
            {view.render(paginated, ctx)}
            {/* ปุ่มเลขหน้าไม่มี wrap/scroll เดิม — ปุ่ม 9-11 ปุ่ม (« ‹ 1…N › ») กว้างรวม ~350px+
                แคบกว่าจอ 320-375px ไม่ได้ ต้องล้นแน่ ๆ จึงให้แถวนี้ตกบรรทัดได้ และให้ตัว
                Pagination เองมี overflow-x-auto กันไว้อีกชั้นถ้ายังไม่พอ (หน้าเยอะ) */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3">
                <p className="text-xs text-muted-foreground">
                  แสดง {Math.min((safePage - 1) * perPage + 1, filtered.length)}–{Math.min(safePage * perPage, filtered.length)} จาก {filtered.length} รายการ
                </p>
                <div className="max-w-full overflow-x-auto scroll-fade-x" tabIndex={0} aria-label="เลขหน้า — เลื่อนดูเพิ่มได้">
                  <Pagination page={safePage} totalPages={totalPages} onPage={setPage} />
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Table */}
      {filtered.length > 0 && viewMode === "table" && (
        <Card className="hairline-top overflow-hidden">
          {/* มือถือ (<sm) + ตารางตั้งแต่ MOBILE_CARD_MIN_COLS คอลัมน์ → แสดงแถวละการ์ดแทนตารางที่ต้องปัดข้าง
              (audit มือถือ 2569-09-26 ที่จอ 360px: 41 หน้าเป็นตารางกว้าง 760px ต้องปัดอ่านทีละคอลัมน์)
              สลับด้วย CSS ล้วน (sm:hidden / hidden sm:block) ไม่ใช้ JS วัดจอ — render แรกตรงกับ SSR เสมอ
              [&_*]:!min-w-0 ในช่องการ์ด: คอลัมน์หลายตารางตั้ง min-w ไว้สำหรับตาราง (เช่น ชื่อสัญญา min-w-[12rem])
              ซึ่งกว้างกว่าช่องค่าของการ์ดบนจอ 360px → ล้นขอบการ์ด จึงยกเลิก min-width เฉพาะในการ์ด */}
          {useMobileCards && (
            <ul className="divide-y divide-border sm:hidden">
              {paginated.map((row) => {
                const rowKey = getRowKey(row);
                const expanded = expandedContent != null && expandedKeys.has(rowKey);
                const panelId = `dt-mexpand-${String(rowKey).replace(/[^a-zA-Z0-9_-]/g, "")}`;
                const [titleCol, ...restCols] = visibleColumns;
                const labelled = restCols.filter((c) => c.label);
                const unlabelled = restCols.filter((c) => !c.label);
                return (
                  <li
                    key={rowKey}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("button,a,input,select,textarea,label,[role=dialog],[data-no-row-click]")) return;
                      onRowClick?.(row);
                    }}
                    className={cn("space-y-2 px-4 py-3", onRowClick && "cursor-pointer active:bg-primary/[0.06]", selected.has(rowKey) && "bg-primary/[0.08]")}
                  >
                    <div className="flex items-start gap-2">
                      <div className="tap-links min-w-0 flex-1 text-sm font-medium [&_*]:max-w-full [&_*]:!min-w-0">{titleCol.render(row)}</div>
                      {expandedContent && (
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={panelId}
                          aria-label={expanded ? "ซ่อนรายละเอียดเพิ่มเติม" : "ดูรายละเอียดเพิ่มเติม"}
                          onClick={() => setExpandedKeys((prev) => { const next = new Set(prev); if (next.has(rowKey)) next.delete(rowKey); else next.add(rowKey); return next; })}
                          className="-my-2 flex h-11 w-11 shrink-0 items-center justify-center rounded text-muted-foreground"
                        >
                          <ChevronRight className={cn("h-4 w-4 transition-transform", expanded && "rotate-90")} aria-hidden="true" />
                        </button>
                      )}
                      {selectable && (
                        <label className="-my-2 -mr-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
                          <input type="checkbox" aria-label={`เลือกแถว ${rowKey}`} checked={selected.has(rowKey)}
                            onChange={(e) => { const next = new Set(selected); if (e.target.checked) next.add(rowKey); else next.delete(rowKey); setSelected(next); }} />
                        </label>
                      )}
                    </div>
                    {labelled.length > 0 && (
                      <dl className="grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                        {labelled.map((col) => (
                          <Fragment key={col.key}>
                            {/* แถวที่ค่ามีลิงก์: สูง 44px + ลิงก์ได้พื้นที่กด 44px (tap-links) — เดิมแถวห่างกันแค่ ~26px
                                ลิงก์เล็กกดยาก และขยายแผ่นกดอย่างเดียวจะทับลิงก์แถวข้าง ๆ · แถวที่ไม่มีลิงก์ยังเตี้ยเท่าเดิม */}
                            <dt className="text-xs text-muted-foreground [&:has(+dd_a)]:self-center">{col.label}</dt>
                            <dd className="tap-links min-w-0 break-words [&:has(a)]:flex [&:has(a)]:flex-wrap [&:has(a)]:min-h-11 [&:has(a)]:items-center [&_*]:max-w-full [&_*]:!min-w-0">{col.render(row)}</dd>
                          </Fragment>
                        ))}
                      </dl>
                    )}
                    {unlabelled.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {/* ปุ่มดำเนินการของตารางมักเป็นแถว flex ที่ไม่ wrap — บนการ์ดแคบต้องตกบรรทัดได้ ไม่งั้นปุ่มแรก
                            ถูกดันพ้นขอบการ์ด (เจอจริงที่ /stock: ปุ่ม "เบิก" หลุดขอบซ้าย) */}
                        {unlabelled.map((col) => <div key={col.key} className="min-w-0 max-w-full [&_*]:!min-w-0 [&_.flex]:flex-wrap [&_.justify-end]:justify-start">{col.render(row)}</div>)}
                      </div>
                    )}
                    {expanded && (
                      <div id={panelId} role="region" className="rounded-lg bg-muted/30 p-3">{expandedContent!(row)}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <div className={cn("overflow-x-auto scroll-fade-x", useMobileCards && "hidden sm:block")} tabIndex={0} aria-label="ตารางข้อมูล — เลื่อนดูคอลัมน์เพิ่มได้">
            {/* w-full อย่างเดียวทำให้ตารางถูกบีบตามจอ พอคอลัมน์เยอะบนมือถือข้อความจะตัดเป็น
                บรรทัดละคำจนอ่านไม่ออก — ตารางที่คอลัมน์เยอะจึงตรึงความกว้างขั้นต่ำแล้วเลื่อนแนวนอนแทน
                (ตารางคอลัมน์น้อยยังพอดีจอ ไม่ต้องตรึง จะได้ไม่มีแถบเลื่อนเกินจำเป็น) */}
            <table className={cn("w-full text-sm", visibleColumns.length + (expandedContent ? 1 : 0) >= 5 && "min-w-[760px]")}>
              <thead>
                <tr className="border-b border-primary/15 bg-gradient-to-b from-primary/[0.07] to-transparent">
                  {/* คอลัมน์ว่างสำหรับปุ่มกางแถว — ต้องมีที่นี่ด้วย ไม่งั้นหัวตารางเลื่อนไปทับผิดคอลัมน์ */}
                  {expandedContent && <th className="w-11 px-1 py-3" aria-hidden="true" />}
                  {selectable && (
                    <th className="w-11 px-1 py-3">
                      {/* label ครอบ checkbox ให้พื้นที่แตะ 44px จริง — checkbox ดิบเดิมแค่ ~15px
                          (DESIGN.md §6 / audit มือถือ 2569-08-22) */}
                      <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                        <input type="checkbox"
                          aria-label="เลือกทุกแถวในหน้านี้"
                          checked={paginated.length > 0 && paginated.every((r) => selected.has(getRowKey(r)))}
                          onChange={(e) => {
                            const next = new Set(selected);
                            paginated.forEach((r) => e.target.checked ? next.add(getRowKey(r)) : next.delete(getRowKey(r)));
                            setSelected(next);
                          }} />
                      </label>
                    </th>
                  )}
                  {visibleColumns.map((col) => (
                    <th
                      key={col.key}
                      aria-sort={col.sortable ? (sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : "none") : undefined}
                      className={cn(
                        "px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground",
                        col.thClassName
                      )}
                    >
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          title={
                            sortKey === col.key
                              ? sortDir === "asc" ? `${col.label} — เรียงน้อย→มาก (คลิกเพื่อสลับ)` : `${col.label} — เรียงมาก→น้อย (คลิกเพื่อสลับ)`
                              : `เรียงตาม ${col.label}`
                          }
                          className={cn(
                            // ปุ่มเรียงลำดับต้อง "ดูเหมือนกดได้" — เดิมลูกศรจาง 20% บนตัวอักษรจางอยู่แล้ว จนผู้ใช้ไม่รู้ว่าคลิกได้
                            // w-full + justify-end (คอลัมน์ text-right) จำเป็น: ปุ่มนี้เป็น flex = กล่อง block
                            // text-align ของ <th> ไม่มีผลกับกล่อง block เลย (มีผลแค่ inline) ถ้าไม่ทำแบบนี้
                            // หัวคอลัมน์ตัวเลข (จำนวน/มูลค่า ฯลฯ) จะค้างชิดซ้ายแม้ thClassName สั่ง text-right ไว้แล้ว
                            // ทำให้ตัวเลขในแถวข้อมูล (จัดชิดขวาถูกต้องเพราะเป็น span แบบ inline) ดูเหมือนไม่ตรงคอลัมน์กับหัวตาราง
                            // min-h-[24px] เดิมไม่มี mobile bump เหมือนตัวควบคุมอื่นในไฟล์นี้ (search/filter/export/checkbox
                            // ด้านบนได้ sm:min-h-0/h-9 กันหมดแล้ว) หัวคอลัมน์เรียงลำดับเลยเหลือ 24px สูงตลอดแม้จอมือถือ
                            // ต่ำกว่าเกณฑ์ 44px (DESIGN.md §6 / audit มือถือ 2569-08-24)
                            "group -mx-1.5 flex w-full min-h-11 items-center gap-1 rounded px-1.5 uppercase tracking-wider sm:min-h-[24px]",
                            "transition-colors hover:bg-foreground/[0.06] hover:text-foreground",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                            sortKey === col.key && "text-foreground",
                            col.thClassName?.includes("text-right") && "justify-end"
                          )}
                        >
                          {col.label}
                          {sortKey === col.key ? (
                            sortDir === "asc"
                              ? <ChevronUp className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                              : <ChevronDown className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                          ) : (
                            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-45 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                          )}
                        </button>
                      ) : (
                        <div className={cn("flex items-center gap-1", col.thClassName?.includes("text-right") && "justify-end")}>{col.label}</div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((row) => {
                  const rowKey = getRowKey(row);
                  const expanded = expandedContent != null && expandedKeys.has(rowKey);
                  const panelId = `dt-expand-${String(rowKey).replace(/[^a-zA-Z0-9_-]/g, "")}`;
                  const colSpan = visibleColumns.length + (selectable ? 1 : 0) + (expandedContent ? 1 : 0);
                  return (
                  <Fragment key={rowKey}>
                  <tr
                    onClick={(e) => {
                      // อย่าให้ปุ่ม/อินพุตในแถว (เช่น เบิก/คืน) ทำให้เด้งไปหน้ารายละเอียด
                      if ((e.target as HTMLElement).closest("button,a,input,select,textarea,label,[role=dialog],[data-no-row-click]")) return;
                      onRowClick?.(row);
                    }}
                    className={cn(
                      "group transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]",
                      onRowClick && "cursor-pointer",
                      selected.has(rowKey) && "bg-primary/[0.08]"
                    )}
                  >
                    {expandedContent && (
                      <td className="w-11 px-1 py-3" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          id={`${panelId}-trigger`}
                          aria-expanded={expanded}
                          aria-controls={panelId}
                          aria-label={expanded ? "ซ่อนรายละเอียดเพิ่มเติม" : "ดูรายละเอียดเพิ่มเติม"}
                          onClick={() => {
                            setExpandedKeys((prev) => {
                              const next = new Set(prev);
                              next.has(rowKey) ? next.delete(rowKey) : next.add(rowKey);
                              return next;
                            });
                          }}
                          className="flex h-11 w-11 items-center justify-center rounded text-muted-foreground transition-transform hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        >
                          <ChevronRight className={cn("h-4 w-4 transition-transform", expanded && "rotate-90")} aria-hidden="true" />
                        </button>
                      </td>
                    )}
                    {selectable && (
                      <td className="w-11 px-1 py-3" onClick={(e) => e.stopPropagation()}>
                        <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                          <input type="checkbox"
                            aria-label={`เลือกแถว ${rowKey}`}
                            checked={selected.has(rowKey)}
                            onChange={(e) => {
                              const next = new Set(selected);
                              e.target.checked ? next.add(rowKey) : next.delete(rowKey);
                              setSelected(next);
                            }} />
                        </label>
                      </td>
                    )}
                    {visibleColumns.map((col) => (
                      <td key={col.key} className={cn("px-4 py-3", col.className)}>
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                  {/* แถวพาเนล — เรนเดอร์เฉพาะตอนกาง (ลิงก์/ปุ่มข้างในต้องไม่ค้างอยู่ใน tab order ตอนหุบ)
                      ไม่มี onClick/hover เหมือนแถวข้อมูล และ colSpan คำนวณสดจากคอลัมน์ที่มองเห็นจริง
                      (ผู้ใช้ซ่อนคอลัมน์ได้จากเมนู "คอลัมน์" — ห้าม hardcode ตัวเลข) */}
                  {expanded && (
                    <tr id={panelId} role="region" aria-labelledby={`${panelId}-trigger`} className="bg-muted/30">
                      <td colSpan={colSpan} className="px-4 py-3">
                        {/* sticky ปักพาเนลไว้ที่ขอบซ้ายของกล่องเลื่อนแนวนอน (ไม่ใช่ขอบซ้ายของตารางที่กว้าง
                            กว่าจอ) แล้วจำกัดความกว้างสูงสุดไว้ใกล้เคียงความกว้างจอจริง กันพาเนลยืดยาวตาม
                            ตารางจนต้องเลื่อนอ่านซ้ำ (2rem/3rem ≈ ช่องไฟซ้าย-ขวาของ PageShell ที่ p-4/p-6) */}
                        <div className="sticky left-0 max-w-[calc(100vw-2rem)] sm:max-w-[calc(100vw-3rem)]">
                          {expandedContent!(row)}
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination — ปุ่มเลขหน้าไม่มี wrap/scroll เดิม ล้นขอบจอ 320-375px แน่นอน (ดูคอมเมนต์จุดเดียวกันด้านบน) */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
              <p className="text-xs text-muted-foreground">
                แสดง {Math.min((safePage - 1) * perPage + 1, filtered.length)}–{Math.min(safePage * perPage, filtered.length)} จาก {filtered.length} รายการ
              </p>
              <div className="max-w-full overflow-x-auto">
                <Pagination page={safePage} totalPages={totalPages} onPage={setPage} />
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

/** Windowed page list: 1 … (p-1) p (p+1) … N */
function pageWindow(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let p = start; p <= end; p++) out.push(p);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}

export function Pagination({
  page, totalPages, onPage,
}: { page: number; totalPages: number; onPage: (p: number) => void }) {
  // เดิม h-7/min-w-7 (28px) ต่ำกว่าเป้ากดขั้นต่ำ 44px บนมือถือ (DESIGN.md §6 / audit 2569-08-22)
  // ปุ่มความสูงเท่า 44px แต่ตัวเลขในปุ่มยังเล็กเท่าเดิม (px-2 text-xs) กันไม่ให้แถวเลขหน้ากว้างเกินจำเป็น
  const btn = "flex h-11 min-w-11 items-center justify-center rounded-lg px-2 text-xs transition-colors disabled:opacity-30";
  return (
    <div className="flex items-center gap-1">
      <button onClick={() => onPage(1)} disabled={page === 1} className={cn(btn, "text-muted-foreground hover:bg-foreground/[0.06]")} title="หน้าแรก">«</button>
      <button onClick={() => onPage(Math.max(1, page - 1))} disabled={page === 1} className={cn(btn, "text-muted-foreground hover:bg-foreground/[0.06]")}>‹</button>
      {pageWindow(page, totalPages).map((p, i) =>
        p === "…" ? (
          <span key={`e${i}`} className="px-1 text-xs text-muted-foreground">…</span>
        ) : (
          <button
            key={p}
            onClick={() => onPage(p)}
            // 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): ปุ่มหน้าปัจจุบันเปลี่ยนจากไล่เฉด
            // +เรืองแสงเป็นพื้นทึบจาง+ring บอกตำแหน่งชัดพอโดยไม่ต้องเรืองแสง — dark: คงของเดิมทุกจุด
            className={cn(btn, page === p
              ? "bg-primary/15 text-primary ring-1 ring-primary/40 dark:bg-transparent dark:bg-gradient-to-r dark:from-primary/25 dark:to-violet/15 dark:shadow-[0_0_14px_-4px_hsl(var(--primary)/0.7)]"
              : "text-muted-foreground hover:bg-foreground/[0.06]")}
          >
            {p}
          </button>
        )
      )}
      <button onClick={() => onPage(Math.min(totalPages, page + 1))} disabled={page === totalPages} className={cn(btn, "text-muted-foreground hover:bg-foreground/[0.06]")}>›</button>
      <button onClick={() => onPage(totalPages)} disabled={page === totalPages} className={cn(btn, "text-muted-foreground hover:bg-foreground/[0.06]")} title="หน้าสุดท้าย">»</button>
    </div>
  );
}
