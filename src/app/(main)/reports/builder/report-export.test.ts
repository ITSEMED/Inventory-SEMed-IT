import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExportTable, buildBuilderReportSpec } from "./report-export";
import type { ReportRow } from "./report-columns";

function row(overrides: Partial<ReportRow> = {}): ReportRow {
  return {
    assetId: "11001005", deviceName: "PC-การเงิน-01", brand: "DELL", series: "OptiPlex", serialNo: "SN-001",
    category: "คอม", department: "บัญชี", site: "อาคาร 111", location: "ชั้น 2", assignedTo: "สมชาย",
    status: "active", purchasePrice: 25000, vendor: "ร้านตัวอย่าง", warrantyEnd: "2028-01-15", dateAdded: "2025-01-15",
    remark: "", itemType: "PC", ram: "16GB", cpu: "i5-12400", vga: "UHD 730", osLicense: "Y OEM", edr: "ติดตั้งแล้ว",
    ageYears: 1.5, warrantyDays: 900,
    ...overrides,
  };
}

test("buildExportTable (rows view): header = column labels in order, body = cellValue per row", () => {
  const t = buildExportTable({
    view: "rows",
    rows: [row(), row({ assetId: "A2", deviceName: "PC-2" })],
    activeColumns: [{ key: "assetId", label: "รหัสทรัพย์สิน" }, { key: "deviceName", label: "ชื่ออุปกรณ์" }],
    groupBy: "category", agg: "count",
  });
  assert.deepEqual(t.header, ["รหัสทรัพย์สิน", "ชื่ออุปกรณ์"]);
  assert.equal(t.body.length, 2);
  assert.deepEqual(t.body[0], ["11001005", "PC-การเงิน-01"]);
});

test("buildExportTable (summary view): header = [group label, จำนวน, มูลค่ารวม]", () => {
  const t = buildExportTable({
    view: "summary",
    rows: [row({ department: "บัญชี", purchasePrice: 1000 }), row({ department: "บัญชี", purchasePrice: 2000 })],
    activeColumns: [],
    groupBy: "department", agg: "count",
  });
  assert.deepEqual(t.header, ["แผนก", "จำนวน", "มูลค่ารวม"]);
  assert.deepEqual(t.body[0], ["บัญชี", "2", "฿3,000"]);
});

test("buildBuilderReportSpec (rows view): no charts attached, ตารางอยู่หน้าเดียว ไม่ใช่ภาคผนวก", () => {
  const spec = buildBuilderReportSpec({
    view: "rows", rows: [row()], activeColumns: [{ key: "assetId", label: "รหัสทรัพย์สิน" }],
    groupBy: "category", agg: "count", filterSummary: "", page: { size: "A4", orient: "landscape", fontPt: 9 },
    generatedAt: "1 ม.ค. 2569",
  });
  assert.equal(spec.charts, undefined);
  assert.equal(spec.appendix, false);
  assert.equal(spec.table?.heading, "รายการ (1)");
  assert.deepEqual(spec.page, { size: "A4", orientation: "landscape", fontPt: 9 });
});

test("buildBuilderReportSpec (summary view): attaches a ranked chart from the same grouping + ดันตารางไปภาคผนวก", () => {
  const spec = buildBuilderReportSpec({
    view: "summary",
    rows: [row({ department: "บัญชี" }), row({ department: "จัดซื้อ" })],
    activeColumns: [], groupBy: "department", agg: "count", filterSummary: "สถานะ เท่ากับ active",
    page: { size: "A5", orient: "portrait", fontPt: 11 },
    generatedAt: "1 ม.ค. 2569",
  });
  assert.equal(spec.charts?.[0].type === "ranked" ? spec.charts[0].items.length : undefined, 2);
  assert.equal(spec.appendix, true);
  assert.equal(spec.filterSummary, "สถานะ เท่ากับ active");
  assert.deepEqual(spec.page, { size: "A5", orientation: "portrait", fontPt: 11 });
});

test("buildBuilderReportSpec: empty filterSummary becomes undefined, not an empty box in the PDF", () => {
  const spec = buildBuilderReportSpec({
    view: "rows", rows: [], activeColumns: [], groupBy: "category", agg: "count",
    filterSummary: "", page: { size: "A4", orient: "landscape", fontPt: 9 }, generatedAt: "",
  });
  assert.equal(spec.filterSummary, undefined);
});
