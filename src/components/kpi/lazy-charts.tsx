"use client";

import dynamic from "next/dynamic";

/** โหลด recharts เฉพาะฝั่ง client แบบ lazy — ตัดออกจาก initial JS ของหน้า KPI */
const TrendFallback = () => <div className="h-56 w-full animate-pulse rounded-xl bg-muted/30" />;

export const KpiTrendChart = dynamic(
  () => import("./kpi-trend-chart").then((m) => m.KpiTrendChart),
  { ssr: false, loading: TrendFallback },
);
