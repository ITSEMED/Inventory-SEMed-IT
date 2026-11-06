"use client";

import { Select } from "@/components/ui/select";
import { createContext, useContext, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { DepreciationStatus } from "@/lib/utils/depreciation";
import { Tag } from "@/components/settings/nx-data-parts";
import "./nx-report-executive.css";

const PAGE_SIZE = 10;

/** id ของการ์ดตาราง — การ์ดสรุป (depreciation-summary.tsx) กดแล้วเลื่อนลงมาที่นี่ */
export const DEPRECIATION_LIST_ID = "nxex-dep-list";

export interface DepreciationRow {
  assetId: string;
  deviceName: string | null;
  categoryName: string;
  brand: string | null;
  purchasePrice: number;
  dateAdded: Date;
  nbv: number;
  lifeRatio: number;
  status: DepreciationStatus;
}

export type DepreciationFilter = DepreciationStatus | "all";

/**
 * ตัวกรองสถานะค่าเสื่อมที่ใช้ร่วมกันระหว่างการ์ดสรุป ("อุปกรณ์ต้องเปลี่ยน" / "อุปกรณ์เตือน") กับตารางรายชิ้น
 * page.tsx ครอบทั้งสองส่วนด้วย <DepreciationFilterProvider> · ตารางที่ไม่ได้อยู่ใต้ provider ใช้ state ของตัวเอง
 */
const FilterCtx = createContext<{ value: DepreciationFilter; set: (v: DepreciationFilter) => void } | null>(null);

export function DepreciationFilterProvider({ children }: { children: ReactNode }) {
  const [value, set] = useState<DepreciationFilter>("all");
  const ctx = useMemo(() => ({ value, set }), [value]);
  return <FilterCtx.Provider value={ctx}>{children}</FilterCtx.Provider>;
}

export function useDepreciationFilter() {
  return useContext(FilterCtx);
}

type SortField = "assetId" | "lifeRatio" | "nbv" | "purchasePrice";
type SortDir = "asc" | "desc";

const FILTERS: readonly { key: DepreciationFilter; label: string }[] = [
  { key: "all", label: "ทั้งหมด" },
  { key: "ok", label: "ปกติ" },
  { key: "warn", label: "เตือน" },
  { key: "refresh", label: "ต้องเปลี่ยน" },
];
const SORTS: readonly { field: SortField; dir: SortDir; label: string }[] = [
  { field: "lifeRatio", dir: "desc", label: "อายุใช้ไป มาก → น้อย" },
  { field: "lifeRatio", dir: "asc", label: "อายุใช้ไป น้อย → มาก" },
  { field: "nbv", dir: "desc", label: "NBV มาก → น้อย" },
  { field: "nbv", dir: "asc", label: "NBV น้อย → มาก" },
  { field: "purchasePrice", dir: "desc", label: "ราคาซื้อ มาก → น้อย" },
  { field: "purchasePrice", dir: "asc", label: "ราคาซื้อ น้อย → มาก" },
  { field: "assetId", dir: "asc", label: "Asset ID ก → ฮ" },
  { field: "assetId", dir: "desc", label: "Asset ID ฮ → ก" },
];

function StatusTag({ value }: { value: DepreciationStatus }) {
  if (value === "refresh") return <Tag tone="bad">ต้องเปลี่ยน</Tag>;
  if (value === "warn") return <Tag tone="warn">เตือน</Tag>;
  return <Tag tone="ok">ปกติ</Tag>;
}

function LifeBar({ ratio }: { ratio: number }) {
  const pct = Math.min(100, ratio * 100);
  const tone = ratio >= 1.0 ? " refresh" : ratio >= 0.8 ? " warn" : "";
  return (
    <span className={`nxex-life${tone}`}>
      <i aria-hidden="true" style={{ "--p": `${pct}%` } as CSSProperties} />
      {Math.round(pct)}%
    </span>
  );
}

export function AssetDepreciationTable({ assets }: { assets: DepreciationRow[] }) {
  const shared = useDepreciationFilter();
  const [localFilter, setLocalFilter] = useState<DepreciationFilter>("all");
  const statusFilter = shared ? shared.value : localFilter;
  const setStatusFilter = shared ? shared.set : setLocalFilter;

  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("lifeRatio");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  // หน้าที่เปิดอยู่ผูกกับตัวกรองที่ใช้ตอนเปลี่ยนหน้า — ตัวกรองเปลี่ยนจากการ์ดสรุปข้างนอกเมื่อไร กลับไปหน้า 1 เอง
  const [pager, setPager] = useState<{ f: DepreciationFilter; n: number }>({ f: "all", n: 1 });
  const page = pager.f === statusFilter ? pager.n : 1;
  const setPage = (n: number) => setPager({ f: statusFilter, n });

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter(
      (r) =>
        r.assetId.toLowerCase().includes(q) ||
        (r.deviceName ?? "").toLowerCase().includes(q) ||
        (r.brand ?? "").toLowerCase().includes(q) ||
        r.categoryName.toLowerCase().includes(q),
    );
  }, [assets, search]);

  const counts = useMemo(() => {
    const c: Record<DepreciationFilter, number> = { all: searched.length, ok: 0, warn: 0, refresh: 0 };
    for (const r of searched) c[r.status]++;
    return c;
  }, [searched]);

  const filtered = useMemo(() => {
    const rows = statusFilter === "all" ? searched : searched.filter((r) => r.status === statusFilter);
    const sign = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      switch (sortField) {
        case "assetId":
          return sign * a.assetId.localeCompare(b.assetId);
        case "lifeRatio":
          return sign * (a.lifeRatio - b.lifeRatio);
        case "nbv":
          return sign * (a.nbv - b.nbv);
        case "purchasePrice":
          return sign * (a.purchasePrice - b.purchasePrice);
      }
    });
  }, [searched, statusFilter, sortField, sortDir]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  }
  const ariaSort = (field: SortField) => (sortField === field ? (sortDir === "asc" ? "ascending" as const : "descending" as const) : undefined);

  return (
    <section className="nx-card nx-still nxex-tblc" id={DEPRECIATION_LIST_ID}>
      <div className="nxrt-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="ค้นหา Asset ID, อุปกรณ์, ยี่ห้อ..." aria-label="ค้นหาในตารางค่าเสื่อมรายชิ้น" />
        </label>
        <div className="nxdm-sum" role="group" aria-label="กรองตามสถานะค่าเสื่อม">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className="nxdm-chip" aria-pressed={statusFilter === f.key} onClick={() => setStatusFilter(f.key)}>
              {f.label}<b>{counts[f.key].toLocaleString("th-TH")}</b>
            </button>
          ))}
        </div>
        {/* จอแคบตารางเป็นการ์ด ไม่มีหัวคอลัมน์ให้กดเรียง — ใช้ช่องนี้แทน */}
        <Select className="nxdm-in nxex-sort" aria-label="เรียงตาม" value={`${sortField}|${sortDir}`}
          onChange={(e) => { const [field, dir] = e.target.value.split("|"); setSortField(field as SortField); setSortDir(dir as SortDir); }}>
          {SORTS.map((s) => <option key={`${s.field}|${s.dir}`} value={`${s.field}|${s.dir}`}>{s.label}</option>)}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="nxdm-empty"><b>ไม่พบข้อมูล</b>ลองเปลี่ยนคำค้นหาหรือตัวกรองสถานะ</div>
      ) : (
        <table className="nxrt-tbl">
          <thead>
            <tr>
              <th aria-sort={ariaSort("assetId")}><button type="button" onClick={() => toggleSort("assetId")}>Asset ID</button></th>
              <th>อุปกรณ์</th>
              <th>ประเภท</th>
              <th className="r" aria-sort={ariaSort("purchasePrice")}><button type="button" onClick={() => toggleSort("purchasePrice")}>ราคาซื้อ</button></th>
              <th>วันที่ซื้อ</th>
              <th className="r" aria-sort={ariaSort("nbv")}><button type="button" onClick={() => toggleSort("nbv")}>NBV</button></th>
              <th aria-sort={ariaSort("lifeRatio")}><button type="button" onClick={() => toggleSort("lifeRatio")}>อายุ%</button></th>
              <th>สถานะ</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr key={row.assetId}>
                <td><span className="nxrt-mono">{row.assetId}</span></td>
                <td data-l="อุปกรณ์">{row.deviceName ?? "-"}{row.brand && <small>{row.brand}</small>}</td>
                <td data-l="ประเภท">{row.categoryName}</td>
                <td className="r" data-l="ราคาซื้อ">{formatCurrency(row.purchasePrice)}</td>
                <td className="nw" data-l="วันที่ซื้อ">{formatDate(row.dateAdded)}</td>
                <td className="r" data-l="NBV">{formatCurrency(row.nbv)}</td>
                <td data-l="อายุใช้ไป"><LifeBar ratio={row.lifeRatio} /></td>
                <td data-l="สถานะ"><StatusTag value={row.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {filtered.length > 0 && (
        <div className="nxrt-pg">
          <span>แสดง {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} จาก {filtered.length.toLocaleString("th-TH")} รายการ</span>
          {pageCount > 1 && (
            <div>
              <button type="button" className="nxr-btn ico" onClick={() => setPage(Math.max(1, current - 1))} disabled={current <= 1} aria-label="หน้าก่อนหน้า">
                <ChevronLeft aria-hidden="true" />
              </button>
              <span>{current}/{pageCount}</span>
              <button type="button" className="nxr-btn ico" onClick={() => setPage(Math.min(pageCount, current + 1))} disabled={current >= pageCount} aria-label="หน้าถัดไป">
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
