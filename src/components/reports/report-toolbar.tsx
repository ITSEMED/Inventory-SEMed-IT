"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Printer, Calendar, FileSpreadsheet } from "lucide-react";
import { PERIOD_LABEL } from "@/lib/report-range";

/** แถบเลือกช่วงเวลา + ปุ่มพิมพ์/บันทึก PDF + Excel (ซ่อนตอนพิมพ์ด้วย .no-print) */
export function ReportToolbar({ basePath, period, from, to, excelRows, excelName }: {
  basePath: string; period: string; from?: string; to?: string;
  excelRows?: Record<string, unknown>[]; excelName?: string;
}) {
  const router = useRouter();
  const [cf, setCf] = useState(from ?? "");
  const [ct, setCt] = useState(to ?? "");
  const [exporting, setExporting] = useState(false);
  const go = (p: string, extra = "") => router.push(`${basePath}?period=${p}${extra}`);

  async function exportExcel() {
    if (!excelRows?.length) return;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.json_to_sheet(excelRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "report");
      XLSX.writeFile(wb, `${excelName ?? "report"}.xlsx`);
    } finally { setExporting(false); }
  }

  return (
    <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/50 p-3">
      <span className="mr-1 text-xs font-medium text-muted-foreground">ช่วงเวลา</span>
      {(["today", "week", "month", "year"] as const).map((p) => (
        <button key={p} onClick={() => go(p)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${period === p ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card/50 text-muted-foreground hover:text-foreground"}`}>
          {PERIOD_LABEL[p]}
        </button>
      ))}
      <div className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1">
        <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
        <input type="date" value={cf} onChange={(e) => setCf(e.target.value)} className="bg-transparent text-xs text-foreground outline-none" />
        <span className="text-xs text-muted-foreground">–</span>
        <input type="date" value={ct} onChange={(e) => setCt(e.target.value)} className="bg-transparent text-xs text-foreground outline-none" />
        <button onClick={() => cf && ct && go("custom", `&from=${cf}&to=${ct}`)}
          className={`rounded px-2 py-0.5 text-xs font-medium ${period === "custom" ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>ใช้</button>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {excelRows && (
          <button onClick={exportExcel} disabled={exporting || !excelRows.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
            <FileSpreadsheet className="h-3.5 w-3.5" /> {exporting ? "กำลังส่งออก..." : "Excel"}
          </button>
        )}
        <button onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:brightness-110">
          <Printer className="h-3.5 w-3.5" /> พิมพ์ / บันทึก PDF
        </button>
      </div>
    </div>
  );
}
