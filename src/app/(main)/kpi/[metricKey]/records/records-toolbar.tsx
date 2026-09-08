"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download, FileDown, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadCsv } from "@/lib/export/csv";
import type { ReportSpec } from "@/lib/export/report-document";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { useReportFontPt } from "@/lib/export/use-report-font-pt";
import { FontSizePicker } from "@/components/reports/font-size-picker";
import { InkSaverToggle } from "@/components/reports/ink-saver-toggle";
import type { KpiRecord } from "@/lib/kpi/compute";

/**
 * แถบเครื่องมือของหน้า "ดูรายการทั้งปี" — CSV (ข้อมูลดิบ) + PDF จริง (react-pdf, เทมเพลตเดียวกับ
 * รายงานอื่นทั้งระบบ) แทนปุ่ม "พิมพ์" เดิมที่เรียก window.print() ตรงๆ (2569-09-07, ผ่าน /grill-with-docs
 * — ดูเหตุผลเต็มที่คอมเมนต์ buildKpiRecordsSpec ใน report-specs.ts) "พิมพ์" ที่นี่พิมพ์ไฟล์ PDF
 * ตัวเดียวกับที่ดาวน์โหลด ไม่ใช่พิมพ์หน้าเว็บอีกต่อไป — ตามแพทเทิร์นเดียวกับ ReportToolbar
 */
export function RecordsToolbar({
  metricName,
  columns,
  periods,
  pdfSpec,
  pdfName,
}: {
  metricName: string;
  columns: string[];
  periods: { label: string; records: KpiRecord[] }[];
  pdfSpec: ReportSpec;
  pdfName: string;
}) {
  const [csvBusy, setCsvBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<"" | "download" | "print">("");
  const [inkSaver, setInkSaver] = useInkSaver();
  const [fontPt, setFontPt] = useReportFontPt();

  function handleCsv() {
    setCsvBusy(true);
    try {
      const headers = ["งวด", "รายการ", "ผล", "นับเข้าช่อง", ...columns];
      const rows = periods.flatMap((p) =>
        p.records.map((r) => [p.label, r.label, r.outcomeLabel, r.countsToward.join("+"), ...r.cells])
      );
      downloadCsv(`${metricName}.csv`, headers, rows);
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleDownload() {
    setPdfBusy("download");
    try {
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf({ ...pdfSpec, inkSaver, page: { ...pdfSpec.page, fontPt } }, `${pdfName}.pdf`);
    } catch (e) {
      console.error("kpi records pdf failed", e);
      toast.error("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setPdfBusy("");
    }
  }

  async function handlePrint() {
    setPdfBusy("print");
    try {
      const { printReportPdf } = await import("@/lib/export/report-document");
      await printReportPdf({ ...pdfSpec, inkSaver, page: { ...pdfSpec.page, fontPt } });
    } catch (e) {
      console.error("kpi records pdf failed", e);
      toast.error("พิมพ์ PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setPdfBusy("");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FontSizePicker value={fontPt} onChange={setFontPt} />
      <InkSaverToggle value={inkSaver} onChange={setInkSaver} />
      <Button type="button" size="sm" variant="outline" disabled={csvBusy} onClick={handleCsv}>
        <FileDown className="mr-1.5 h-3.5 w-3.5" aria-hidden />
        ส่งออก CSV
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={pdfBusy !== ""} onClick={handleDownload}>
        <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden />
        {pdfBusy === "download" ? "กำลังสร้าง…" : "ดาวน์โหลด PDF"}
      </Button>
      <Button type="button" size="sm" disabled={pdfBusy !== ""} onClick={handlePrint}>
        <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
        {pdfBusy === "print" ? "กำลังสร้าง…" : "พิมพ์"}
      </Button>
    </div>
  );
}
