"use client";

import dynamic from "next/dynamic";

/** โหลด recharts เฉพาะฝั่ง client แบบ lazy → ตัดออกจาก initial JS ของหน้า Dashboard */
/* fallback ต้องกิน col-span เท่ากับการ์ดจริง ไม่งั้นเลย์เอาต์กระโดดตอนโหลด chunk เสร็จ (CLS) */
const StatusFallback = () => <div className="h-[260px] animate-pulse rounded-xl bg-muted/30 lg:col-span-1" />;
const CategoryFallback = () => <div className="h-[260px] animate-pulse rounded-xl bg-muted/30 lg:col-span-2" />;

export const StatusChart = dynamic(
  () => import("./status-chart").then((m) => m.StatusChart),
  { ssr: false, loading: StatusFallback },
);

export const CategoryChart = dynamic(
  () => import("./category-chart").then((m) => m.CategoryChart),
  { ssr: false, loading: CategoryFallback },
);
