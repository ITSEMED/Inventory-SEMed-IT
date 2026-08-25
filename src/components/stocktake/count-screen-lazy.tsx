"use client";

import dynamic from "next/dynamic";

// html5-qrcode (~250KB) อยู่หลัง CountScreen เสมอ (import ตรงๆ ที่หัวไฟล์ count-screen.tsx) — แต่การนับ
// สต๊อกทำได้ 2 แบบคือสแกนกล้องหรือ "เลือกจากรายการ" ไม่ใช่ทุกรอบตรวจนับจะสแกนจริง
// count/page.tsx เป็น Server Component เรียก next/dynamic ssr:false ตรงๆ ไม่ได้ (ข้อจำกัดของ Next.js
// App Router) จึงต้องมี wrapper client component ชั้นนี้คั่นไว้ก่อน — pattern เดียวกับ lazy-charts.tsx
export const CountScreen = dynamic(
  () => import("./count-screen").then((m) => m.CountScreen),
  { ssr: false, loading: () => <div className="h-40 animate-pulse rounded-xl bg-muted/30" /> },
);
