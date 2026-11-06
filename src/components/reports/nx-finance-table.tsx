"use client";

import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Columns3, Search, SlidersHorizontal } from "lucide-react";
import { inDateRange } from "@/lib/utils/date-range";
import { DataTableUrlSync } from "@/components/ui/data-table-url-sync";
import type { TableUrlState } from "@/lib/utils/table-url-state";

/**
 * ตารางของรายงานการเงินในธีม nx (nxrt-tbl) — ทำงานเท่ากับ <DataTable> เดิมที่หน้าเหล่านี้ใช้:
 * ค้นหา · กรองสถานะ · กรองรายคอลัมน์ · ช่วงวันที่ · ซ่อน/แสดงคอลัมน์ (จำใน localStorage คีย์เดิม `cols:<tableId>`) ·
 * เรียงจากหัวคอลัมน์ · แบ่งหน้า · เก็บสถานะใน URL (DataTableUrlSync ตัวเดิม param ชุดเดิม) · แจ้งชุดหลังกรองให้หน้าทำ export
 *
 * prop ที่อยู่ใน deps ของ `filtered` (data, columns, searchText, statusOf, dateRange) ต้องมี reference นิ่ง
 * (ค่าคงที่ระดับโมดูล หรือ useMemo/useCallback) — ไม่งั้น onFilteredChange → setState ของหน้า → วนไม่จบ
 * เหมือนบั๊กของ DataTable ที่ /reports/acquisitions เคยเจอ
 */
export type FinCol<T> = {
  key: string;
  label: string;
  /** มี = กดหัวคอลัมน์เรียงได้ */
  sortValue?: (row: T) => string | number;
  /** มี = กรองรายคอลัมน์ได้ (แผง "ตัวกรอง") */
  filterText?: (row: T) => string;
  /** ซ่อนไม่ได้ และไม่อยู่ในแผงตัวกรอง */
  fixed?: boolean;
  defaultHidden?: boolean;
  /** "r" = ตัวเลขชิดขวา · "nw" = ไม่ตัดบรรทัด */
  cls?: "r" | "nw";
  /** ค่าว่าง — จอแคบซ่อนช่องนี้ของการ์ด */
  isNil?: (row: T) => boolean;
  render: (row: T) => ReactNode;
};

const NO_COLS: ReadonlySet<string> = new Set();

export function NxFinanceTable<T>({
  data, columns, getRowKey, searchText, searchPlaceholder = "ค้นหา…", searchLabel = "ค้นหาในตาราง",
  statusOf, statusValue, onStatusChange, onRowClick, rowLabel, emptyText = "ไม่พบข้อมูล",
  perPage = 25, tableId, urlState, onFilteredChange, dateRange,
}: {
  data: T[];
  columns: FinCol<T>[];
  getRowKey: (row: T) => string | number;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  searchLabel?: string;
  /** สถานะของแถว คู่กับ statusValue/onStatusChange — ชิ้นสรุปของหน้าเป็นตัวกดกรอง ("all" = ไม่กรอง) */
  statusOf?: (row: T) => string;
  statusValue?: string;
  onStatusChange?: (s: string) => void;
  onRowClick?: (row: T) => void;
  /** aria-label ของแถวที่กดได้ */
  rowLabel?: (row: T) => string;
  emptyText?: string;
  perPage?: number;
  tableId: string;
  urlState?: boolean;
  onFilteredChange?: (rows: T[]) => void;
  dateRange?: { key: string; label: string; valueOf: (row: T) => Date | string | null };
}) {
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [hiddenCols, setHiddenCols] = useState<ReadonlySet<string>>(NO_COLS);
  const [panel, setPanel] = useState<"filters" | "cols" | null>(null);
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const statusFilter = statusValue ?? "all";
  // หน้าเปลี่ยนตัวกรองสถานะ (กดชิ้นสรุป) → กลับหน้า 1 เหมือนชิปของตารางเดิม · ตอนกู้ค่าจาก URL ไม่รีเซ็ต (ดู restoreFromUrl)
  const [seenStatus, setSeenStatus] = useState(statusFilter);
  if (seenStatus !== statusFilter) { setSeenStatus(statusFilter); setPage(1); }

  // คอลัมน์ที่ซ่อน: ค่าที่จำไว้ในเครื่อง ไม่มีค่อยใช้ defaultHidden — อ่านหลัง mount เพื่อให้ render แรกตรงกับ SSR
  useEffect(() => {
    let loaded = false;
    try {
      const raw = localStorage.getItem(`cols:${tableId}`);
      if (raw) { setHiddenCols(new Set(JSON.parse(raw) as string[])); loaded = true; }
    } catch { /* อ่านไม่ได้ = ใช้ค่าเริ่มต้น */ }
    if (!loaded) {
      const def = columns.filter((c) => c.defaultHidden).map((c) => c.key);
      if (def.length) setHiddenCols(new Set(def));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  function toggleCol(key: string) {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { localStorage.setItem(`cols:${tableId}`, JSON.stringify([...next])); } catch { /* จำไม่ได้ก็ยังใช้งานได้ */ }
      return next;
    });
  }

  const visibleColumns = columns.filter((c) => !hiddenCols.has(c.key));
  const sortableColumns = columns.filter((c) => c.sortValue);
  // เฉพาะคอลัมน์ที่มี filterText (sortValue อย่างเดียว เช่น วันที่เป็น epoch กรองแล้วเพี้ยน)
  const filterableColumns = columns.filter((c) => !c.fixed && !!c.filterText);
  const colOptions = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const c of columns) {
      if (c.fixed || !c.filterText) continue;
      const set = new Set<string>();
      for (const r of data) { const v = (c.filterText(r) ?? "").trim(); if (v && v !== "-") set.add(v); }
      m[c.key] = Array.from(set).sort((a, b) => a.localeCompare(b, "th")).slice(0, 200);
    }
    return m;
  }, [data, columns]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const activeFilters = Object.entries(colFilters).filter(([, v]) => v.trim());
    let rows = data.filter((r) => {
      if (statusFilter !== "all" && statusOf && statusOf(r) !== statusFilter) return false;
      if (q && searchText && !searchText(r).toLowerCase().includes(q)) return false;
      for (const [key, val] of activeFilters) {
        const col = columns.find((c) => c.key === key);
        if (!col) continue;
        const text = col.filterText ? col.filterText(r) : col.sortValue ? String(col.sortValue(r)) : "";
        if (!text.toLowerCase().includes(val.toLowerCase())) return false;
      }
      if (dateRange && !inDateRange(dateRange.valueOf(r), dateFrom, dateTo)) return false;
      return true;
    });
    const col = sortKey ? columns.find((c) => c.key === sortKey) : undefined;
    if (col?.sortValue) {
      const sv = col.sortValue;
      rows = [...rows].sort((a, b) => {
        const av = sv(a), bv = sv(b);
        if (typeof av === "number" && typeof bv === "number") return sortDir === "asc" ? av - bv : bv - av;
        return sortDir === "asc" ? String(av).localeCompare(String(bv), "th") : String(bv).localeCompare(String(av), "th");
      });
    }
    return rows;
  }, [data, search, statusFilter, statusOf, searchText, sortKey, sortDir, columns, colFilters, dateRange, dateFrom, dateTo]);

  // แจ้งชุดหลังกรองทั้งหมด (ไม่ตัดหน้า) ให้หน้าที่ขอไว้ — Export ต้องตรงกับที่เห็น
  useEffect(() => {
    onFilteredChange?.(filtered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  }

  const urlSnapshot: TableUrlState = { search, statusFilter, sortKey, sortDir, page, dateFrom, dateTo, colFilters };
  const restoreFromUrl = useCallback((s: TableUrlState) => {
    setSearch(s.search);
    onStatusChange?.(s.statusFilter);
    if (onStatusChange) setSeenStatus(s.statusFilter);
    setSortKey(s.sortKey);
    setSortDir(s.sortDir);
    setPage(s.page);
    setDateFrom(s.dateFrom);
    setDateTo(s.dateTo);
    setColFilters(s.colFilters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeFilterCount = Object.values(colFilters).filter((v) => v.trim()).length + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0);
  const hasFilterPanel = filterableColumns.length > 0 || !!dateRange;
  const first = (safePage - 1) * perPage;

  return (
    <section className="nx-card nx-still nxrt-tblc">
      {urlState && (
        <Suspense fallback={null}>
          <DataTableUrlSync ns={tableId} state={urlSnapshot} onRestore={restoreFromUrl} />
        </Suspense>
      )}
      <div className="nxrt-tools">
        {searchText && (
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={searchPlaceholder} aria-label={searchLabel} />
          </label>
        )}
        <div className="nxfn-tools">
          {sortableColumns.length > 0 && (
            <Select className="nxdm-in" aria-label="เรียงตาม" value={sortKey ? `${sortKey}|${sortDir}` : ""}
              onChange={(e) => {
                const [key, dir] = e.target.value.split("|");
                setSortKey(key || null); setSortDir(dir === "desc" ? "desc" : "asc"); setPage(1);
              }}>
              <option value="">เรียง: ลำดับเดิม</option>
              {sortableColumns.flatMap((c) => [
                <option key={`${c.key}|asc`} value={`${c.key}|asc`}>{c.label} ↑</option>,
                <option key={`${c.key}|desc`} value={`${c.key}|desc`}>{c.label} ↓</option>,
              ])}
            </Select>
          )}
          {hasFilterPanel && (
            <button type="button" className="nxr-btn" aria-expanded={panel === "filters"} onClick={() => setPanel(panel === "filters" ? null : "filters")}>
              <SlidersHorizontal aria-hidden="true" />ตัวกรอง{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </button>
          )}
          <button type="button" className="nxr-btn" aria-expanded={panel === "cols"} onClick={() => setPanel(panel === "cols" ? null : "cols")}>
            <Columns3 aria-hidden="true" />คอลัมน์
          </button>
        </div>
      </div>

      {panel === "filters" && hasFilterPanel && (
        <div className="nxfn-panel">
          {dateRange && (
            <div className="nxfn-fld dates">
              <span>{dateRange.label}</span>
              <div className="nxfn-dates">
                <DatePicker className="nxdm-in" aria-label={`${dateRange.label} ตั้งแต่`} value={dateFrom} onChange={(nv: string) => { setDateFrom(nv); setPage(1); }} max={dateTo || undefined} quick="from" />
                <span aria-hidden="true">–</span>
                <DatePicker className="nxdm-in" aria-label={`${dateRange.label} ถึง`} value={dateTo} onChange={(nv: string) => { setDateTo(nv); setPage(1); }} min={dateFrom || undefined} quick="to" />
              </div>
            </div>
          )}
          {filterableColumns.filter((c) => !hiddenCols.has(c.key)).map((c) => (
            <label key={c.key} className="nxfn-fld">
              {c.label}
              <input className="nxdm-in" list={`${tableId}-f-${c.key}`} value={colFilters[c.key] ?? ""} placeholder="เลือกหรือพิมพ์..."
                onChange={(e) => { const v = e.target.value; setColFilters((s) => ({ ...s, [c.key]: v })); setPage(1); }} />
              <datalist id={`${tableId}-f-${c.key}`}>
                {(colOptions[c.key] ?? []).map((o) => <option key={o} value={o} />)}
              </datalist>
            </label>
          ))}
          {activeFilterCount > 0 && (
            <button type="button" className="nxr-btn" onClick={() => { setColFilters({}); setDateFrom(""); setDateTo(""); setPage(1); }}>ล้างตัวกรอง</button>
          )}
        </div>
      )}

      {panel === "cols" && (
        <div className="nxfn-panel" role="group" aria-label="คอลัมน์ที่แสดง">
          {columns.filter((c) => !c.fixed && c.label).map((c) => (
            <button key={c.key} type="button" className="nxdm-scope" aria-pressed={!hiddenCols.has(c.key)} onClick={() => toggleCol(c.key)}>{c.label}</button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="nxdm-empty" style={{ borderTop: "1px solid var(--nx-line)", paddingInline: 18 }}>{emptyText}</div>
      ) : (
        <table className="nxrt-tbl">
          <thead>
            <tr>
              {visibleColumns.map((c) => (
                <th key={c.key} className={c.cls} aria-sort={sortKey === c.key && c.sortValue ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                  {c.sortValue ? <button type="button" onClick={() => toggleSort(c.key)}>{c.label}</button> : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginated.map((row) => (
              <tr key={getRowKey(row)}
                className={onRowClick ? "click" : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={onRowClick ? rowLabel?.(row) : undefined}
                onClick={onRowClick ? (e) => {
                  // ลิงก์/ปุ่มในแถวทำงานของตัวเอง ไม่พาไปหน้ารายละเอียดซ้ำ
                  if ((e.target as HTMLElement).closest("button,a,input,select,textarea,label")) return;
                  onRowClick(row);
                } : undefined}
                onKeyDown={onRowClick ? (e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick(row); }
                } : undefined}>
                {visibleColumns.map((c, i) => (
                  <td key={c.key} className={`${c.cls ?? ""}${c.isNil?.(row) ? " is-nil" : ""}` || undefined} data-l={i > 1 ? c.label : undefined}>{c.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {totalPages > 1 && (
        <div className="nxrt-pg">
          <span>แสดง {(first + 1).toLocaleString("th-TH")}–{Math.min(first + perPage, filtered.length).toLocaleString("th-TH")} จาก {filtered.length.toLocaleString("th-TH")} รายการ</span>
          <div>
            <button type="button" className="nxr-btn" disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>ก่อนหน้า</button>
            <Select className="nxdm-in nxfn-pgsel" aria-label="ไปหน้า" value={safePage} onChange={(e) => setPage(Number(e.target.value))}>
              {Array.from({ length: totalPages }, (_, i) => <option key={i + 1} value={i + 1}>หน้า {i + 1} / {totalPages}</option>)}
            </Select>
            <button type="button" className="nxr-btn" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>ถัดไป</button>
          </div>
        </div>
      )}
    </section>
  );
}
