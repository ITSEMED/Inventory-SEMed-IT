"use client";

import { useMemo, useState } from "react";
import { Download, ExternalLink, Search } from "lucide-react";
import { downloadCsv } from "@/lib/export/csv";
import type { LifecycleRow } from "@/lib/lifecycle/report";

const num = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);
const age = (a: number | null) => (a == null ? "-" : a.toFixed(1));
const PAGE_SIZE = 25;

type SortKey = "label" | "age" | "book" | "repair" | "consumable" | "tco" | "year";
const SORT_VALUE: Record<SortKey, (r: LifecycleRow) => string | number> = {
  label: (r) => r.label.toLowerCase(),
  age: (r) => r.ageYears ?? -1,
  book: (r) => r.bookValue,
  repair: (r) => r.repairCost,
  consumable: (r) => r.consumableCost,
  tco: (r) => r.tco,
  year: (r) => r.replacementFiscalYearBE ?? 9999,
};
const COLS: { key: SortKey; label: string; cls?: string }[] = [
  { key: "label", label: "อุปกรณ์" },
  { key: "age", label: "อายุ / อายุใช้งาน (ปี)", cls: "nw" },
  { key: "book", label: "มูลค่าคงเหลือ", cls: "r" },
  { key: "repair", label: "ค่าซ่อม", cls: "r" },
  { key: "consumable", label: "ค่าวัสดุ", cls: "r" },
  { key: "tco", label: "TCO", cls: "r" },
  { key: "year", label: "เปลี่ยนปีงบ", cls: "nw" },
];

/** ตารางรายเครื่องของรายงานค่าเสื่อม (ธีม nx, nxrt-) — ต้องอยู่ใต้ <ReportPage> · ค้นหา เรียงหัวคอลัมน์ แบ่งหน้า 25 ส่งออก CSV */
export function LifecycleTable({ rows }: { rows: LifecycleRow[] }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  // ลำดับเริ่มต้น = ลำดับที่ server ส่งมา (ไม่เรียงซ้ำ) จนกว่าจะกดหัวคอลัมน์
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const base = s ? rows.filter((r) => r.label.toLowerCase().includes(s) || r.categoryNameTh.toLowerCase().includes(s)) : rows;
    if (!sort) return base;
    const v = SORT_VALUE[sort.key];
    return [...base].sort((a, b) => {
      const x = v(a), y = v(b);
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th")) * sort.dir;
    });
  }, [rows, q, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function exportCsv() {
    downloadCsv(
      "lifecycle-report",
      ["asset_id", "หมวด", "อายุ(ปี)", "อายุใช้งาน(ปี)", "ราคาซื้อ", "มูลค่าคงเหลือ", "ค่าซ่อม", "ค่าวัสดุ(หมึก/แบต)", "TCO", "ปีที่ควรเปลี่ยน"],
      rows.map((r) => [r.assetId, r.categoryNameTh, age(r.ageYears), r.usefulLifeYears, r.purchasePrice, Math.round(r.bookValue), Math.round(r.repairCost), Math.round(r.consumableCost), Math.round(r.tco), r.replacementFiscalYearBE ?? "-"])
    );
  }

  if (rows.length === 0) return <div className="nxdm-empty"><b>ไม่มีข้อมูล</b>ยังไม่มีอุปกรณ์ที่มีวันรับเข้าและราคาซื้อ</div>;

  return (
    <>
      <div className="nxrt-tools">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="ค้นหาอุปกรณ์หรือหมวด" aria-label="ค้นหาอุปกรณ์หรือหมวด" />
        </label>
        <button type="button" className="nxr-btn" onClick={exportCsv}><Download aria-hidden="true" />ส่งออก CSV</button>
      </div>
      {pageRows.length === 0 ? (
        <div className="nxdm-empty"><b>ไม่พบรายการ</b>ลองล้างคำค้น</div>
      ) : (
        <table className="nxrt-tbl">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.key} className={c.cls} aria-sort={sort?.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => { setSort(sort?.key === c.key ? { key: c.key, dir: sort.dir > 0 ? -1 : 1 } : { key: c.key, dir: 1 }); setPage(1); }}>{c.label}</button>
                </th>
              ))}
              <th><span className="sr-only">เปิดหน้าอุปกรณ์</span></th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={r.assetId}>
                <td>{r.label}<small>{r.categoryNameTh}</small></td>
                <td className="nw" data-l="อายุ / อายุใช้งาน (ปี)">{r.ageYears == null ? "-" : `${age(r.ageYears)} / ${r.usefulLifeYears}`}</td>
                <td className="r" data-l="มูลค่าคงเหลือ">{num(r.bookValue)}</td>
                <td className="r" data-l="ค่าซ่อม">{num(r.repairCost)}</td>
                <td className="r" data-l="ค่าวัสดุ">{num(r.consumableCost)}</td>
                <td className="r" data-l="TCO">{num(r.tco)}</td>
                <td className="nw" data-l="เปลี่ยนปีงบ">{r.replacementFiscalYearBE ?? "-"}</td>
                <td className="r"><a className="nxr-btn" href={r.href} aria-label={`เปิดหน้าอุปกรณ์ ${r.label}`}>เปิด<ExternalLink aria-hidden="true" /></a></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="nxrt-pg">
        <span>{filtered.length === 0 ? "ไม่พบรายการ" : `${start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} จาก ${filtered.length.toLocaleString("th-TH")}`}</span>
        {pageCount > 1 && (
          <div>
            <button type="button" className="nxr-btn" disabled={current <= 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
            <span>{current} / {pageCount}</span>
            <button type="button" className="nxr-btn" disabled={current >= pageCount} onClick={() => setPage(current + 1)}>ถัดไป</button>
          </div>
        )}
      </div>
    </>
  );
}
