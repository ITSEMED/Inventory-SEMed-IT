"use client";

import Link from "@/components/ui/link";
import { Cpu, MonitorSmartphone } from "lucide-react";
import { formatCurrency, employeeDisplayName } from "@/lib/utils";
import { StatusBadge } from "@/components/assets/asset-table-shared";
import type { AssetRow } from "@/components/assets/asset-list-table";

/** Card/grid view for the computers list — same filtered/sorted/paginated
 *  rows the table shows, just rendered as visual cards with a photo. */
export function ComputerCardGrid({ data }: { data: AssetRow[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {data.map((r) => (
        <ComputerCard key={r.id} asset={r} />
      ))}
    </div>
  );
}

function ComputerCard({ asset: r }: { asset: AssetRow }) {
  const brandSeries = [r.brand, r.series].filter(Boolean).join(" ");
  return (
    <Link
      href={`/assets/item/${r.assetId}`}
      className="group block rounded-xl border border-border bg-card overflow-hidden transition-all hover:border-primary/30 hover:shadow-lg cursor-pointer"
    >
      <div className="relative aspect-video w-full bg-muted">
        {r.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={r.photoUrl}
            alt={r.deviceName ?? r.assetId}
            className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-muted-foreground/40">
            <Cpu className="h-8 w-8" />
          </div>
        )}
        <div className="absolute right-2 top-2">
          <StatusBadge status={r.status} />
        </div>
      </div>

      <div className="space-y-2 p-3.5">
        <div>
          <p className="truncate text-sm font-semibold text-foreground">
            {r.deviceName ?? r.itemType ?? "-"}
          </p>
          <p className="font-mono text-xs font-medium text-primary">{r.assetId}</p>
          <p className="truncate text-xs text-muted-foreground">{brandSeries || "-"}</p>
        </div>

        <div className="space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5 truncate">
            <MonitorSmartphone className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {[r.department?.name, r.location].filter(Boolean).join(" · ") || "-"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate">{r.assignedEmployee ? employeeDisplayName(r.assignedEmployee.fullName, r.assignedEmployee.nickname) : "ยังไม่มีผู้ใช้งาน"}</span>
            <span className="shrink-0 tabular-nums text-foreground">
              {r.purchasePrice != null ? formatCurrency(r.purchasePrice) : "-"}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
