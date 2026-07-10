"use client";

import dynamic from "next/dynamic";

/** โหลด recharts เฉพาะฝั่ง client แบบ lazy → ตัดออกจาก initial JS ของหน้า Dashboard */
const Fallback = () => <div className="h-[260px] animate-pulse rounded-xl bg-muted/30" />;

export const StatusChart = dynamic(
  () => import("./status-chart").then((m) => m.StatusChart),
  { ssr: false, loading: Fallback },
);

export const CategoryChart = dynamic(
  () => import("./category-chart").then((m) => m.CategoryChart),
  { ssr: false, loading: Fallback },
);
