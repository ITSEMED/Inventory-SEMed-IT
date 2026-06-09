import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Calendar } from "lucide-react";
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
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-foreground">
              ประกันใกล้หมดอายุ
            </CardTitle>
            <p className="text-xs text-muted-foreground">ภายใน 90 วันข้างหน้า</p>
          </div>
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {assets.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            ไม่มีอุปกรณ์ที่ประกันใกล้หมดใน 90 วัน
          </p>
        ) : (
          <>
            {assets.map((item) => {
              const days = item.warrantyEnd ? (daysUntil(item.warrantyEnd) ?? 999) : 999;
              const badge = getDaysBadge(days);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2.5 transition-colors hover:bg-muted/50"
                >
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-md",
                      days <= 30 ? "bg-red-500/10 text-red-400" :
                      days <= 60 ? "bg-amber-500/10 text-amber-400" :
                      "bg-sky-500/10 text-sky-400"
                    )}>
                      <Calendar className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-foreground">
                        {item.deviceName ?? item.assetId}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {item.brand ?? item.category?.nameTh ?? "-"}
                        {item.vendor ? ` · ${item.vendor.name}` : ""}
                        {item.warrantyEnd ? ` · ${formatDate(item.warrantyEnd)}` : ""}
                      </p>
                    </div>
                  </div>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </div>
              );
            })}
            <button className="w-full pt-1 text-center text-xs text-cyan-400 transition-colors hover:text-cyan-300">
              ดูทั้งหมด →
            </button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
