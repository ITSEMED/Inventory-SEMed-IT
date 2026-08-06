"use client";

import { useState, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import type { DepreciationStatus } from "@/lib/utils/depreciation";

const PAGE_SIZE = 10;

/**
 * เดิมนิยามซ้อนอยู่ในตัว AssetDepreciationTable แล้วปิดคลุม sortField/toggleSort จาก closure
 * — React เห็นเป็นฟังก์ชันคนละตัวทุกครั้งที่ parent re-render (พิมพ์ค้นหา/เปลี่ยนหน้า)
 * จึง unmount+remount ปุ่มทั้ง 4 ใหม่ทุกครั้งโดยไม่จำเป็น ย้ายออกมาเป็น component ระดับโมดูล
 * รับ active/onClick เป็น prop แทนการปิดคลุม
 */
function SortBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-1 text-xs font-semibold uppercase tracking-wider transition-colors",
        active ? "text-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <ArrowUpDown className="h-3 w-3" />
    </button>
  );
}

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

interface AssetDepreciationTableProps {
  assets: DepreciationRow[];
}

type SortField = "assetId" | "lifeRatio" | "nbv" | "purchasePrice";
type SortDir = "asc" | "desc";

function statusBadge(status: DepreciationStatus) {
  if (status === "refresh")
    return (
      <Badge className="border-red-500/25 bg-red-500/10 text-red-500 dark:text-red-400">
        ต้องเปลี่ยน
      </Badge>
    );
  if (status === "warn")
    return (
      <Badge className="border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400">
        เตือน
      </Badge>
    );
  return (
    <Badge className="border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
      ปกติ
    </Badge>
  );
}

function rowAccent(status: DepreciationStatus): string {
  if (status === "refresh") return "border-l-2 border-l-red-500/60";
  if (status === "warn") return "border-l-2 border-l-amber-500/60";
  return "";
}

function LifeBar({ ratio }: { ratio: number }) {
  const pct = Math.min(100, ratio * 100);
  const color =
    ratio >= 1.0
      ? "bg-red-500"
      : ratio >= 0.8
      ? "bg-amber-500"
      : "bg-emerald-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", color)} style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular-nums text-xs text-muted-foreground">
        {Math.round(pct)}%
      </span>
    </div>
  );
}

export function AssetDepreciationTable({ assets }: AssetDepreciationTableProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<DepreciationStatus | "all">("all");
  const [sortField, setSortField] = useState<SortField>("lifeRatio");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    let rows = assets;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.assetId.toLowerCase().includes(q) ||
          (r.deviceName ?? "").toLowerCase().includes(q) ||
          (r.brand ?? "").toLowerCase().includes(q) ||
          r.categoryName.toLowerCase().includes(q),
      );
    }

    if (statusFilter !== "all") {
      rows = rows.filter((r) => r.status === statusFilter);
    }

    const sign = sortDir === "asc" ? 1 : -1;
    rows = [...rows].sort((a, b) => {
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

    return rows;
  }, [assets, search, statusFilter, sortField, sortDir]);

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

  return (
    <Card className="p-0 overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <Input
          placeholder="ค้นหา Asset ID, อุปกรณ์, ยี่ห้อ..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="h-8 w-52 text-xs"
        />
        <Select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value as DepreciationStatus | "all"); setPage(1); }}
          className="h-8 w-36 text-xs"
        >
          <option value="all">ทุกสถานะ</option>
          <option value="ok">ปกติ</option>
          <option value="warn">เตือน</option>
          <option value="refresh">ต้องเปลี่ยน</option>
        </Select>
        <span className="ml-auto text-xs text-muted-foreground">
          {filtered.length.toLocaleString("th-TH")} รายการ
        </span>
      </div>

      {/* Table (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-4 py-2.5 text-left">
                <SortBtn label="Asset ID" active={sortField === "assetId"} onClick={() => toggleSort("assetId")} />
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                อุปกรณ์
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                ประเภท
              </th>
              <th className="px-4 py-2.5 text-right">
                <SortBtn label="ราคาซื้อ" active={sortField === "purchasePrice"} onClick={() => toggleSort("purchasePrice")} />
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                วันที่ซื้อ
              </th>
              <th className="px-4 py-2.5 text-right">
                <SortBtn label="NBV" active={sortField === "nbv"} onClick={() => toggleSort("nbv")} />
              </th>
              <th className="px-4 py-2.5 text-left">
                <SortBtn label="อายุ%" active={sortField === "lifeRatio"} onClick={() => toggleSort("lifeRatio")} />
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                สถานะ
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="py-10 text-center text-xs text-muted-foreground"
                >
                  ไม่พบข้อมูล
                </td>
              </tr>
            )}
            {pageRows.map((row) => (
              <tr
                key={row.assetId}
                className={cn(
                  "border-b border-border/60 transition-colors hover:bg-muted/20",
                  rowAccent(row.status),
                )}
              >
                <td className="px-4 py-2.5">
                  <span className="font-manrope text-xs font-semibold tracking-tight text-foreground">
                    {row.assetId}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <div>
                    <p className="text-sm text-foreground">
                      {row.deviceName ?? "-"}
                    </p>
                    {row.brand && (
                      <p className="text-xs text-muted-foreground">
                        {row.brand}
                      </p>
                    )}
                  </div>
                </td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">
                  {row.categoryName}
                </td>
                <td className="px-4 py-2.5 text-right font-manrope text-xs tabular-nums text-foreground">
                  {formatCurrency(row.purchasePrice)}
                </td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">
                  {formatDate(row.dateAdded)}
                </td>
                <td className="px-4 py-2.5 text-right font-manrope text-xs tabular-nums text-primary">
                  {formatCurrency(row.nbv)}
                </td>
                <td className="px-4 py-2.5">
                  <LifeBar ratio={row.lifeRatio} />
                </td>
                <td className="px-4 py-2.5">{statusBadge(row.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง */}
      <div className="space-y-2 p-3 md:hidden">
        {filtered.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">ไม่พบข้อมูล</p>
        ) : (
          pageRows.map((row) => (
            <div key={row.assetId} className={cn("space-y-1.5 rounded-xl border border-border p-3.5", rowAccent(row.status))}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-manrope text-xs font-semibold text-foreground">{row.assetId}</p>
                  <p className="text-sm text-foreground">{row.deviceName ?? "-"}</p>
                  {row.brand && <p className="text-2xs text-muted-foreground">{row.brand}</p>}
                </div>
                {statusBadge(row.status)}
              </div>
              <p className="text-2xs text-muted-foreground">{row.categoryName} · ซื้อ {formatDate(row.dateAdded)}</p>
              <div className="flex items-center justify-between border-t border-border/60 pt-1.5 text-xs">
                <span className="text-muted-foreground">ราคาซื้อ <span className="tabular-nums text-foreground">{formatCurrency(row.purchasePrice)}</span></span>
                <span className="text-muted-foreground">NBV <span className="tabular-nums text-primary">{formatCurrency(row.nbv)}</span></span>
              </div>
              <LifeBar ratio={row.lifeRatio} />
            </div>
          ))
        )}
      </div>

      {/* เลขหน้า */}
      {filtered.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span className="tabular-nums">แสดง {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} จาก {filtered.length.toLocaleString("th-TH")}</span>
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={current <= 1}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border transition-colors hover:bg-muted disabled:opacity-40" aria-label="หน้าก่อนหน้า">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-1 tabular-nums">{current}/{pageCount}</span>
              <button onClick={() => setPage((p) => Math.min(pageCount, p + 1))} disabled={current >= pageCount}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-border transition-colors hover:bg-muted disabled:opacity-40" aria-label="หน้าถัดไป">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
