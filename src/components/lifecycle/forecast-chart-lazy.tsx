"use client";

import dynamic from "next/dynamic";

/** lazy recharts → ตัดออกจาก initial JS ของหน้า /reports/lifecycle */
const Fallback = () => <span className="nx-sk nxrt-chart" />;

export const ForecastChart = dynamic(() => import("./forecast-chart").then((m) => m.ForecastChart), { ssr: false, loading: Fallback });
