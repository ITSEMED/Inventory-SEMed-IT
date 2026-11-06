"use client";

import { Select } from "@/components/ui/select";
import { Suspense, useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Columns3, Download, Printer, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { DataTableUrlSync } from "@/components/ui/data-table-url-sync";
import type { TableUrlState } from "@/lib/utils/table-url-state";
import "./nx-reports.css";
import "./nx-report-ops.css";

/**
 * ตารางของรายงานกลุ่มงานปฏิบัติการ (/reports/mttr · /reports/pm · /reports/vendors) ในธีม nx
 * ความสามารถเท่ากับ <DataTable> ที่สามหน้านี้เคยใช้ทุกข้อ: ค้นหา · เรียงจากหัวคอลัมน์ · ชิ้นกรองสถานะ ·
 * ตัวกรองรายคอลัมน์ · ซ่อน/แสดงคอลัมน์ (จำใน localStorage คีย์ `cols:<tableId>` ตัวเดิม) · แบ่งหน้า ·
 * ส่งออก Excel เฉพาะแถวที่กรองและคอลัมน์ที่แสดง · เก็บสถานะใน URL ด้วยชื่อพารามิเตอร์ชุดเดิม (`<tableId>.q/.sort/.p/.s/.f`)
 * หน้าตา: ตาราง nxrt-tbl (nx-reports.css) จอแคบเป็นการ์ดต่อแถว
 */
export type OpsCol<T> = {
  key: string;
  label: string;
  /** r = ตัวเลขชิดขวา · nw = ไม่ตัดบรรทัด */
  cls?: "r" | "nw";
  /** คอลัมน์หลัก — ซ่อนไม่ได้ และไม่อยู่ในแผงตัวกรอง */
  fixed?: boolean;
  defaultHidden?: boolean;
  /** มี = กดหัวคอลัมน์เรียงได้ */
  sortValue?: (row: T) => string | number;
  /** มี = อยู่ในแผงตัวกรองรายคอลัมน์ */
  filterText?: (row: T) => string;
  exportValue?: (row: T) => string | number;
  /** ค่าว่าง — จอแคบซ่อนช่องนี้ของการ์ด */
  isNil?: (row: T) => boolean;
  render: (row: T) => ReactNode;
};

export type OpsStatusChip = { key: string; label: string; count: number; tone?: "ok" | "crit" | "warn" };

/** ปุ่มพิมพ์หน้าจอ — ใช้ในหน้าที่ยังไม่มีข้อมูลจะออกเป็น PDF (แถบเครื่องมือเดิมมีปุ่มพิมพ์เสมอ) */
export function OpsPrintButton() {
  return <button type="button" className="nxr-btn" onClick={() => window.print()}><Printer aria-hidden="true" />พิมพ์</button>;
}

export function NxOpsTable<T>({
  rows, columns, getRowKey, searchText, searchPlaceholder = "ค้นหา...", searchLabel, statusOf, statusChips, statusLabel,
  tableId, urlState, exportName, emptyText = "ไม่พบข้อมูล", perPage = 20,
}: {
  rows: T[];
  columns: OpsCol<T>[];
  getRowKey: (row: T) => string | number;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  searchLabel?: string;
  statusOf?: (row: T) => string;
  statusChips?: OpsStatusChip[];
  /** ป้ายของกลุ่มชิ้นกรอง สำหรับโปรแกรมอ่านหน้าจอ */
  statusLabel?: string;
  /** คีย์จำคอลัมน์ที่ซ่อนใน localStorage + namespace ของพารามิเตอร์ใน URL */
  tableId: string;
  urlState?: boolean;
  /** มี = มีปุ่ม Export (Excel) */
  exportName?: string;
  emptyText?: string;
  perPage?: number;
}) {
  const uid = useId();
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState("all");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(columns.filter((c) => c.defaultHidden).map((c) => c.key)));
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [panel, setPanel] = useState<"cols" | "filters" | null>(null);
  const [exporting, setExporting] = useState(false);

  // คอลัมน์ที่ผู้ใช้เคยซ่อน/แสดงไว้ — คีย์เดียวกับ <DataTable> เดิม
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`cols:${tableId}`);
      if (raw) setHidden(new Set(JSON.parse(raw) as string[]));
    } catch {}
  }, [tableId]);

  function toggleCol(key: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { localStorage.setItem(`cols:${tableId}`, JSON.stringify([...next])); } catch {}
      return next;
    });
  }

  const visible = columns.filter((c) => !hidden.has(c.key));
  const toggleable = columns.filter((c) => !c.fixed);
  const filterable = columns.filter((c) => !c.fixed && !!c.filterText);
  const sortable = columns.filter((c) => c.sortValue);

  // ตัวเลือกของตัวกรองรายคอลัมน์ = ค่าที่มีจริงในข้อมูล
  const colOptions = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const c of columns) {
      if (c.fixed || !c.filterText) continue;
      const seen = new Set<string>();
      for (const r of rows) { const v = (c.filterText(r) ?? "").trim(); if (v && v !== "-") seen.add(v); }
      m[c.key] = Array.from(seen).sort((a, b) => a.localeCompare(b, "th")).slice(0, 200);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const q = query.toLowerCase().trim();
  const activeFilters = Object.entries(colFilters).filter(([, v]) => v.trim());
  let filtered = rows.filter((r) => {
    if (chip !== "all" && statusOf && statusOf(r) !== chip) return false;
    if (q && searchText && !searchText(r).toLowerCase().includes(q)) return false;
    for (const [key, val] of activeFilters) {
      const col = columns.find((c) => c.key === key);
      if (!col) continue;
      const text = col.filterText ? col.filterText(r) : col.sortValue ? String(col.sortValue(r)) : "";
      if (!text.toLowerCase().includes(val.toLowerCase())) return false;
    }
    return true;
  });
  const sortCol = sortKey ? columns.find((c) => c.key === sortKey && c.sortValue) : undefined;
  if (sortCol) {
    const val = sortCol.sortValue!;
    filtered = [...filtered].sort((a, b) => {
      const av = val(a), bv = val(b);
      if (typeof av === "number" && typeof bv === "number") return sortDir === "asc" ? av - bv : bv - av;
      return sortDir === "asc" ? String(av).localeCompare(String(bv), "th") : String(bv).localeCompare(String(av), "th");
    });
  }

  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const cur = Math.min(page, pages);
  const slice = filtered.slice((cur - 1) * perPage, cur * perPage);

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  }

  async function exportXlsx() {
    setExporting(true);
    try {
      const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
      const cols = visible.filter((c) => c.label);
      await downloadXlsxSingle(exportName ?? "export", "export", filtered.map((r) => Object.fromEntries(cols.map((c) => [
        c.label,
        c.exportValue ? c.exportValue(r) : c.filterText ? c.filterText(r) : c.sortValue ? c.sortValue(r) : "",
      ]))));
    } catch (e) {
      toast.error(`Excel: ${(e as Error).message}`);
    } finally { setExporting(false); }
  }

  const urlSnapshot: TableUrlState = { search: query, statusFilter: chip, sortKey, sortDir, page, dateFrom: "", dateTo: "", colFilters };
  const restoreFromUrl = useCallback((s: TableUrlState) => {
    setQuery(s.search);
    setChip(s.statusFilter);
    setSortKey(s.sortKey);
    setSortDir(s.sortDir);
    setPage(s.page);
    setColFilters(s.colFilters);
  }, []);

  const filtersOn = activeFilters.length > 0;
  return (
    <section className="nx-card nx-still nxrt-tblc nxop-tblc">
      {urlState && (
        <Suspense fallback={null}>
          <DataTableUrlSync ns={tableId} state={urlSnapshot} onRestore={restoreFromUrl} />
        </Suspense>
      )}

      {statusChips && statusChips.length > 0 && (
        <div className="nxop-chips" role="group" aria-label={statusLabel ?? "กรองตามสถานะ"}>
          <button type="button" className="nxdm-chip" aria-pressed={chip === "all"} onClick={() => { setChip("all"); setPage(1); }}>
            <b>{rows.length.toLocaleString("th-TH")}</b>ทั้งหมด
          </button>
          {statusChips.map((c) => (
            <button key={c.key} type="button" className="nxdm-chip" aria-pressed={chip === c.key}
              onClick={() => { setChip(chip === c.key ? "all" : c.key); setPage(1); }}>
              <b className={c.tone && c.count > 0 ? `nxrt-${c.tone}` : undefined}>{c.count.toLocaleString("th-TH")}</b>{c.label}
            </button>
          ))}
        </div>
      )}

      <div className="nxrt-tools">
        {searchText && (
          <label className="nxr-search">
            <Search aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={searchPlaceholder} aria-label={searchLabel ?? searchPlaceholder} />
          </label>
        )}
        <div className="nxop-acts">
          {sortable.length > 0 && (
            <Select className="nxdm-in nxop-sort" aria-label="เรียงตาม" value={sortKey ? `${sortKey}|${sortDir}` : ""}
              onChange={(e) => {
                const [key, dir] = e.target.value.split("|");
                setSortKey(key || null); setSortDir(dir === "desc" ? "desc" : "asc"); setPage(1);
              }}>
              <option value="">เรียงตามลำดับเดิม</option>
              {sortable.flatMap((c) => [
                <option key={`${c.key}|asc`} value={`${c.key}|asc`}>{c.label} ↑</option>,
                <option key={`${c.key}|desc`} value={`${c.key}|desc`}>{c.label} ↓</option>,
              ])}
            </Select>
          )}
          {filterable.length > 0 && (
            <button type="button" className="nxr-btn" aria-expanded={panel === "filters"} aria-controls={`${uid}-f`} aria-pressed={filtersOn || undefined}
              onClick={() => setPanel(panel === "filters" ? null : "filters")}>
              <SlidersHorizontal aria-hidden="true" />ตัวกรอง{filtersOn ? ` (${activeFilters.length})` : ""}
            </button>
          )}
          {exportName && (
            <button type="button" className="nxr-btn" disabled={exporting || filtered.length === 0} onClick={exportXlsx}>
              <Download aria-hidden="true" />{exporting ? "กำลังส่งออก..." : "Export"}
            </button>
          )}
          {toggleable.length > 0 && (
            <button type="button" className="nxr-btn" aria-expanded={panel === "cols"} aria-controls={`${uid}-c`}
              onClick={() => setPanel(panel === "cols" ? null : "cols")}>
              <Columns3 aria-hidden="true" />คอลัมน์
            </button>
          )}
        </div>
      </div>

      {panel === "filters" && (
        <div className="nxop-panel" id={`${uid}-f`}>
          {filterable.filter((c) => !hidden.has(c.key)).map((c) => (
            <label key={c.key} className="nxop-fld">
              {c.label}
              <input className="nxdm-in" list={`${uid}-o-${c.key}`} value={colFilters[c.key] ?? ""} placeholder="เลือกหรือพิมพ์..."
                onChange={(e) => { const v = e.target.value; setColFilters((s) => ({ ...s, [c.key]: v })); setPage(1); }} />
              <datalist id={`${uid}-o-${c.key}`}>
                {(colOptions[c.key] ?? []).map((o) => <option key={o} value={o} />)}
              </datalist>
            </label>
          ))}
          {filtersOn && <button type="button" className="nxr-btn" onClick={() => { setColFilters({}); setPage(1); }}>ล้างตัวกรอง</button>}
        </div>
      )}
      {panel === "cols" && (
        <div className="nxop-panel" id={`${uid}-c`} role="group" aria-label="คอลัมน์ที่แสดง">
          <b>คอลัมน์ที่แสดง</b>
          {toggleable.map((c) => (
            <label key={c.key} className="nxop-ck">
              <input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} />{c.label}
            </label>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="nxdm-empty nxop-empty">
          <b>{rows.length === 0 ? emptyText : "ไม่พบรายการที่ตรงกับตัวกรอง"}</b>
          {rows.length === 0 ? null : "ลองล้างคำค้นหรือตัวกรอง"}
        </div>
      ) : (
        <table className="nxrt-tbl">
          <thead>
            <tr>
              {visible.map((c) => (
                <th key={c.key} className={c.cls} aria-sort={sortKey === c.key ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                  {c.sortValue ? <button type="button" onClick={() => toggleSort(c.key)}>{c.label}</button> : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((r) => (
              <tr key={getRowKey(r)}>
                {visible.map((c, i) => (
                  <td key={c.key} className={`${c.cls ?? ""}${c.isNil?.(r) ? " is-nil" : ""}` || undefined} data-l={i > 0 ? c.label : undefined}>{c.render(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {filtered.length > perPage && (
        <div className="nxrt-pg">
          <span>{((cur - 1) * perPage + 1).toLocaleString("th-TH")}–{Math.min(filtered.length, cur * perPage).toLocaleString("th-TH")} จาก {filtered.length.toLocaleString("th-TH")}</span>
          <div>
            <button type="button" className="nxr-btn" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>ก่อนหน้า</button>
            <button type="button" className="nxr-btn" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>ถัดไป</button>
          </div>
        </div>
      )}
    </section>
  );
}
