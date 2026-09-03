"use client";

import dynamic from "next/dynamic";

/** โหลด recharts เฉพาะฝั่ง client แบบ lazy — ตัดออกจาก initial JS ของหน้า KPI */
const TrendFallback = () => <div className="h-56 w-full animate-pulse rounded-xl bg-muted/30" />;

export const KpiTrendChart = dynamic(
  () => import("./kpi-trend-chart").then((m) => m.KpiTrendChart),
  { ssr: false, loading: TrendFallback },
);

export const KpiPortfolioTrendChart = dynamic(
  () => import("./kpi-portfolio-trend-chart").then((m) => m.KpiPortfolioTrendChart),
  { ssr: false, loading: TrendFallback },
);

const DonutFallback = () => <div className="h-44 w-full animate-pulse rounded-xl bg-muted/30" />;

export const KpiStatusDonut = dynamic(
  () => import("./kpi-status-donut").then((m) => m.KpiStatusDonut),
  { ssr: false, loading: DonutFallback },
);
