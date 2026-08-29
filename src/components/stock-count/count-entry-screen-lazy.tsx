"use client";

import dynamic from "next/dynamic";

// html5-qrcode (~250KB) อยู่หลัง CountEntryScreen เสมอ — entry/page.tsx เป็น Server Component
// เรียก next/dynamic ssr:false ตรงๆ ไม่ได้ (ข้อจำกัดของ Next.js App Router) จึงต้องมี wrapper
// client component ชั้นนี้คั่นไว้ก่อน — pattern เดียวกับ count-screen-lazy.tsx (/stocktake)
export const CountEntryScreen = dynamic(
  () => import("./count-entry-screen").then((m) => m.CountEntryScreen),
  { ssr: false, loading: () => <div className="h-40 animate-pulse rounded-xl bg-muted/30" /> },
);
