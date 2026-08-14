import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertTriangle, Calendar, ShieldCheck } from "lucide-react";
import { cn, formatDate, daysUntil } from "@/lib/utils";
import type { Asset, AssetCategory, Vendor } from "@prisma/client";

type AssetWithRels = Asset & {
  category: AssetCategory | null;
  vendor: Vendor | null;
};

interface Props {
  assets: AssetWithRels[];
}

function getDaysBadge(days: number) {
  if (days <= 30) return { label: `${days} วัน`, variant: "lost" as const };
  if (days <= 60) return { label: `${days} วัน`, variant: "repair" as const };
  return { label: `${days} วัน`, variant: "spare" as const };
}

export function WarrantyAlert({ assets }: Props) {
  return (
    <div className="surface relative overflow-hidden">
      {/* amber hairline */}
      <div className="pointer-events-none absolute inset-x-[12%] top-0 h-px bg-gradient-to-r from-transparent via-amber-500/50 to-transparent" />

      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">ประกันใกล้หมดอายุ</h2>
          <p className="text-xs tracking-tight text-muted-foreground">ภายใน 90 วันข้างหน้า</p>
        </div>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
        </div>
      </div>

      {/* Content */}
      <div className="space-y-2 p-4">
        {assets.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" />}
            title="ไม่มีอุปกรณ์ที่ประกันใกล้หมด"
            description="ไม่มีรายการภายใน 90 วันข้างหน้า"
          />
        ) : (
          <>
            {assets.map((item) => {
              const days = item.warrantyEnd ? (daysUntil(item.warrantyEnd) ?? 999) : 999;
              const badge = getDaysBadge(days);
              return (
                <Link
                  key={item.id}
                  href={`/assets/item/${item.assetId}`}
                  className="flex items-center justify-between rounded-xl border border-border bg-background/40 px-3 py-2.5 transition-colors duration-200 hover:border-primary/30 hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
                      days <= 30 ? "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400" :
                      days <= 60 ? "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400" :
                      "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                    )}>
                      <Calendar className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold tracking-tight text-foreground">
                        {item.deviceName ?? item.assetId}
                        <span className="ml-1.5 font-mono text-2xs font-normal text-primary/70">{item.assetId}</span>
                      </p>
                      <p className="text-xs tracking-tight text-muted-foreground">
                        <span className="text-foreground/70">{item.category?.nameTh ?? "-"}</span>
                        {item.brand ? ` · ${item.brand}` : ""}
                        {item.vendor ? ` · ${item.vendor.name}` : ""}
                        {item.warrantyEnd ? ` · ${formatDate(item.warrantyEnd)}` : ""}
                      </p>
                    </div>
                  </div>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </Link>
              );
            })}
            <Link href="/alerts" className="block w-full rounded-lg pt-2 text-center text-xs font-medium tracking-tight text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
              ดูทั้งหมด →
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
