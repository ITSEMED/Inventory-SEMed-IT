"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, FileSignature, AlertTriangle, Wallet } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { StarRating } from "@/components/ui/star-rating";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { cn, formatCurrency } from "@/lib/utils";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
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
  expiredCount: number;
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

const accents = STAT_TILE_ACCENTS;

function DaysLeftBadge({ days }: { days: number }) {
  const expired = days < 0;
  const urgent = !expired && days <= CONTRACT_EXPIRY_WINDOW_DAYS;
  return (
    <span className={cn("shrink-0 text-xs font-medium tabular-nums", expired ? "text-destructive" : urgent ? "text-warm" : "text-muted-foreground")}>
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
          {r.expiredCount > 0 && <p className="text-2xs font-medium text-destructive">หมดอายุ {r.expiredCount}</p>}
          {r.expiringCount > 0 && <p className="text-2xs text-warm">ใกล้หมด {r.expiringCount}</p>}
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
        <StatTile label={`ใกล้หมดอายุ (${CONTRACT_EXPIRY_WINDOW_DAYS} วัน)`} value={stats.expiringSoonCount.toLocaleString()} sub={stats.expiringSoonCount > 0 ? "ควรต่ออายุ" : "ไม่มีรายการ"} icon={AlertTriangle} accent={accents.amber} />
        <StatTile label="มูลค่าสัญญารวม" value={formatCurrency(stats.totalContractValue)} sub="ทุกสัญญาที่ใช้งานอยู่" icon={Wallet} accent={accents.violet} />
      </div>

      {expiring.length > 0 && (
        <Card className="rounded-xl border border-destructive/30 bg-destructive/[0.06]">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" /> สัญญาที่ต้องต่ออายุ
            </CardTitle>
            <span className="rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-destructive">
              {expiring.length} ฉบับ
            </span>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {expiring.map((c) => (
              <Link
                key={c.id}
                href={`/contracts/${c.vendorId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/20 bg-background/40 px-3 py-2 text-sm transition-colors hover:bg-background/70"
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
      urlState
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
