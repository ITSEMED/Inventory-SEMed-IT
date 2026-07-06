"use client";

import { useState, useMemo } from "react";
import { cn, formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { KeyRound, AlertTriangle, BarChart2, Search } from "lucide-react";

export interface SamLicenseRow {
  id: number;
  assetId: string | null;
  softwareName: string | null;
  licenseType: string | null;
  totalSeats: number | null;
  publisher: string | null;
  version: string | null;
  expiryDate: Date | null;
  purchaseDate: Date | null;
  purchasePrice: string | null;
  notes: string | null;
  department: { id: number; name: string } | null;
  usedSeats: number;
  daysToExpiry: number | null;
}

type FilterMode = "all" | "expiring" | "over";

function SeatBar({ used, total }: { used: number; total: number | null }) {
  if (!total) {
    return <span className="text-[12px] text-muted-foreground">{used} / —</span>;
  }
  const pct = Math.min((used / total) * 100, 100);
  const barColor =
    used >= total
      ? "bg-destructive"
      : pct >= 80
      ? "bg-amber-500"
      : "bg-emerald-500";

  return (
    <div className="flex flex-col gap-1 min-w-[100px]">
      <span className="text-[12px] tabular-nums text-foreground">
        {used} / {total}
      </span>
      <div className="h-1.5 rounded-full bg-muted">
        <div
          className={cn("h-1.5 rounded-full transition-all", barColor)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function ExpiryBadge({ days }: { days: number | null }) {
  if (days === null) return <span className="text-muted-foreground text-[12px]">—</span>;
  if (days < 0)
    return <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-[11px]">หมดอายุแล้ว</Badge>;
  if (days <= 30)
    return <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-[11px]">{days} วัน</Badge>;
  if (days <= 60)
    return <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30 text-[11px]">{days} วัน</Badge>;
  return <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[11px]">ปกติ</Badge>;
}

function StatusBadge({ days }: { days: number | null }) {
  if (days === null)
    return <Badge className="bg-primary/15 text-primary border-primary/30 text-[11px]">Active</Badge>;
  if (days < 0)
    return <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-[11px]">Expired</Badge>;
  if (days <= 30)
    return <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-[11px]">Expiring Soon</Badge>;
  if (days <= 60)
    return <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/30 text-[11px]">Expiring Soon</Badge>;
  return <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[11px]">Active</Badge>;
}

export function SamTable({ licenses }: { licenses: SamLicenseRow[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");

  const totalCount = licenses.length;
  const expiringSoon = licenses.filter(
    (l) => l.daysToExpiry !== null && l.daysToExpiry >= 0 && l.daysToExpiry <= 30
  ).length;
  const overCapacity = licenses.filter(
    (l) => l.totalSeats !== null && l.usedSeats > l.totalSeats
  ).length;

  const filtered = useMemo(() => {
    let rows = licenses;
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(
        (l) =>
          l.softwareName?.toLowerCase().includes(q) ||
          l.publisher?.toLowerCase().includes(q) ||
          l.licenseType?.toLowerCase().includes(q)
      );
    }
    if (filter === "expiring") {
      rows = rows.filter(
        (l) => l.daysToExpiry !== null && l.daysToExpiry <= 60
      );
    } else if (filter === "over") {
      rows = rows.filter(
        (l) => l.totalSeats !== null && l.usedSeats > l.totalSeats
      );
    }
    return rows;
  }, [licenses, search, filter]);

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-4">
            <CardTitle className="text-[13px] font-medium text-muted-foreground">Total Licenses</CardTitle>
            <KeyRound className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-2xl font-bold text-foreground">{totalCount}</p>
            <p className="text-[12px] text-muted-foreground">รายการลิขสิทธิ์ทั้งหมด</p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-4">
            <CardTitle className="text-[13px] font-medium text-muted-foreground">หมดอายุภายใน 30 วัน</CardTitle>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className={cn("text-2xl font-bold", expiringSoon > 0 ? "text-amber-400" : "text-foreground")}>
              {expiringSoon}
            </p>
            <p className="text-[12px] text-muted-foreground">รายการที่ใกล้หมดอายุ</p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-4">
            <CardTitle className="text-[13px] font-medium text-muted-foreground">Over Capacity</CardTitle>
            <BarChart2 className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className={cn("text-2xl font-bold", overCapacity > 0 ? "text-destructive" : "text-foreground")}>
              {overCapacity}
            </p>
            <p className="text-[12px] text-muted-foreground">รายการที่เกินโควต้า</p>
          </CardContent>
        </Card>
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="ค้นหาซอฟต์แวร์..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
          />
        </div>

        <div className="flex gap-1.5">
          {(["all", "expiring", "over"] as FilterMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setFilter(mode)}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-all",
                filter === mode
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              {mode === "all" ? "ทั้งหมด" : mode === "expiring" ? "ใกล้หมดอายุ" : "เกินโควต้า"}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <Card className="border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Software Name
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Publisher
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Type
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Seats (used/total)
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  แผนก
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  วันหมดอายุ
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  สถานะ
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    ไม่พบข้อมูล
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-border/50 transition-colors hover:bg-foreground/[0.02]"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {row.softwareName ?? "—"}
                      </div>
                      {row.version && (
                        <div className="text-[11px] text-muted-foreground">v{row.version}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.publisher ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.licenseType ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <SeatBar used={row.usedSeats} total={row.totalSeats} />
                        {row.totalSeats !== null && row.usedSeats > row.totalSeats && (
                          <span className="text-[11px] font-semibold text-destructive">
                            เกินโควต้า
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.department?.name ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span className="text-muted-foreground">
                          {formatDate(row.expiryDate)}
                        </span>
                        <ExpiryBadge days={row.daysToExpiry} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge days={row.daysToExpiry} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
