"use client";

import dynamic from "next/dynamic";

/** โหลด recharts เฉพาะฝั่ง client แบบ lazy → ตัดออกจาก initial JS ของหน้ารายงาน */
const Fallback = () => <div className="h-[260px] animate-pulse rounded-xl bg-muted/30" />;

export const BarReport = dynamic(
  () => import("./report-charts").then((m) => m.BarReport),
  { ssr: false, loading: Fallback },
);

export const BudgetForecastChart = dynamic(
  () => import("./budget-forecast-chart").then((m) => m.BudgetForecastChart),
  { ssr: false, loading: Fallback },
);

export const MaintenanceForecastChart = dynamic(
  () => import("./maintenance-forecast-chart").then((m) => m.MaintenanceForecastChart),
  { ssr: false, loading: Fallback },
);

export const PieReport = dynamic(
  () => import("./report-charts").then((m) => m.PieReport),
  { ssr: false, loading: Fallback },
);
