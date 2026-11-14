"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "@/components/ui/link";
import { Search } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import type { RiskLevel } from "@/lib/utils/maintenance";
import { Tag } from "@/components/settings/nx-data-parts";
import "./nx-report-maintenance.css";

export interface RiskRow {
  assetId: string;
  deviceName: string | null;
  brand: string | null;
  category: string;
  serialNo: string | null;
  ip: string | null;
  repairCount: number;
  totalRepairCost: number;
  ageYears: number;
  riskScore: number;
  riskLevel: RiskLevel;
  recommendation: string;
}

interface MaintenanceRiskTableProps {
  assets: RiskRow[];
  /** ตัวเลขสรุปของช่วงที่เลือก (คำนวณฝั่ง server ที่ page.tsx) */
  summary: { assetCount: number; ticketCount: number; totalRepairCost: number; historicalAvg: number };
  /** ส่วน "พยากรณ์ค่าซ่อมบำรุง" — วาดฝั่ง server แล้วส่งมาวางระหว่างการ์ดสรุปกับตาราง */
  forecast: ReactNode;
}

type FilterKind = "all" | "high" | "critical";

const LEVEL: Record<RiskLevel, { label: string; tone: "ok" | "warn" | "bad" }> = {
  low: { label: "ต่ำ", tone: "ok" },
  medium: { label: "ปานกลาง", tone: "warn" },
  high: { label: "สูง", tone: "warn" },
  critical: { label: "วิกฤต", tone: "bad" },
};

const PAGE_SIZE = 25;

type SortKey = "device" | "category" | "repairs" | "cost" | "age" | "score";
const SORT_VALUE: Record<SortKey, (r: RiskRow) => string | number> = {
  device: (r) => (r.deviceName ?? r.assetId).toLowerCase(),
  category: (r) => r.category.toLowerCase(),
  repairs: (r) => r.repairCount,
  cost: (r) => r.totalRepairCost,
  age: (r) => r.ageYears,
  score: (r) => r.riskScore,
};
const COLS: { key: SortKey; label: string; cls?: string }[] = [
  { key: "device", label: "อุปกรณ์" },
  { key: "category", label: "ประเภท" },
  { key: "repairs", label: "จำนวนครั้งซ่อม", cls: "r" },
  { key: "cost", label: "ค่าซ่อมรวม", cls: "r" },
  { key: "age", label: "อายุ (ปี)", cls: "r" },
  { key: "score", label: "คะแนนเสี่ยง" },
];

/**
 * เนื้อหาบนจอของ /reports/maintenance (ธีม nx, nxmn-) — ต้องอยู่ใต้ <ReportPage className="nxmn">
 * การ์ดสรุป (กดกรองตารางได้) · พยากรณ์ · ตารางความเสี่ยงรายชิ้น: ชิปกรอง ค้นหา เรียงหัวคอลัมน์ แบ่งหน้า 25
 * ลำดับเริ่มต้น = คะแนนเสี่ยงมากไปน้อย (เหมือนตารางเดิม)
 */
export function MaintenanceRiskTable({ assets, summary, forecast }: MaintenanceRiskTableProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKind>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "score", dir: -1 });
  const [page, setPage] = useState(1);

  const counts = useMemo(
    () => ({
      all: assets.length,
      high: assets.filter((a) => a.riskScore >= 60).length,
      critical: assets.filter((a) => a.riskLevel === "critical").length,
    }),
    [assets],
  );

  const filtered = useMemo(() => {
    let rows = assets;

    if (filter === "high") rows = rows.filter((r) => r.riskScore >= 60);
    else if (filter === "critical") rows = rows.filter((r) => r.riskLevel === "critical");

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.assetId.toLowerCase().includes(q) ||
          (r.deviceName ?? "").toLowerCase().includes(q) ||
          (r.brand ?? "").toLowerCase().includes(q) ||
          (r.serialNo ?? "").toLowerCase().includes(q) ||
          (r.ip ?? "").toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q),
      );
    }

    const v = SORT_VALUE[sort.key];
    return [...rows].sort((a, b) => {
      const x = v(a), y = v(b);
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th")) * sort.dir;
    });
  }, [assets, search, filter, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  const pills: { key: FilterKind; label: string; count: number; tone?: string }[] = [
    { key: "all", label: "ทั้งหมด", count: counts.all },
    { key: "high", label: "เสี่ยงสูง (>=60)", count: counts.high, tone: "var(--nx-warn)" },
    { key: "critical", label: "วิกฤต", count: counts.critical, tone: "var(--nx-crit)" },
  ];

  function pick(next: FilterKind, scroll: boolean) {
    setFilter(next);
    setPage(1);
    if (scroll) document.getElementById("nxmn-risk")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      {/* ── Summary ── */}
      <div className="nxdm-sec">
        <h2>สรุปภาพรวม</h2>
        <div className="nxdm-tiles" style={{ ["--n" as string]: 4 }}>
          <button type="button" className="nx-card nx-still nxdm-tile" onClick={() => pick("all", true)} title="ดูทุกรายการในตารางด้านล่าง">
            <h3>อุปกรณ์ที่เคยซ่อม</h3>
            <strong>{summary.assetCount.toLocaleString("th-TH")}</strong>
            <small>{summary.ticketCount} ใบงาน</small>
          </button>
          <section className="nx-card nx-still nxdm-tile">
            <h3>ค่าซ่อมสะสม</h3>
            <strong className="md">{formatCurrency(summary.totalRepairCost)}</strong>
          </section>
          <button type="button" className="nx-card nx-still nxdm-tile" aria-pressed={filter === "high"}
            onClick={() => pick(filter === "high" ? "all" : "high", true)} title="กรองตารางด้านล่างเฉพาะคะแนนเสี่ยงตั้งแต่ 60">
            <h3>{"เสี่ยงสูง (>=60)"}</h3>
            <strong className={counts.high > 0 ? "nxrt-warn" : undefined}>{counts.high.toLocaleString("th-TH")}</strong>
            <small>วิกฤต {counts.critical} รายการ</small>
          </button>
          <section className="nx-card nx-still nxdm-tile">
            <h3>ค่าซ่อมเฉลี่ยต่อปี</h3>
            <strong className="md">{formatCurrency(summary.historicalAvg)}</strong>
          </section>
        </div>
      </div>

      {forecast}

      {/* ── Risk table ── */}
      <div className="nxdm-sec nxmn-anchor" id="nxmn-risk">
        <h2>วิเคราะห์ความเสี่ยงรายชิ้น</h2>
        <section className="nx-card nx-still nxrt-tblc">
          <div className="nxrt-tools nxmn-tools">
            <div className="nxdm-sum" role="group" aria-label="กรองตามระดับความเสี่ยง">
              {pills.map((p) => (
                <button key={p.key} type="button" className="nxdm-chip" aria-pressed={filter === p.key} onClick={() => pick(p.key, false)}>
                  <b style={p.tone && p.count > 0 ? { color: p.tone } : undefined}>{p.count.toLocaleString("th-TH")}</b>{p.label}
                </button>
              ))}
            </div>
            <label className="nxr-search">
              <Search aria-hidden="true" />
              <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="ค้นหาอุปกรณ์, Asset ID, ยี่ห้อ..." aria-label="ค้นหาอุปกรณ์, Asset ID, ยี่ห้อ" />
            </label>
          </div>

          {pageRows.length === 0 ? (
            <div className="nxdm-empty"><b>ไม่พบข้อมูล</b>ลองล้างคำค้น หรือเลือก “ทั้งหมด”</div>
          ) : (
            <table className="nxrt-tbl">
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c.key} className={c.cls} aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}>
                      <button type="button" onClick={() => { setSort(sort.key === c.key ? { key: c.key, dir: sort.dir > 0 ? -1 : 1 } : { key: c.key, dir: c.cls === "r" || c.key === "score" ? -1 : 1 }); setPage(1); }}>{c.label}</button>
                    </th>
                  ))}
                  <th>คำแนะนำ</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const lv = LEVEL[row.riskLevel];
                  return (
                    <tr key={row.assetId}>
                      <td>
                        <Link href={`/assets/item/${row.assetId}`} className="nxmn-lnk">{row.deviceName ?? row.assetId}</Link>
                        <small>
                          <span className="nxrt-mono">{row.assetId}</span>
                          {row.brand ? ` · ${row.brand}` : ""}
                          {row.serialNo ? ` · SN ${row.serialNo}` : ""}
                          {row.ip ? ` · IP ${row.ip}` : ""}
                        </small>
                      </td>
                      <td data-l="ประเภท">{row.category}</td>
                      <td className="r" data-l="จำนวนครั้งซ่อม">{row.repairCount.toLocaleString("th-TH")}</td>
                      <td className="r" data-l="ค่าซ่อมรวม">{formatCurrency(row.totalRepairCost)}</td>
                      <td className="r" data-l="อายุ (ปี)">{row.ageYears.toFixed(1)}</td>
                      <td data-l="คะแนนเสี่ยง">
                        <span className={`nxmn-score lv-${row.riskLevel}`}>
                          <span className="nxmn-meter" aria-hidden="true"><i style={{ ["--p" as string]: `${Math.min(100, Math.max(0, row.riskScore))}%` }} /></span>
                          <b>{row.riskScore}</b>
                          <Tag tone={lv.tone}>{lv.label}</Tag>
                        </span>
                      </td>
                      <td className={`nxmn-rec${row.recommendation ? "" : " is-nil"}`} data-l="คำแนะนำ">{row.recommendation}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="nxrt-pg">
            <span>{filtered.length === 0 ? "0 รายการ" : `${start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} จาก ${filtered.length.toLocaleString("th-TH")} รายการ`}</span>
            {pageCount > 1 && (
              <div>
                <button type="button" className="nxr-btn" disabled={current <= 1} onClick={() => setPage(current - 1)}>ก่อนหน้า</button>
                <span>{current} / {pageCount}</span>
                <button type="button" className="nxr-btn" disabled={current >= pageCount} onClick={() => setPage(current + 1)}>ถัดไป</button>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
