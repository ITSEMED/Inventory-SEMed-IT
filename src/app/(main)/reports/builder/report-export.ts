/**
 * ประกอบข้อมูลที่กรอง/จัดกลุ่มแล้วให้เป็นรูปแบบที่ CSV/Excel/PDF ใช้ร่วมกัน — ฟังก์ชันบริสุทธิ์
 * (rows mode และ summary mode ออกไฟล์คนละหน้าตา ใช้ helper กลางตัวเดียวกันทั้งสองโหมด)
 */

import { formatCurrency } from "@/lib/utils";
import type { ReportSpec } from "@/lib/export/report-document";
import { COLUMN_DEFS, cellValue, computeSummary, type Agg, type ColumnKey, type PageOpts, type ReportRow, type ViewMode } from "./report-columns";
import { ORG } from "@/lib/export/pdf-theme";

export type ExportTable = { header: string[]; body: string[][] };

export function buildExportTable(opts: {
  view: ViewMode;
  rows: ReportRow[];
  activeColumns: { key: ColumnKey; label: string }[];
  groupBy: ColumnKey;
  agg: Agg;
}): ExportTable {
  if (opts.view === "summary") {
    const summary = computeSummary(opts.rows, opts.groupBy, opts.agg);
    return {
      header: [COLUMN_DEFS[opts.groupBy], "จำนวน", "มูลค่ารวม"],
      body: summary.map((g) => [g.label, String(g.count), g.sum ? formatCurrency(g.sum) : "-"]),
    };
  }
  return {
    header: opts.activeColumns.map((c) => c.label),
    body: opts.rows.map((row) => opts.activeColumns.map((c) => cellValue(row, c.key))),
  };
}

/** ประกอบ ReportSpec กลาง (ใช้กับ downloadReportPdf/printReportPdf) — มุมมองสรุปแนบกราฟแท่งไปด้วย */
export function buildBuilderReportSpec(opts: {
  view: ViewMode;
  rows: ReportRow[];
  activeColumns: { key: ColumnKey; label: string }[];
  groupBy: ColumnKey;
  agg: Agg;
  filterSummary: string;
  page: PageOpts;
  generatedAt: string;
  /** ผู้ออกรายงาน (บัญชีที่ล็อกอิน) */
  preparedBy?: { name: string; jobTitle?: string | null };
}): ReportSpec {
  const { header, body } = buildExportTable(opts);
  // มุมมอง "สรุป" มีกราฟจัดกลุ่มให้ในตัวอยู่แล้ว — ใช้เป็นหน้าสรุปแล้วดันตารางไปภาคผนวก
  // มุมมอง "รายการ" เป็นตารางดิบไม่มีกลุ่มให้สรุป จึงคงพฤติกรรมเดิม (หน้าเดียว ไม่มีภาคผนวก)
  const isSummary = opts.view === "summary";
  const spec: ReportSpec = {
    title: "รายงานกำหนดเอง",
    org: ORG,
    preparedBy: opts.preparedBy,
    docSlug: "custom",
    generatedAt: opts.generatedAt,
    filterSummary: opts.filterSummary || undefined,
    logo: true,
    table: {
      heading: isSummary ? `สรุปตาม${COLUMN_DEFS[opts.groupBy]} (${body.length})` : `รายการ (${body.length})`,
      columns: header,
      rows: body,
    },
    page: { size: opts.page.size, orientation: opts.page.orient, fontPt: opts.page.fontPt },
    appendix: isSummary,
  };
  if (isSummary) {
    const summary = computeSummary(opts.rows, opts.groupBy, opts.agg);
    spec.charts = [{
      type: "ranked",
      heading: `กราฟสรุปตาม${COLUMN_DEFS[opts.groupBy]}`,
      items: summary.slice(0, 15).map((g) => ({ name: g.label, count: opts.agg === "sumPrice" ? Math.round(g.sum) : g.count })),
      topN: 15,
    }];
  }
  return spec;
}
