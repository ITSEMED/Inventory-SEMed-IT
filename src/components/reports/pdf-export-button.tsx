"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import type { ReportSpec } from "@/lib/export/report-document";

export function PdfExportButton({ spec, name, label }: { spec: ReportSpec; name: string; label?: string }) {
  const [loading, setLoading] = useState(false);
  async function onExport() {
    setLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf(spec, name.endsWith(".pdf") ? name : `${name}.pdf`);
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <button
      onClick={onExport}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <FileText className="h-3.5 w-3.5" aria-hidden /> {loading ? "กำลังสร้าง…" : (label ?? "ดาวน์โหลด PDF")}
    </button>
  );
}
