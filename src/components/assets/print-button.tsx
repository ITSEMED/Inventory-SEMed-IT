"use client";

import { BackButton } from "@/components/assets/back-button";

export function PrintButton({ children, hidePrint = false, backFallback = "/assets" }: { children?: React.ReactNode; hidePrint?: boolean; backFallback?: string }) {
  return (
    <div className="print:hidden flex items-center gap-3 border-b bg-gray-100 px-4 py-3">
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
