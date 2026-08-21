"use client";

import dynamic from "next/dynamic";

/** โหลด recharts เฉพาะฝั่ง client แบบ lazy → ตัด recharts ออกจาก initial JS ของหน้างบประมาณ */
const Fallback = () => <div className="h-64 w-full animate-pulse rounded-xl bg-muted/30" />;

export const CumulativeLine = dynamic(() => import("./budget-charts").then((m) => m.CumulativeLine), { ssr: false, loading: Fallback });
export const CategoryDonut = dynamic(() => import("./budget-charts").then((m) => m.CategoryDonut), { ssr: false, loading: Fallback });
export const PlanActualBars = dynamic(() => import("./budget-charts").then((m) => m.PlanActualBars), { ssr: false, loading: Fallback });
export const YearlyBars = dynamic(() => import("./budget-charts").then((m) => m.YearlyBars), { ssr: false, loading: Fallback });
export const ProjectTrendLine = dynamic(() => import("./budget-charts").then((m) => m.ProjectTrendLine), { ssr: false, loading: Fallback });
export const ProjectPlanActualBars = dynamic(() => import("./budget-charts").then((m) => m.ProjectPlanActualBars), { ssr: false, loading: Fallback });
export const ProjectStatusDonut = dynamic(() => import("./budget-charts").then((m) => m.ProjectStatusDonut), { ssr: false, loading: Fallback });
