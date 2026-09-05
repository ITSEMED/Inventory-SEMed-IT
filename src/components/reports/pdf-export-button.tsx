"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import type { ReportSpec } from "@/lib/export/report-document";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";
import { FontSizePicker } from "@/components/reports/font-size-picker";

export function PdfExportButton({ spec, name, label }: { spec: ReportSpec; name: string; label?: string }) {
  const [loading, setLoading] = useState(false);
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();
  async function onExport() {
    setLoading(true);
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      // page อื่น ๆ (ขนาด/แนวกระดาษ) คงของรายงานนั้นไว้เสมอ — แต่ละรายงานจูนมาเองแล้ว ทับได้เฉพาะ fontPt
      await downloadReportPdf({ ...spec, inkSaver, page: { ...spec.page, fontPt } }, name.endsWith(".pdf") ? name : `${name}.pdf`);
    } catch (e) {
      console.error("report pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="inline-flex items-center gap-2">
      <FontSizePicker value={fontPt} onChange={setFontPt} />
      <InkSaverToggle value={inkSaver} onChange={setInkSaver} />
      <button
        onClick={onExport}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <FileText className="h-3.5 w-3.5" aria-hidden /> {loading ? "กำลังสร้าง…" : (label ?? "ดาวน์โหลด PDF")}
      </button>
    </div>
  );
}
