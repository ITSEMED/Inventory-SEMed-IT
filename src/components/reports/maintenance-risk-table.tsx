"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn, formatCurrency } from "@/lib/utils";
import type { RiskLevel } from "@/lib/utils/maintenance";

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
}

type FilterKind = "all" | "high" | "critical";

const LEVEL_STYLES: Record<RiskLevel, { bar: string; badge: string; label: string }> = {
  low: {
    bar: "bg-emerald-500",
    badge: "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    label: "ต่ำ",
  },
  medium: {
    bar: "bg-amber-500",
    badge: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    label: "ปานกลาง",
  },
  high: {
    bar: "bg-orange-500",
    badge: "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400",
    label: "สูง",
  },
  critical: {
    bar: "bg-red-500",
    badge: "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400",
    label: "วิกฤต",
  },
};

function rowAccent(level: RiskLevel): string {
  if (level === "critical") return "border-l-2 border-l-red-500/60";
  if (level === "high") return "border-l-2 border-l-orange-500/60";
  return "";
}

function RiskBar({ score, level }: { score: number; level: RiskLevel }) {
  const style = LEVEL_STYLES[level];
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", style.bar)}
          style={{ width: `${Math.min(100, score)}%` }}
        />
      </div>
      <span className="w-7 tabular-nums text-[11px] font-semibold text-foreground">
        {score}
      </span>
    </div>
  );
}

export function MaintenanceRiskTable({ assets }: MaintenanceRiskTableProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKind>("all");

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

    return [...rows].sort((a, b) => b.riskScore - a.riskScore);
  }, [assets, search, filter]);

  const pills: { key: FilterKind; label: string; count: number }[] = [
    { key: "all", label: "ทั้งหมด", count: counts.all },
    { key: "high", label: "เสี่ยงสูง (>=60)", count: counts.high },
    { key: "critical", label: "วิกฤต", count: counts.critical },
  ];

  return (
    <Card className="overflow-hidden p-0">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {pills.map((p) => (
            <button
              key={p.key}
              onClick={() => setFilter(p.key)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                filter === p.key
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
              <span className="ml-1 tabular-nums opacity-70">{p.count}</span>
            </button>
          ))}
        </div>
        <Input
          placeholder="ค้นหาอุปกรณ์, Asset ID, ยี่ห้อ..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-8 w-52 text-xs"
        />
        <span className="ml-auto text-[11px] text-muted-foreground">
          {filtered.length.toLocaleString("th-TH")} รายการ
        </span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                อุปกรณ์
              </th>
              <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                ประเภท
              </th>
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                จำนวนครั้งซ่อม
              </th>
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                ค่าซ่อมรวม
              </th>
              <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                อายุ (ปี)
              </th>
              <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                คะแนนเสี่ยง
              </th>
              <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                คำแนะนำ
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-muted-foreground">
                  ไม่พบข้อมูล
                </td>
              </tr>
            )}
            {filtered.map((row) => {
              const style = LEVEL_STYLES[row.riskLevel];
              return (
                <tr
                  key={row.assetId}
                  className={cn(
                    "border-b border-border/60 transition-colors hover:bg-muted/20",
                    rowAccent(row.riskLevel),
                  )}
                >
                  <td className="px-4 py-2.5">
                    <div>
                      <Link href={`/assets/item/${row.assetId}`} className="text-[13px] font-medium text-foreground hover:text-primary hover:underline">
                        {row.deviceName ?? row.assetId}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        <span className="font-mono text-primary/80">{row.assetId}</span>
                        {row.brand ? ` · ${row.brand}` : ""}
                        {row.serialNo ? ` · SN ${row.serialNo}` : ""}
                        {row.ip ? ` · IP ${row.ip}` : ""}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-[12px] text-muted-foreground">
                    {row.category}
                  </td>
                  <td className="px-4 py-2.5 text-right font-manrope text-[12px] tabular-nums text-foreground">
                    {row.repairCount.toLocaleString("th-TH")}
                  </td>
                  <td className="px-4 py-2.5 text-right font-manrope text-[12px] tabular-nums text-foreground">
                    {formatCurrency(row.totalRepairCost)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-manrope text-[12px] tabular-nums text-muted-foreground">
                    {row.ageYears.toFixed(1)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <RiskBar score={row.riskScore} level={row.riskLevel} />
                      <span
                        className={cn(
                          "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold",
                          style.badge,
                        )}
                      >
                        {style.label}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-[12px] text-foreground">
                    {row.recommendation}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
