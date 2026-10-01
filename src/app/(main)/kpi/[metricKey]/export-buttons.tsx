"use client";

import * as React from "react";
import { toast } from "sonner";
import { Check, ChevronDown, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { downloadXlsxAoaStyled } from "@/lib/export/xlsx-styled";
import { downloadCsv } from "@/lib/export/csv";
import { getKpiExportData } from "@/lib/actions/kpi-export";
import { getKpiSummarySpec } from "@/lib/actions/kpi-summary";
import { buildKpiSheet } from "@/lib/kpi/export-sheet";

/**
 * ปุ่มส่งออกใบ KPI
 *
 * ผู้ใช้ต้องเอาไฟล์ไปเก็บบนโฟลเดอร์องค์กรตามระเบียบ ISO — จึงต้องได้ทั้ง
 *  - **ใบนี้** (1 ชีต หน้าตาเหมือนต้นฉบับ)
 *  - **ทั้งเล่ม** (ทุก KPI ของปีนั้นในไฟล์เดียว รวมทั้งชุดเก่าและชุดใหม่ เพราะปี 2569 มีสองชุด)
 *  - **CSV** สำหรับเอาไปวิเคราะห์ต่อ
 *
 * ข้อมูลดึงผ่าน server action ตอนกด (ไม่ส่งมากับหน้าตั้งแต่แรก) — ทั้งเล่มคือ 15 ใบ × 12 งวด
 * ถ้าฝังมากับ HTML ทุกครั้งที่เปิดหน้าจะหนักโดยที่คนส่วนใหญ่ไม่ได้กดส่งออก
 */
export function KpiExportButtons({ metricKey, year, pdfHref }: { metricKey: string; year: number; pdfHref?: string }) {
  const [busy, setBusy] = React.useState<"" | "one" | "all" | "csv" | "summary">("");
  const [error, setError] = React.useState("");
  // สวิตช์ "แนบรายการทั้งปี" ของปุ่ม "รายงานสรุป (PDF)" — ค่าเริ่มต้นเปิด (ตกลงกับผู้ใช้ 2569-09-08)
  const [withAppendix, setWithAppendix] = React.useState(true);

  async function run(kind: "one" | "all" | "csv") {
    setBusy(kind);
    setError("");
    try {
      const res = await getKpiExportData({ year, metricKey: kind === "all" ? undefined : metricKey });
      if (!res.success || !res.data) throw new Error(res.error ?? "ดึงข้อมูลไม่สำเร็จ");
      const { metrics } = res.data;

      if (kind === "csv") {
        // CSV เป็นข้อมูลดิบสำหรับเอาไปวิเคราะห์ต่อ — ช่องค่าดิบต่างกันไปตาม KPI จึงยุบเป็น
        // คอลัมน์ "ช่อง/ค่า" แทนการกางเป็นคอลัมน์ละช่อง (ไม่งั้นไฟล์เดียวจะมีคอลัมน์ปนกันหลายชุด)
        const headers = ["ตัวชี้วัด", "ปี", "งวด", "ช่องข้อมูล", "ค่า", "ค่า KPI", "สาเหตุ KPI ไม่ถึงเป้าหมาย", "สาเหตุราก", "การแก้ไข", "ผู้รับผิดชอบ", "หมายเหตุ"];
        const rows: (string | number | null)[][] = [];
        for (const m of metrics) {
          for (const p of m.periods) {
            if (!p.effective) continue;
            for (const i of m.metric.inputs) {
              rows.push([
                m.metric.name,
                year + 543,
                p.month,
                i.label,
                p.inputs[i.key] ?? "",
                p.value ?? "",
                p.note?.reasonNotMet ?? "",
                p.note?.rootCause ?? "",
                p.note?.correctiveAction ?? "",
                p.note?.owner ?? "",
                p.note?.remark ?? "",
              ]);
            }
          }
        }
        downloadCsv(`kpi-${year + 543}${metricKey ? `-${metricKey}` : ""}.csv`, headers, rows);
        return;
      }

      const sheets = metrics.map((m) =>
        buildKpiSheet({ metric: m.metric, year, periods: m.periods, summary: m.summary })
      );
      const filename =
        kind === "all"
          ? `FM-MR-16-1 ใบบันทึก KPI เทคโนโลยีสารสนเทศ ${year + 543}.xlsx`
          : `FM-MR-16-1 ${metrics[0]?.metric.name ?? "KPI"} ${year + 543}.xlsx`;
      await downloadXlsxAoaStyled(filename, sheets);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ส่งออกไม่สำเร็จ");
    } finally {
      setBusy("");
    }
  }

  /** ปุ่ม "รายงานสรุป (PDF)" — เอกสารประกอบภายใน แยกจากปุ่ม "พิมพ์ PDF (ทับแม่แบบ)" ของ FM-MR-16-1
   *  ทั้งหมด (2569-09-08) ดูเหตุผลเต็มที่ buildKpiSummarySpec ใน report-specs.ts ใช้ได้กับทุก KPI
   *  รวมตัวที่กรอกมือ (ไม่มี autoSourceKey — แค่ไม่มีตารางสาเหตุ/ภาคผนวก) */
  async function runSummaryPdf() {
    setBusy("summary");
    setError("");
    try {
      const res = await getKpiSummarySpec({ year, metricKey, withAppendix });
      if (!res.success || !res.spec) throw new Error(res.error ?? "สร้างรายงานไม่สำเร็จ");
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf(res.spec, `${res.filename ?? "kpi-summary"}.pdf`);
    } catch (e) {
      console.error("kpi summary pdf failed", e);
      toast.error("สร้างรายงานไม่สำเร็จ: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* รวมปุ่มส่งออกทั้งหมดเป็นเมนูเดียว — เดิม 5 ปุ่ม + สวิตช์ กินจอแรกมือถือ (K4) */}
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={busy !== ""}
          className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60 sm:min-h-9"
        >
          <Download className="h-3.5 w-3.5" aria-hidden />
          {busy !== "" ? "กำลังสร้าง…" : "ส่งออก"}
          <ChevronDown className="h-3.5 w-3.5" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {pdfHref && (
            <DropdownMenuItem asChild className="min-h-11 text-sm">
              <a href={pdfHref} target="_blank" rel="noopener noreferrer"><Printer className="h-4 w-4 text-muted-foreground" aria-hidden /> พิมพ์ PDF (ทับแม่แบบ)</a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => run("one")}>
            <FileSpreadsheet className="h-4 w-4 text-muted-foreground" aria-hidden /> Excel (ใบนี้)
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => run("all")}>
            <Download className="h-4 w-4 text-muted-foreground" aria-hidden /> Excel ทั้งเล่ม
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 text-sm" onSelect={() => run("csv")}>
            <FileText className="h-4 w-4 text-muted-foreground" aria-hidden /> CSV
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 text-sm" onSelect={runSummaryPdf}>
            <FileText className="h-4 w-4 text-muted-foreground" aria-hidden /> รายงานสรุป (PDF)
          </DropdownMenuItem>
          {/* สวิตช์ของรายงานสรุป — onSelect ป้องกันเมนูปิดเองเพื่อให้เปลี่ยนค่าแล้วกดสร้างต่อได้ */}
          <DropdownMenuItem
            className="min-h-11 text-sm"
            role="menuitemcheckbox"
            aria-checked={withAppendix}
            onSelect={(e) => { e.preventDefault(); setWithAppendix((v) => !v); }}
          >
            <Check className={`h-4 w-4 ${withAppendix ? "text-primary" : "text-transparent"}`} aria-hidden /> แนบรายการทั้งปีในรายงานสรุป
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
