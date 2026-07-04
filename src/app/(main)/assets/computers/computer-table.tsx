"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Search, Filter, Download, Plus,
  ChevronUp, ChevronDown, Monitor,
  Shield, ShieldOff,
} from "lucide-react";
import { cn, formatDate, formatCurrency } from "@/lib/utils";
import type { Asset, AssetComputerSpec, Department, Site, Employee, Vendor } from "@prisma/client";

type ComputerWithRelations = Asset & {
  computerSpecs: AssetComputerSpec | null;
  department: Department | null;
  site: Site | null;
  assignedEmployee: Employee | null;
  vendor: Vendor | null;
};

type SortKey = "assetId" | "deviceName" | "assignedEmployee" | "warrantyEnd";

const statusConfig = {
  active:  { label: "ใช้งาน",  variant: "active"   as const },
  spare:   { label: "สำรอง",   variant: "spare"    as const },
  repair:  { label: "ส่งซ่อม", variant: "repair"   as const },
  retired: { label: "ยกเลิก",  variant: "retired"  as const },
  lost:    { label: "สูญหาย",  variant: "lost"     as const },
};

interface Props {
  data: ComputerWithRelations[];
  stats: { total: number; active: number; spare: number; repair: number; retired: number };
}

export function ComputerTable({ data, stats }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("assetId");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const perPage = 20;

  const filtered = data
    .filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      const q = search.toLowerCase();
      return (
        r.assetId.toLowerCase().includes(q) ||
        (r.deviceName ?? "").toLowerCase().includes(q) ||
        (r.assignedEmployee?.fullName ?? "").toLowerCase().includes(q) ||
        (r.department?.name ?? "").toLowerCase().includes(q) ||
        (r.brand ?? "").toLowerCase().includes(q) ||
        (r.series ?? "").toLowerCase().includes(q) ||
        (r.serialNo ?? "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      let av = "", bv = "";
      if (sortKey === "assetId")          { av = a.assetId; bv = b.assetId; }
      if (sortKey === "deviceName")       { av = a.deviceName ?? ""; bv = b.deviceName ?? ""; }
      if (sortKey === "assignedEmployee") { av = a.assignedEmployee?.fullName ?? ""; bv = b.assignedEmployee?.fullName ?? ""; }
      if (sortKey === "warrantyEnd")      { av = a.warrantyEnd?.toISOString() ?? ""; bv = b.warrantyEnd?.toISOString() ?? ""; }
      return sortDir === "asc" ? av.localeCompare(bv, "th") : bv.localeCompare(av, "th");
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paginated = filtered.slice((page - 1) * perPage, page * perPage);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  };

  const SortIcon = ({ col }: { col: SortKey }) =>
    sortKey === col
      ? sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />
      : <ChevronUp className="h-3 w-3 opacity-20" />;

  const filterButtons = [
    { key: "all",     label: "ทั้งหมด", count: stats.total },
    { key: "active",  label: "ใช้งาน",  count: stats.active },
    { key: "spare",   label: "สำรอง",   count: stats.spare },
    { key: "repair",  label: "ซ่อม",    count: stats.repair },
    { key: "retired", label: "ยกเลิก",  count: stats.retired },
  ];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterButtons.map((f) => (
            <button
              key={f.key}
              onClick={() => { setStatusFilter(f.key); setPage(1); }}
              className={cn(
                "flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium tracking-tight transition-all",
                statusFilter === f.key
                  ? "border-primary/40 bg-primary/10 text-primary glow-primary-sm"
                  : "border-border bg-card/50 text-muted-foreground hover:border-primary/20 hover:text-foreground"
              )}
            >
              {f.label}
              <span className={cn(
                "rounded-md px-1.5 py-0.5 text-[10px] tabular-nums",
                statusFilter === f.key ? "bg-primary/20" : "bg-muted"
              )}>
                {f.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="ค้นหา Asset ID, ชื่อ, ผู้ใช้..."
              className="h-9 w-56 rounded-xl border border-border bg-card/50 pl-9 pr-4 text-xs text-foreground placeholder:text-muted-foreground/70 backdrop-blur-sm transition-all focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs">
            <Filter className="h-3.5 w-3.5" /> ตัวกรอง
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          <Button variant="primary" size="sm" className="gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์
          </Button>
        </div>
      </div>

      {/* Empty state */}
      {filtered.length === 0 && (
        <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <Monitor className="h-10 w-10 text-muted-foreground/30" />
          <p className="text-sm text-muted-foreground">
            {data.length === 0
              ? "ยังไม่มีข้อมูลคอมพิวเตอร์ในระบบ"
              : "ไม่พบข้อมูลที่ค้นหา"}
          </p>
        </Card>
      )}

      {/* Table */}
      {filtered.length > 0 && (
        <Card className="hairline-top overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03]">
                  {(
                    [
                      { key: "assetId",          label: "Asset ID" },
                      { key: "deviceName",        label: "ชื่ออุปกรณ์" },
                      { key: null,                label: "Brand / รุ่น" },
                      { key: "assignedEmployee",  label: "ผู้ใช้งาน" },
                      { key: null,                label: "แผนก / สถานที่" },
                      { key: null,                label: "สเปค" },
                      { key: null,                label: "OS" },
                      { key: null,                label: "EDR" },
                      { key: null,                label: "สถานะ" },
                      { key: "warrantyEnd",       label: "ประกันหมด" },
                      { key: null,                label: "ราคา" },
                    ] as { key: SortKey | null; label: string }[]
                  ).map((col, i) => (
                    <th
                      key={i}
                      onClick={() => col.key && toggleSort(col.key)}
                      className={cn(
                        "px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground",
                        col.key && "cursor-pointer transition-colors hover:text-foreground"
                      )}
                    >
                      <div className="flex items-center gap-1">
                        {col.label}
                        {col.key && <SortIcon col={col.key} />}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((row) => {
                  const sc = statusConfig[row.status] ?? statusConfig.spare;
                  const spec = row.computerSpecs;
                  return (
                    <tr key={row.id} onClick={() => router.push(`/assets/item/${row.assetId}`)} className="group cursor-pointer transition-colors hover:bg-foreground/[0.03]">
                      {/* Asset ID */}
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs font-medium text-primary">{row.assetId}</span>
                      </td>

                      {/* Device Name */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-muted">
                            <Monitor className="h-3 w-3 text-muted-foreground" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-foreground">{row.deviceName ?? "-"}</p>
                            <p className="text-[10px] text-muted-foreground">{spec?.deviceType ?? "-"}</p>
                          </div>
                        </div>
                      </td>

                      {/* Brand / Series */}
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium text-foreground">{row.brand ?? "-"}</p>
                        <p className="max-w-[140px] truncate text-[10px] text-muted-foreground">{row.series ?? "-"}</p>
                      </td>

                      {/* User */}
                      <td className="px-4 py-3">
                        <span className="text-xs text-foreground">
                          {row.assignedEmployee?.fullName ?? <span className="text-muted-foreground">-</span>}
                        </span>
                      </td>

                      {/* Dept + Location */}
                      <td className="px-4 py-3">
                        <p className="text-xs text-foreground">{row.department?.name ?? "-"}</p>
                        <p className="text-[10px] text-muted-foreground">{row.location ?? "-"}</p>
                      </td>

                      {/* Spec */}
                      <td className="px-4 py-3">
                        <p className="text-[10px] text-muted-foreground">{spec?.cpu ?? "-"}</p>
                        <p className="text-[10px] text-muted-foreground">{spec?.ram ?? "-"}</p>
                      </td>

                      {/* OS License */}
                      <td className="px-4 py-3">
                        {spec?.osLicenseType ? (
                          <span className={cn(
                            "rounded-md border px-2 py-0.5 text-[10px] font-semibold",
                            spec.osLicenseType === "NONE" || spec.osLicenseType === "LINUX"
                              ? "border-zinc-500/20 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400"
                              : "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          )}>
                            {spec.osLicenseType}
                          </span>
                        ) : <span className="text-[10px] text-muted-foreground">-</span>}
                      </td>

                      {/* EDR */}
                      <td className="px-4 py-3">
                        {spec?.edrInstalled ? (
                          <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <Shield className="h-3.5 w-3.5" />
                            <span className="text-[10px]">ติดตั้ง</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-red-600 dark:text-red-400">
                            <ShieldOff className="h-3.5 w-3.5" />
                            <span className="text-[10px]">ยังไม่ติด</span>
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3">
                        <Badge variant={sc.variant}>{sc.label}</Badge>
                      </td>

                      {/* Warranty */}
                      <td className="px-4 py-3">
                        <span className="text-[10px] text-muted-foreground">
                          {row.warrantyEnd ? formatDate(row.warrantyEnd) : "-"}
                        </span>
                      </td>

                      {/* Price */}
                      <td className="px-4 py-3">
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {row.purchasePrice ? formatCurrency(Number(row.purchasePrice)) : "-"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">
              แสดง {Math.min((page - 1) * perPage + 1, filtered.length)}–{Math.min(page * perPage, filtered.length)} จาก {filtered.length} รายการ
            </p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-xs text-muted-foreground transition-colors hover:bg-foreground/[0.06] disabled:opacity-30"
              >
                ‹
              </button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const p = i + 1;
                return (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-lg text-xs transition-colors",
                      page === p
                        ? "bg-primary/10 text-primary ring-1 ring-primary/30"
                        : "text-muted-foreground hover:bg-foreground/[0.06]"
                    )}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-xs text-muted-foreground transition-colors hover:bg-foreground/[0.06] disabled:opacity-30"
              >
                ›
              </button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
