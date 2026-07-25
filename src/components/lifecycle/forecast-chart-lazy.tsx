"use client";

import dynamic from "next/dynamic";

/** lazy recharts → ตัดออกจาก initial JS ของหน้า /reports/lifecycle */
const Fallback = () => <div className="h-64 w-full animate-pulse rounded-xl bg-muted/30" />;

export const ForecastChart = dynamic(() => import("./forecast-chart").then((m) => m.ForecastChart), { ssr: false, loading: Fallback });
