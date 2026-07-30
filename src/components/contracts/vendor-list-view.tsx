"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, FileSignature, AlertTriangle, Wallet } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { StarRating } from "@/components/ui/star-rating";
import { cn, formatCurrency } from "@/lib/utils";
import { VendorQuickAddDialog } from "./vendor-quick-add-dialog";

export type VendorListRow = {
  id: number;
  name: string;
  contact: string | null;
  phone: string | null;
  rating: number | null;
  serviceType: string | null;
  contractCount: number;
  expiringCount: number;
  assetCount: number;
  totalValue: number;
};

export type ExpiringContract = {
  id: number;
  contractNo: string;
  title: string;
  vendorId: number;
  vendorLabel: string;
  value: number | null;
  daysLeft: number;
};

const accents = {
  primary: { text: "text-primary", iconWrap: "border-primary/30 bg-gradient-to-br from-primary/30 to-violet-500/5", icon: "text-primary", beam: "via-primary/60", glow: "rgba(60,120,255,0.28)" },
  emerald: { text: "text-emerald-600 dark:text-emerald-400", iconWrap: "border-emerald-500/25 bg-gradient-to-br from-emerald-500/30 to-teal-500/5", icon: "text-emerald-600 dark:text-emerald-400", beam: "via-emerald-500/60", glow: "rgba(16,185,129,0.26)" },
  amber: { text: "text-amber-600 dark:text-amber-400", iconWrap: "border-amber-500/25 bg-gradient-to-br from-amber-500/30 to-orange-500/5", icon: "text-amber-600 dark:text-amber-400", beam: "via-amber-500/60", glow: "rgba(245,158,11,0.24)" },
  violet: { text: "text-violet-600 dark:text-violet-400", iconWrap: "border-violet-500/25 bg-gradient-to-br from-violet-500/30 to-purple-500/5", icon: "text-violet-600 dark:text-violet-400", beam: "via-violet-500/60", glow: "rgba(139,92,246,0.26)" },
} as const;

function StatTile({ label, value, sub, icon: Icon, accent }: {
  label: string; value: string; sub: string; icon: React.ComponentType<{ className?: string }>; accent: (typeof accents)[keyof typeof accents];
}) {
  return (
    <div className="surface relative overflow-hidden p-5">
      <div className={cn("absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent", accent.beam)} />
      <div className="relative z-10 flex items-start justify-between">
        <div className="flex-1">
          <p className="mb-2 text-xs font-medium tracking-tight text-muted-foreground">{label}</p>
          <p className={cn("font-manrope text-3xl font-bold tabular-nums tracking-tight", accent.text)} style={{ textShadow: `0 0 22px ${accent.glow}` }}>{value}</p>
          <p className="mt-1.5 text-xs tracking-tight text-muted-foreground/80">{sub}</p>
        </div>
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border", accent.iconWrap)} style={{ boxShadow: `0 0 18px -4px ${accent.glow}, inset 0 1px 0 rgba(255,255,255,0.08)` }}>
          <Icon className={cn("h-[18px] w-[18px]", accent.icon)} />
        </div>
      </div>
    </div>
  );
}

function DaysLeftBadge({ days }: { days: number }) {
  const expired = days < 0;
  const urgent = !expired && days <= 60;
  return (
    <span className={cn("shrink-0 text-xs font-medium tabular-nums", expired ? "text-red-500" : urgent ? "text-amber-500" : "text-muted-foreground")}>
      {expired ? `หมดแล้ว ${Math.abs(days)} วัน` : `เหลือ ${days} วัน`}
    </span>
  );
}

export function VendorListView({ vendors, stats, expiring }: {
  vendors: VendorListRow[];
  stats: { activeVendorCount: number; activeContractCount: number; expiringSoonCount: number; totalContractValue: number };
  expiring: ExpiringContract[];
}) {
  const router = useRouter();

  const columns: Column<VendorListRow>[] = [
    {
      key: "name", label: "รหัส / ชื่อ", fixed: true, sortable: true,
      sortValue: (r) => r.name, filterText: (r) => `${r.name} ${r.contact ?? ""} ${r.phone ?? ""}`,
      render: (r) => (
        <div className="min-w-0">
          <p className="font-mono text-xs text-primary">V-{r.id}</p>
          <Link
            href={`/contracts/${r.id}`}
            onClick={(e) => e.stopPropagation()}
            className="block truncate text-xs font-medium text-foreground hover:text-primary hover:underline"
          >
            {r.name}
          </Link>
        </div>
      ),
    },
    { key: "serviceType", label: "ประเภทบริการ", sortable: true, sortValue: (r) => r.serviceType ?? "", render: (r) => <span className="block max-w-[14rem] truncate text-xs text-muted-foreground">{r.serviceType ?? "-"}</span> },
    {
      key: "contact", label: "ผู้ติดต่อ", render: (r) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-foreground">{r.contact || "-"}</p>
          {r.phone && <p className="truncate text-2xs text-muted-foreground">{r.phone}</p>}
        </div>
      ),
    },
    {
      key: "contractCount", label: "สัญญา", sortable: true, sortValue: (r) => r.contractCount,
      render: (r) => (
        <div>
          <span className="text-xs tabular-nums text-foreground">{r.contractCount}</span>
          {r.expiringCount > 0 && <p className="text-2xs text-amber-500">ใกล้หมด {r.expiringCount}</p>}
        </div>
      ),
    },
    { key: "assetCount", label: "ทรัพย์สินที่ดูแล", sortable: true, sortValue: (r) => r.assetCount, render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.assetCount} เครื่อง</span> },
    { key: "totalValue", label: "มูลค่าสัญญา", sortable: true, sortValue: (r) => r.totalValue, render: (r) => <span className="text-xs tabular-nums text-foreground">{formatCurrency(r.totalValue)}</span> },
    { key: "rating", label: "คะแนน", sortable: true, sortValue: (r) => r.rating ?? 0, render: (r) => <StarRating value={r.rating} readOnly size="sm" /> },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="ผู้ให้บริการที่ใช้งาน" value={stats.activeVendorCount.toLocaleString()} sub={`${vendors.length} รายทั้งหมด`} icon={Building2} accent={accents.primary} />
        <StatTile label="สัญญาที่ใช้งานอยู่" value={stats.activeContractCount.toLocaleString()} sub="ยังไม่หมดอายุ/ลบ" icon={FileSignature} accent={accents.emerald} />
        <StatTile label="ใกล้หมดอายุ (60 วัน)" value={stats.expiringSoonCount.toLocaleString()} sub={stats.expiringSoonCount > 0 ? "ควรต่ออายุ" : "ไม่มีรายการ"} icon={AlertTriangle} accent={accents.amber} />
        <StatTile label="มูลค่าสัญญารวม" value={formatCurrency(stats.totalContractValue)} sub="ทุกสัญญาที่ใช้งานอยู่" icon={Wallet} accent={accents.violet} />
      </div>

      {expiring.length > 0 && (
        <Card className="rounded-xl border border-red-500/30 bg-red-500/[0.06]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-red-500">
              <AlertTriangle className="h-4 w-4" /> สัญญาที่ต้องต่ออายุ ({expiring.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {expiring.map((c) => (
              <Link
                key={c.id}
                href={`/contracts/${c.vendorId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/20 bg-background/40 px-3 py-2 text-sm transition-colors hover:bg-background/70"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{c.title} <span className="font-mono text-2xs text-muted-foreground">{c.contractNo}</span></p>
                  <p className="text-2xs text-muted-foreground">{c.vendorLabel} · {formatCurrency(c.value)}</p>
                </div>
                <DaysLeftBadge days={c.daysLeft} />
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      <DataTable
        data={vendors}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="contract-vendors"
        exportName="contract-vendors"
        searchText={(r) => `${r.name} ${r.contact ?? ""} ${r.phone ?? ""} ${r.serviceType ?? ""}`}
        searchPlaceholder="ค้นหาชื่อผู้ให้บริการ..."
        onRowClick={(r) => router.push(`/contracts/${r.id}`)}
        statusOf={(r) => (r.expiringCount > 0 ? "expiring" : "all")}
        statusFilters={[
          { key: "all", label: "ทั้งหมด", count: vendors.length },
          { key: "expiring", label: "มีสัญญาใกล้หมด", count: vendors.filter((v) => v.expiringCount > 0).length },
        ]}
        emptyText="ยังไม่มีผู้ให้บริการ"
        toolbar={<VendorQuickAddDialog />}
      />
    </div>
  );
}
