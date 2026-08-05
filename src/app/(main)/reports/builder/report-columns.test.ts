import { test } from "node:test";
import assert from "node:assert/strict";
import { numOf, cellValue, testFilter, groupKeyOf, computeSummary, type ReportRow, type FilterRow } from "./report-columns";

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

function filter(overrides: Partial<FilterRow> = {}): FilterRow {
  return { id: 1, field: "status", operator: "eq", value: "", ...overrides };
}

// ── numOf ──
test("numOf: parses RAM free-text via parseRamGB", () => {
  assert.equal(numOf(row({ ram: "2x8GB" }), "ram"), 16);
  assert.equal(numOf(row({ ram: "" }), "ram"), null);
});

test("numOf: reads numeric fields directly, blank → null", () => {
  assert.equal(numOf(row({ purchasePrice: 12000 }), "purchasePrice"), 12000);
  assert.equal(numOf(row({ purchasePrice: null }), "purchasePrice"), null);
});

test("numOf: coerces string-typed field to number", () => {
  assert.equal(numOf(row({ ageYears: 6 as number }), "ageYears"), 6);
});

// ── cellValue ──
test("cellValue: formats currency for purchasePrice", () => {
  assert.equal(cellValue(row({ purchasePrice: 25000 }), "purchasePrice"), "฿25,000");
});

test("cellValue: blank purchasePrice → empty string, not '฿0'", () => {
  assert.equal(cellValue(row({ purchasePrice: null }), "purchasePrice"), "");
});

test("cellValue: translates status code to Thai label", () => {
  assert.equal(cellValue(row({ status: "spare" }), "status"), "สำรอง");
});

test("cellValue: warrantyDays negative → 'หมดแล้ว' not '-30 วัน'", () => {
  assert.equal(cellValue(row({ warrantyDays: -30 }), "warrantyDays"), "หมดแล้ว");
  assert.equal(cellValue(row({ warrantyDays: 30 }), "warrantyDays"), "30 วัน");
});

test("cellValue: plain field falls back to String()", () => {
  assert.equal(cellValue(row({ brand: "DELL" }), "brand"), "DELL");
  assert.equal(cellValue(row({ brand: "" }), "brand"), "");
});

// ── testFilter ──
test("testFilter: numeric gt/lt compares parsed numbers", () => {
  const f = filter({ field: "ageYears", operator: "gt", value: "1" });
  assert.equal(testFilter(row({ ageYears: 6 }), f), true);
  assert.equal(testFilter(row({ ageYears: 0.5 }), f), false);
});

test("testFilter: numeric field with non-numeric filter value → passes through (true)", () => {
  const f = filter({ field: "ageYears", operator: "gt", value: "abc" });
  assert.equal(testFilter(row(), f), true);
});

test("testFilter: numeric field, row value null → gt/lt never match", () => {
  const f = filter({ field: "purchasePrice", operator: "gt", value: "0" });
  assert.equal(testFilter(row({ purchasePrice: null }), f), false);
});

test("testFilter: text contains is case-insensitive", () => {
  const f = filter({ field: "deviceName", operator: "contains", value: "การเงิน" });
  assert.equal(testFilter(row({ deviceName: "PC-การเงิน-01" }), f), true);
  assert.equal(testFilter(row({ deviceName: "PC-บัญชี-02" }), f), false);
});

test("testFilter: text eq/ne on status code", () => {
  assert.equal(testFilter(row({ status: "spare" }), filter({ field: "status", operator: "eq", value: "spare" })), true);
  assert.equal(testFilter(row({ status: "spare" }), filter({ field: "status", operator: "ne", value: "spare" })), false);
});

test("testFilter: RAM field routes through numOf even though it's a string column", () => {
  const f = filter({ field: "ram", operator: "lt", value: "9" });
  assert.equal(testFilter(row({ ram: "8GB" }), f), true);
  assert.equal(testFilter(row({ ram: "16GB" }), f), false);
});

// ── groupKeyOf / computeSummary (drill-down must round-trip through testFilter) ──
test("groupKeyOf: status raw code is the drill filter value, Thai label is just display", () => {
  const g = groupKeyOf(row({ status: "spare" }), "status");
  assert.equal(g.raw, "spare");
  assert.equal(g.label, "สำรอง");
});

test("groupKeyOf: RAM groups by parsed GB, not raw text — '8GB' and '8 GB' collapse to one group", () => {
  assert.deepEqual(groupKeyOf(row({ ram: "8GB" }), "ram"), { raw: "8", label: "8 GB" });
  assert.deepEqual(groupKeyOf(row({ ram: "8 GB" }), "ram"), { raw: "8", label: "8 GB" });
});

test("groupKeyOf: blank field → sentinel 'unspecified' group with empty raw (non-drillable)", () => {
  const g = groupKeyOf(row({ department: "" }), "department");
  assert.equal(g.raw, "");
  assert.equal(g.label, "— ไม่ระบุ —");
});

test("groupKeyOf drill value round-trips through testFilter as an eq match", () => {
  const target = row({ status: "spare" });
  const other = row({ status: "active" });
  const g = groupKeyOf(target, "status");
  const f = filter({ field: "status", operator: "eq", value: g.raw });
  assert.equal(testFilter(target, f), true);
  assert.equal(testFilter(other, f), false);
});

test("computeSummary: counts + sums per group, sorted by count desc by default", () => {
  const rows = [
    row({ department: "บัญชี", purchasePrice: 10000 }),
    row({ department: "บัญชี", purchasePrice: 5000 }),
    row({ department: "จัดซื้อ", purchasePrice: 1000 }),
  ];
  const s = computeSummary(rows, "department", "count");
  assert.equal(s[0].label, "บัญชี");
  assert.equal(s[0].count, 2);
  assert.equal(s[0].sum, 15000);
  assert.equal(s[1].label, "จัดซื้อ");
});

test("computeSummary: sumPrice agg sorts by total price desc, not count", () => {
  const rows = [
    row({ department: "บัญชี", purchasePrice: 1000 }),
    row({ department: "จัดซื้อ", purchasePrice: 50000 }),
  ];
  const s = computeSummary(rows, "department", "sumPrice");
  assert.equal(s[0].label, "จัดซื้อ");
});
