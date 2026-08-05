"use client";

import { BackButton } from "@/components/assets/back-button";

// backFallback เดิม = "/assets" ซึ่งไม่มีหน้าอยู่จริง (404) — ใช้ default เดียวกับ BackButton เอง
export function PrintButton({ children, hidePrint = false, backFallback = "/dashboard" }: { children?: React.ReactNode; hidePrint?: boolean; backFallback?: string }) {
  return (
    // pl-16: มือถือมีปุ่มแฮมเบอร์เกอร์ของเมนูลอย fixed อยู่มุมซ้ายบน ทับปุ่มตัวแรกของแถบนี้พอดี
    // (แพตเทิร์นเดียวกับ pl-14 ใน TopBar) — จอ md ขึ้นไปเมนูกางอยู่แล้ว ไม่ต้องเว้น
    <div className="print:hidden flex flex-wrap items-center gap-3 border-b bg-gray-100 py-3 pl-16 pr-4 md:pl-4">
      {!hidePrint && (
        <button
          onClick={() => window.print()}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          🖨️ พิมพ์
        </button>
      )}
      {children}
      {/* javascript:history.back() เดิมพังถ้ามี CSP และ no-op ถ้าเปิดในแท็บใหม่ (history ว่าง) —
          BackButton เช็ค history.length ก่อนแล้ว fallback ไปหน้าที่กำหนด */}
      <div className="ml-auto">
        <BackButton fallback={backFallback} label="กลับ" />
      </div>
    </div>
  );
}
