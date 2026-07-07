"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn, formatDate } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Search, Trash2, Phone, Building2 } from "lucide-react";
import { SoftwareDashboard } from "./software-dashboard";
import { SoftwareFormDialog, type SoftwareFormInit } from "./software-form-dialog";
import { LicenseKeysDialog, type KeyLite } from "./license-keys-dialog";
import { deleteSoftware } from "@/lib/actions/software";

export interface SamLicenseRow {
  id: number;
  assetId: string | null;
  softwareName: string | null;
  licenseType: string | null;
  licenseKey: string | null;
  totalSeats: number | null;
  publisher: string | null;
  version: string | null;
  logoUrl: string | null;
  vendorName: string | null;
  vendorContact: string | null;
  expiryDate: string | null;
  purchaseDate: string | null;
  purchasePrice: number | null;
  notes: string | null;
  departmentId: number | null;
  department: { id: number; name: string } | null;
  usedSeats: number;
  daysToExpiry: number | null;
  keys: KeyLite[];
}

type Computer = { id: number; assetId: string; deviceName: string | null };

function toFormInit(r: SamLicenseRow): SoftwareFormInit {
  return {
    id: r.id, softwareName: r.softwareName, publisher: r.publisher, version: r.version,
    licenseType: r.licenseType, licenseKey: r.licenseKey, totalSeats: r.totalSeats,
    vendorName: r.vendorName, vendorContact: r.vendorContact, departmentId: r.departmentId,
    purchaseDate: r.purchaseDate, expiryDate: r.expiryDate, purchasePrice: r.purchasePrice,
    notes: r.notes, logoUrl: r.logoUrl,
  };
}

function DeleteSoftwareButton({ id, name }: { id: number; name: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost" size="sm" className="gap-1 text-[11px] text-destructive" disabled={pending}
      onClick={() => {
        if (!confirm(`ลบซอฟต์แวร์ "${name ?? ""}" ?`)) return;
        start(async () => {
          const r = await deleteSoftware(id);
          if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
        });
      }}
    >
      <Trash2 className="h-3.5 w-3.5" />
    </Button>
  );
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

export function SamTable({ licenses, departments, computers }: { licenses: SamLicenseRow[]; departments: { id: number; name: string }[]; computers: Computer[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");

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
      {/* Header + Add */}
      <div className="flex items-center justify-between">
        <h2 className="font-manrope text-base font-semibold">แดชบอร์ดค่าใช้จ่ายซอฟต์แวร์</h2>
        <SoftwareFormDialog departments={departments} />
      </div>

      {/* Expense dashboard */}
      <SoftwareDashboard licenses={licenses} />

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
                  Software
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Publisher
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Vendor
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Type
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Seats
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  ราคา
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  วันหมดอายุ
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  สถานะ
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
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
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                          {row.logoUrl
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={row.logoUrl} alt="" className="h-full w-full object-contain" />
                            : <span className="text-[11px] font-semibold text-muted-foreground">{(row.softwareName ?? "?").slice(0, 2).toUpperCase()}</span>}
                        </div>
                        <div>
                          <div className="font-medium text-foreground">{row.softwareName ?? "—"}</div>
                          {row.version && <div className="text-[11px] text-muted-foreground">v{row.version}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.publisher ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      {row.vendorName ? (
                        <div>
                          <div className="flex items-center gap-1 text-[12px] text-foreground"><Building2 className="h-3 w-3 text-muted-foreground" />{row.vendorName}</div>
                          {row.vendorContact && <div className="flex items-center gap-1 text-[11px] text-muted-foreground"><Phone className="h-2.5 w-2.5" />{row.vendorContact}</div>}
                        </div>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.licenseType ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <SeatBar used={row.usedSeats} total={row.totalSeats} />
                        {row.totalSeats !== null && row.usedSeats > row.totalSeats && (
                          <span className="text-[11px] font-semibold text-destructive">เกินโควต้า</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {row.purchasePrice != null ? `฿${row.purchasePrice.toLocaleString("th-TH", { maximumFractionDigits: 0 })}` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span className="text-muted-foreground">{formatDate(row.expiryDate)}</span>
                        <ExpiryBadge days={row.daysToExpiry} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge days={row.daysToExpiry} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <LicenseKeysDialog licenseId={row.id} softwareName={row.softwareName} keys={row.keys} computers={computers} />
                        <SoftwareFormDialog init={toFormInit(row)} departments={departments} trigger="edit" />
                        <DeleteSoftwareButton id={row.id} name={row.softwareName} />
                      </div>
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
