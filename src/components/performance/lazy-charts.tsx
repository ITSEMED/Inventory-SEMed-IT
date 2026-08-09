"use client";

import dynamic from "next/dynamic";

/**
 * โหลด recharts เฉพาะฝั่ง client แบบ lazy → ตัดออกจาก initial JS ของหน้า /performance
 * (แพทเทิร์นเดียวกับ src/components/reports/lazy-charts.tsx)
 *
 * ⚠️ skeleton ต้องกันที่ให้เท่าของจริง (maxWidth 430 · aspect 1 · minHeight 360 ตาม SkillRadar)
 * ไม่งั้นเนื้อหาใต้กราฟจะกระโดดตอนกราฟโหลดเสร็จ
 */
const Fallback = () => (
  <div
    className="mx-auto w-full animate-pulse rounded-xl bg-muted/30"
    style={{ maxWidth: 430, aspectRatio: "1", minHeight: 360 }}
  />
);

export const SkillRadar = dynamic(
  () => import("./skill-radar").then((m) => m.SkillRadar),
  { ssr: false, loading: Fallback },
);
