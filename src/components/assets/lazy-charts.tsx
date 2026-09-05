"use client";

import dynamic from "next/dynamic";

/** โหลด recharts เฉพาะฝั่ง client แบบ lazy — หน้า server ต้อง import จากไฟล์นี้เท่านั้น ห้าม import
 *  จาก asset-repair-trend-chart.tsx ตรงๆ (ความสูง fallback ต้องเท่ากับกราฟจริงกัน layout shift) */
const TrendFallback = () => <div className="h-64 w-full animate-pulse rounded-xl bg-muted/30" />;

export const AssetRepairTrendChart = dynamic(
  () => import("./asset-repair-trend-chart").then((m) => m.AssetRepairTrendChart),
  { ssr: false, loading: TrendFallback },
);
