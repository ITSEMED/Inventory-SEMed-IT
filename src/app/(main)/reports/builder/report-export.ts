/**
 * ประกอบข้อมูลที่กรอง/จัดกลุ่มแล้วให้เป็นรูปแบบที่ CSV/Excel/PDF ใช้ร่วมกัน — ฟังก์ชันบริสุทธิ์
 * (rows mode และ summary mode ออกไฟล์คนละหน้าตา ใช้ helper กลางตัวเดียวกันทั้งสองโหมด)
 */

import { formatCurrency } from "@/lib/utils";
import type { ReportSpec } from "@/lib/export/report-document";
import { COLUMN_DEFS, cellValue, computeSummary, type Agg, type ColumnKey, type PageOpts, type ReportRow, type ViewMode } from "./report-columns";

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
}): ReportSpec {
  const { header, body } = buildExportTable(opts);
  const spec: ReportSpec = {
    title: "รายงานกำหนดเอง",
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Report Builder",
    generatedAt: opts.generatedAt,
    filterSummary: opts.filterSummary || undefined,
    table: {
      heading: opts.view === "summary" ? `สรุปตาม${COLUMN_DEFS[opts.groupBy]} (${body.length})` : `รายการ (${body.length})`,
      columns: header,
      rows: body,
    },
    page: { size: opts.page.size, orientation: opts.page.orient, fontPt: opts.page.fontPt },
  };
  if (opts.view === "summary") {
    const summary = computeSummary(opts.rows, opts.groupBy, opts.agg);
    spec.barGroups = [{
      heading: `กราฟสรุปตาม${COLUMN_DEFS[opts.groupBy]}`,
      items: summary.slice(0, 15).map((g) => ({ name: g.label, count: opts.agg === "sumPrice" ? Math.round(g.sum) : g.count })),
    }];
  }
  return spec;
}
