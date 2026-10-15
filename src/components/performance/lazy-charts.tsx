"use client";

import dynamic from "next/dynamic";

/**
 * โหลด recharts เฉพาะฝั่ง client แบบ lazy → ตัดออกจาก initial JS ของหน้า /performance
 * (แพทเทิร์นเดียวกับ src/components/reports/lazy-charts.tsx)
 *
 * ⚠️ skeleton ต้องกันที่ให้เท่าของจริง (maxWidth 430 · aspect 1 · minHeight 240 ตาม SkillRadar — ห้ามสูงกว่าความกว้างการ์ดบนมือถือ ไม่งั้น aspect-ratio ดันความกว้างจนล้นจอ)
 * ไม่งั้นเนื้อหาใต้กราฟจะกระโดดตอนกราฟโหลดเสร็จ
 */
const Fallback = () => (
  <span
    className="nx-sk"
    style={{ width: "100%", maxWidth: 430, margin: "0 auto", aspectRatio: "1", minHeight: 240 }}
  />
);

export const SkillRadar = dynamic(
  () => import("./skill-radar").then((m) => m.SkillRadar),
  { ssr: false, loading: Fallback },
);
