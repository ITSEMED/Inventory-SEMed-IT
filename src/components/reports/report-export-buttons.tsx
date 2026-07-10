"use client";

import { useState } from "react";
import { Printer, FileSpreadsheet } from "lucide-react";

/** ปุ่ม Export Excel + พิมพ์/PDF (ไม่มีตัวเลือกช่วงเวลา — สำหรับรายงาน snapshot) */
export function ReportExportButtons({ rows, name }: { rows: Record<string, unknown>[]; name: string }) {
  const [exporting, setExporting] = useState(false);
  async function exportExcel() {
    if (!rows.length) return;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "report");
      XLSX.writeFile(wb, `${name}.xlsx`);
    } finally { setExporting(false); }
  }
  return (
    <div className="no-print flex items-center gap-2">
      <button onClick={exportExcel} disabled={exporting || !rows.length}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
        <FileSpreadsheet className="h-3.5 w-3.5" /> {exporting ? "กำลังส่งออก..." : "Excel"}
      </button>
      <button onClick={() => window.print()}
        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110">
        <Printer className="h-3.5 w-3.5" /> พิมพ์ / บันทึก PDF
      </button>
    </div>
  );
}
