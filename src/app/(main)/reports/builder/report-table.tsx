"use client";

import { Select } from "@/components/ui/select";
import { Suspense, useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Columns3, Search, SlidersHorizontal } from "lucide-react";
import { DataTableUrlSync } from "@/components/ui/data-table-url-sync";
import type { TableUrlState } from "@/lib/utils/table-url-state";
import { COLUMN_DEFS, NUMERIC_FIELDS, cellValue, numOf, type ColumnKey, type ReportRow } from "./report-columns";

/** id เดิมของตารางนี้ตอนยังใช้ <DataTable> — เป็นทั้ง namespace ของ param ใน URL (`report-builder.q` ฯลฯ)
 *  และคีย์ localStorage ของคอลัมน์ที่ซ่อน (`cols:report-builder`) ห้ามเปลี่ยน ไม่งั้นลิงก์ที่แชร์ไว้กับค่าที่จำไว้หาย */
const TABLE_ID = "report-builder";
const PER_PAGE = 50;

const sortValueOf = (r: ReportRow, key: ColumnKey): string | number =>
  NUMERIC_FIELDS.has(key) ? numOf(r, key) ?? -Infinity : cellValue(r, key);

/**
 * ตารางรายการของ Report Builder ในธีม nx — พฤติกรรมเดียวกับ <DataTable urlState tableId="report-builder"> เดิมทุกข้อ:
 * ค้นหา · เรียงจากหัวคอลัมน์ · ตัวกรองรายคอลัมน์ · ซ่อน/แสดงคอลัมน์ (จำใน localStorage) · แบ่งหน้า 50 แถว ·
 * สถานะทั้งหมดอยู่ใน URL ผ่าน DataTableUrlSync ตัวเดิม · แจ้งชุดข้อมูลหลังกรอง (ครบทุกแถว) กลับไปให้ส่งออก
 */
export function ReportTable({ data, columns, searchText, onRowOpen, onFilteredChange }: {
  data: ReportRow[];
  columns: ColumnKey[];
  searchText: (r: ReportRow) => string;
  onRowOpen: (r: ReportRow) => void;
  onFilteredChange: (rows: ReportRow[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [showCols, setShowCols] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`cols:${TABLE_ID}`);
      if (raw) setHidden(new Set(JSON.parse(raw) as string[]));
    } catch {}
  }, []);

  function toggleCol(key: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { localStorage.setItem(`cols:${TABLE_ID}`, JSON.stringify([...next])); } catch {}
      return next;
    });
  }

  const visible = columns.filter((k) => !hidden.has(k));

  // ตัวเลือกของตัวกรองรายคอลัมน์ — ค่าที่มีจริงในข้อมูล (สูงสุด 200 ค่าต่อคอลัมน์ เท่าเดิม)
  const colOptions = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const k of columns) {
      const set = new Set<string>();
      for (const r of data) { const v = cellValue(r, k).trim(); if (v && v !== "-") set.add(v); }
      m[k] = Array.from(set).sort((a, b) => a.localeCompare(b, "th")).slice(0, 200);
    }
    return m;
  }, [data, columns]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const active = Object.entries(colFilters).filter(([, v]) => v.trim());
    let rows = data.filter((r) => {
      if (q && !searchText(r).toLowerCase().includes(q)) return false;
      for (const [key, val] of active) {
        if (columns.includes(key as ColumnKey) && !cellValue(r, key as ColumnKey).toLowerCase().includes(val.toLowerCase())) return false;
      }
      return true;
    });
    if (sortKey && columns.includes(sortKey as ColumnKey)) {
      const key = sortKey as ColumnKey;
      rows = [...rows].sort((a, b) => {
        const av = sortValueOf(a, key), bv = sortValueOf(b, key);
        if (typeof av === "number" && typeof bv === "number") return sortDir === "asc" ? av - bv : bv - av;
        return sortDir === "asc" ? String(av).localeCompare(String(bv), "th") : String(bv).localeCompare(String(av), "th");
      });
    }
    return rows;
  }, [data, search, searchText, sortKey, sortDir, columns, colFilters]);

  useEffect(() => {
    onFilteredChange(filtered);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const slice = filtered.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  }

  const urlSnapshot: TableUrlState = { search, statusFilter: "all", sortKey, sortDir, page, dateFrom: "", dateTo: "", colFilters };
  const restoreFromUrl = useCallback((s: TableUrlState) => {
    setSearch(s.search);
    setSortKey(s.sortKey);
    setSortDir(s.sortDir);
    setPage(s.page);
    setColFilters(s.colFilters);
  }, []);

  const filterCount = Object.values(colFilters).filter((v) => v.trim()).length;

  return (
    <section className="nx-card nx-still nxrt-tblc">
      {/* useSearchParams ต้องมี Suspense ครอบ ไม่งั้น next build ล้มในหน้าที่ยัง prerender ได้ */}
      <Suspense fallback={null}>
        <DataTableUrlSync ns={TABLE_ID} state={urlSnapshot} onRestore={restoreFromUrl} />
      </Suspense>

      <div className="nxrt-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="ค้นหารหัส/ชื่อ/ยี่ห้อ/ผู้ใช้งาน/แผนก..." aria-label="ค้นหาในรายงาน" />
        </label>
        <div className="nxbd-btns">
          <Select className="nxdm-in nxbd-sort" style={{ width: "auto" }} aria-label="เรียงตาม"
            value={sortKey && visible.includes(sortKey as ColumnKey) ? `${sortKey}|${sortDir}` : ""}
            onChange={(e) => {
              const [key, dir] = e.target.value.split("|");
              setSortKey(key || null); setSortDir(dir === "desc" ? "desc" : "asc"); setPage(1);
            }}>
            <option value="">เรียงตาม: ค่าเริ่มต้น</option>
            {visible.flatMap((k) => [
              <option key={`${k}|asc`} value={`${k}|asc`}>{COLUMN_DEFS[k]} ↑</option>,
              <option key={`${k}|desc`} value={`${k}|desc`}>{COLUMN_DEFS[k]} ↓</option>,
            ])}
          </Select>
          <button type="button" className="nxr-btn" aria-expanded={showFilters} data-on={showFilters || filterCount > 0}
            onClick={() => setShowFilters((v) => !v)}>
            <SlidersHorizontal aria-hidden="true" />ตัวกรอง{filterCount > 0 && <b>{filterCount}</b>}
          </button>
          <button type="button" className="nxr-btn" aria-expanded={showCols} data-on={showCols || hidden.size > 0}
            onClick={() => setShowCols((v) => !v)}>
            <Columns3 aria-hidden="true" />คอลัมน์
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="nxbd-panel">
          <h3>
            กรองรายคอลัมน์
            {filterCount > 0 && <button type="button" className="nxr-btn" onClick={() => { setColFilters({}); setPage(1); }}>ล้างตัวกรอง</button>}
          </h3>
          {visible.length === 0 ? <p className="nxdm-note">ยังไม่มีคอลัมน์ที่แสดงอยู่</p> : (
            <div className="nxbd-flds">
              {visible.map((k) => (
                <label key={k}>
                  {COLUMN_DEFS[k]}
                  <input className="nxdm-in" list={`nxbd-opt-${k}`} value={colFilters[k] ?? ""} placeholder="เลือกหรือพิมพ์..."
                    onChange={(e) => { const v = e.target.value; setColFilters((s) => ({ ...s, [k]: v })); setPage(1); }} />
                  <datalist id={`nxbd-opt-${k}`}>
                    {(colOptions[k] ?? []).map((o) => <option key={o} value={o} />)}
                  </datalist>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {showCols && (
        <div className="nxbd-panel">
          <h3>คอลัมน์ที่แสดงในตาราง</h3>
          <div className="nxbd-cols" role="group" aria-label="คอลัมน์ที่แสดงในตาราง">
            {columns.map((k) => (
              <button key={k} type="button" className="nxdm-chip" aria-pressed={!hidden.has(k)} onClick={() => toggleCol(k)}>
                {COLUMN_DEFS[k]}{hidden.has(k) ? " (ซ่อน)" : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="nxdm-empty" style={{ borderTop: "1px solid var(--nx-line)" }}><b>ไม่พบรายการที่ตรงกับเงื่อนไข</b></div>
      ) : visible.length === 0 ? (
        <div className="nxdm-empty" style={{ borderTop: "1px solid var(--nx-line)" }}><b>คอลัมน์ถูกซ่อนไว้ทั้งหมด</b>กด “คอลัมน์” เพื่อเปิดกลับมา</div>
      ) : (
        <div className="nxbd-scroll" tabIndex={0} aria-label="ตารางข้อมูล — เลื่อนดูคอลัมน์เพิ่มได้">
          <table className="nxrt-tbl nxbd-rows" style={{ "--cols": visible.length >= 7 ? visible.length : 0 } as CSSProperties}>
            <thead>
              <tr>
                {visible.map((k) => (
                  <th key={k} className={k === "purchasePrice" ? "r" : undefined}
                    aria-sort={sortKey === k ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                    <button type="button" onClick={() => toggleSort(k)}
                      title={sortKey === k
                        ? sortDir === "asc" ? `${COLUMN_DEFS[k]} — เรียงน้อย→มาก (คลิกเพื่อสลับ)` : `${COLUMN_DEFS[k]} — เรียงมาก→น้อย (คลิกเพื่อสลับ)`
                        : `เรียงตาม ${COLUMN_DEFS[k]}`}>
                      {COLUMN_DEFS[k]}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slice.map((r) => (
                <tr key={r.assetId} className="click" tabIndex={0} aria-label={`เปิดอุปกรณ์ ${r.assetId}`}
                  onClick={() => onRowOpen(r)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowOpen(r); } }}>
                  {visible.map((k, i) => {
                    const text = cellValue(r, k);
                    const cls = [k === "purchasePrice" ? "r" : "", k === "assetId" ? "nxrt-mono" : "", text ? "" : "is-nil"].filter(Boolean).join(" ");
                    return (
                      <td key={k} className={cls || undefined} data-l={i > 0 ? COLUMN_DEFS[k] : undefined}>
                        {text || <span className="nxbd-nil">-</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="nxrt-pg">
          <span>แสดง {Math.min((safePage - 1) * PER_PAGE + 1, filtered.length)}–{Math.min(safePage * PER_PAGE, filtered.length)} จาก {filtered.length} รายการ</span>
          <div className="nxbd-pgsel">
            <button type="button" className="nxr-btn" disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>ก่อนหน้า</button>
            <Select className="nxdm-in" aria-label="ไปหน้า" value={safePage} onChange={(e) => setPage(Number(e.target.value))}>
              {Array.from({ length: totalPages }, (_, i) => <option key={i + 1} value={i + 1}>หน้า {i + 1} / {totalPages}</option>)}
            </Select>
            <button type="button" className="nxr-btn" disabled={safePage === totalPages} onClick={() => setPage(safePage + 1)}>ถัดไป</button>
          </div>
        </div>
      )}
    </section>
  );
}
