"use client";

import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { downloadXlsxSingle } from "@/lib/export/xlsx";

/**
 * ปุ่ม Excel ของแท็บ "คำร้องทั้งหมด" — แยกจาก <ReportToolbar> ที่อยู่นอก <Suspense> (page.tsx) เพราะ
 * แถวข้อมูล (rows) มีอยู่แค่ในนี้ ที่ที่ข้อมูลโหลดเสร็จแล้วเท่านั้น — เอา excelRows ไปให้ ReportToolbar
 * ตรง ๆ ไม่ได้ (มันเรนเดอร์ก่อนข้อมูลจะพร้อมเสมอ ตามที่ตั้งใจไว้กันหน้ากะพริบ)
 */
export function ExcelExportButton({ rows, name }: { rows: Record<string, unknown>[]; name: string }) {
  const [exporting, setExporting] = useState(false);
  async function exportExcel() {
    if (!rows.length) return;
    setExporting(true);
    try {
      await downloadXlsxSingle(name, "requests", rows);
    } finally { setExporting(false); }
  }
  return (
    <button
      type="button"
      onClick={exportExcel}
      disabled={exporting || rows.length === 0}
      className="no-print inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 sm:min-h-9"
    >
      <FileSpreadsheet className="h-3.5 w-3.5" /> {exporting ? "กำลังส่งออก..." : "ส่งออก Excel"}
    </button>
  );
}
