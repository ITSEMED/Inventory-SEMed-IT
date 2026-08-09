"use client";

import { Card } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { TrendingDown, AlertTriangle, RefreshCw } from "lucide-react";

interface CategoryStat {
  name: string;
  count: number;
  nbv: number;
}

interface DepreciationSummaryProps {
  totalNBV: number;
  refreshCount: number;
  warnCount: number;
  totalAssets: number;
  byCategory: CategoryStat[];
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
  accent?: "cyan" | "amber" | "red";
}) {
  const iconCls =
    accent === "red"
      ? "border-red-500/25 bg-red-500/10 text-red-400"
      : accent === "amber"
      ? "border-amber-500/25 bg-amber-500/10 text-amber-400"
      : "border-primary/25 bg-primary/10 text-primary";

  return (
    <Card className="surface-interactive p-5">
      <div className="flex items-center gap-3">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl border ${iconCls}`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            {label}
          </p>
          <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">
            {value}
          </p>
          {sub && (
            <p className="text-xs text-muted-foreground">{sub}</p>
          )}
        </div>
      </div>
    </Card>
  );
}

export function DepreciationSummary({
  totalNBV,
  refreshCount,
  warnCount,
  totalAssets,
  byCategory,
}: DepreciationSummaryProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          icon={TrendingDown}
          label="มูลค่าปัจจุบันสุทธิ (NBV)"
          value={formatCurrency(totalNBV)}
          sub={`จาก ${totalAssets} ชิ้นที่มีราคาซื้อ`}
          accent="cyan"
        />
        <StatCard
          icon={RefreshCw}
          label="อุปกรณ์ต้องเปลี่ยน"
          value={refreshCount.toLocaleString("th-TH")}
          sub="lifeRatio >= 100%"
          accent="red"
        />
        <StatCard
          icon={AlertTriangle}
          label="อุปกรณ์เตือน"
          value={warnCount.toLocaleString("th-TH")}
          sub="lifeRatio 80–99%"
          accent="amber"
        />
      </div>

      {byCategory.length > 0 && (
        <Card className="p-5">
          <h2 className="mb-4 font-manrope text-sm font-semibold text-foreground">
            NBV แยกตามประเภทอุปกรณ์
          </h2>
          <div className="space-y-2">
            {byCategory.map((cat) => (
              <div
                key={cat.name}
                className="flex items-center justify-between rounded-lg border border-border-strong bg-card/40 px-3 py-2 text-sm"
              >
                <span className="text-foreground">{cat.name}</span>
                <div className="flex items-center gap-4 text-right">
                  <span className="text-xs text-muted-foreground">
                    {cat.count} ชิ้น
                  </span>
                  <span className="font-manrope font-semibold tabular-nums text-primary">
                    {formatCurrency(cat.nbv)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
