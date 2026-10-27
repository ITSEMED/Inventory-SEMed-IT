import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHealthSpec, buildLifecycleSpec, buildComplianceSpec, buildAcquisitionsSpec, buildKpiSummarySpec, buildProgrammerRequestsSpec } from "./report-specs";

// buildComplianceSpec ยังไม่อ่าน wipeEvidence เลย (section นี้ยังไม่ทำ PDF export — ดู CONTEXT.md
// "Wipe Evidence") แต่ type ต้องการฟิลด์นี้ครบ ใส่ก้อนว่างไปกันพังตรงนี้
const EMPTY_WIPE_EVIDENCE = {
  asset: { total: 0, withEvidence: 0, coveragePct: 0, missing: [] as { assetId: string; label: string; href: string }[] },
  component: { total: 0, withEvidence: 0, coveragePct: 0, missing: [] as { ticketNo: string; label: string; href: string }[] },
  beforeTracking: false,
};

// buildComplianceSpec ยังไม่อ่าน kpiCompleteness เลยเหมือนกัน (section นี้ก็ยังไม่ทำ PDF export) —
// ใส่ก้อนว่างกันพังตรงนี้เช่นเดียวกับ EMPTY_WIPE_EVIDENCE ด้านบน
const EMPTY_KPI_COMPLETENESS: never[] = [];

test("health spec: ตารางสรุปจำนวนต่อกฎ + ตัวอย่างรายการ", () => {
  const spec = buildHealthSpec({
    score: 92, counts: { critical: 1, warning: 2, info: 0 },
    groups: [
      { severity: "critical", title: "Serial ซ้ำ", issues: [{ label: "A1 · PC", detail: "ซ้ำกับ A2" }] },
      { severity: "warning", title: "ไม่มี Serial", issues: [{ label: "B1", detail: "-" }, { label: "B2", detail: "-" }] },
    ],
  });
  assert.equal(spec.kpis?.length, 4);
  assert.equal(spec.kpis?.[0].value, "92%");
  assert.deepEqual(spec.table?.columns, ["ระดับ", "กฎ", "จำนวน"]);
  assert.deepEqual(spec.table?.rows, [["รุนแรง", "Serial ซ้ำ", "1"], ["เตือน", "ไม่มี Serial", "2"]]);
  assert.deepEqual(spec.tables?.[0].columns, ["ระดับ", "กฎ", "อุปกรณ์", "รายละเอียด"]);
  assert.equal(spec.tables?.[0].rows.length, 3); // ไม่เกินเพดาน = ครบทุกรายการ ไม่มีบรรทัด "และอีก"
});

test("health spec: ตัวอย่างไม่เกิน 20 ต่อกฎ + บอกจำนวนที่ตัดออก (PDF 4,000 แถวสร้างไม่ทัน)", () => {
  const issues = Array.from({ length: 1535 }, (_, i) => ({ label: `A${i}`, detail: "-" }));
  const spec = buildHealthSpec({
    score: 50, counts: { critical: 0, warning: 1535, info: 0 },
    groups: [{ severity: "warning", title: "ไม่มี Serial", issues }],
  });
  assert.deepEqual(spec.table?.rows, [["เตือน", "ไม่มี Serial", "1,535"]]);
  const rows = spec.tables?.[0].rows ?? [];
  assert.equal(rows.length, 21);
  assert.match(rows[20][3], /และอีก 1,515 รายการ/);
});

test("lifecycle spec: KPIs + forecast bars + row table", () => {
  const spec = buildLifecycleSpec({
    rows: [{ assetId: "A1", label: "A1 · PC", categoryCode: "01", categoryNameTh: "คอม", ageYears: 2, ageSource: "cpu", usefulLifeYears: 5, purchasePrice: 20000, bookValue: 12000, repairCost: 500, consumableCost: 300, tco: 20800, replacementFiscalYearBE: 2572, href: "/assets/item/A1" }],
    forecastByYear: [{ fiscalYearBE: 2572, count: 3, estimatedCost: 60000 }],
    totals: { assetCount: 1, totalBookValue: 12000, totalTco: 20500 }, ok: true,
  });
  assert.equal(spec.kpis?.length, 3);
  const columnChart = spec.charts?.find((c) => c.type === "column");
  assert.equal(columnChart?.type === "column" ? columnChart.items[0].name : undefined, "2572");
  assert.equal(columnChart?.type === "column" ? columnChart.items[0].count : undefined, 3);
  assert.equal(spec.table?.rows.length, 1);
  assert.equal(spec.table?.rows[0][0], "A1 · PC");
});

test("compliance spec: KPIs + topUsers bars + 2 tables", () => {
  const spec = buildComplianceSpec({
    fyBE: 2569,
    inspection: { total: 10, inspected: 8, coveragePct: 80, notInspected: [{ assetId: "A1", label: "A1 · PC", href: "#" }], notInspectedTotal: 2 },
    sensitive: [{ ts: "2026-03-01T10:00:00.000Z", byEmail: "u@x.com", entityRef: "A1 · PC", field: "os_product_key" }],
    sensitiveTruncated: false,
    change: { byAction: [{ action: "create", count: 5 }, { action: "update", count: 3 }, { action: "delete", count: 1 }], topUsers: [{ byEmail: "u@x.com", count: 9 }] },
    wipeEvidence: EMPTY_WIPE_EVIDENCE, kpiCompleteness: EMPTY_KPI_COMPLETENESS,
    ok: true,
  });
  assert.equal(spec.filterSummary, "ปีงบ 2569");
  assert.equal(spec.kpis?.[0].value, "80%");
  assert.equal(spec.tables?.length, 2);
  assert.deepEqual(spec.tables?.[1].columns, ["เวลา", "ผู้ใช้", "อุปกรณ์", "ข้อมูล"]);
  assert.equal(spec.tables?.[0].rows.length, 1);
  const rankedChart = spec.charts?.find((c) => c.type === "ranked");
  assert.equal(rankedChart?.type === "ranked" ? rankedChart.items[0].count : undefined, 9);
});

test("compliance spec: missing action counts default to 0", () => {
  const spec = buildComplianceSpec({
    fyBE: 2569,
    inspection: { total: 0, inspected: 0, coveragePct: 0, notInspected: [], notInspectedTotal: 0 },
    sensitive: [], sensitiveTruncated: false,
    change: { byAction: [], topUsers: [] }, wipeEvidence: EMPTY_WIPE_EVIDENCE, kpiCompleteness: EMPTY_KPI_COMPLETENESS, ok: true,
  });
  // create/update/delete KPIs present and 0
  assert.equal(spec.kpis?.find((k) => k.label === "เพิ่ม")?.value, "0");
});

test("compliance spec: sensitive heading shows truncation note when truncated", () => {
  const base = {
    fyBE: 2569,
    inspection: { total: 0, inspected: 0, coveragePct: 0, notInspected: [], notInspectedTotal: 0 },
    sensitive: [], change: { byAction: [], topUsers: [] }, wipeEvidence: EMPTY_WIPE_EVIDENCE, kpiCompleteness: EMPTY_KPI_COMPLETENESS, ok: true as const,
  };
  const truncated = buildComplianceSpec({ ...base, sensitiveTruncated: true });
  assert.match(truncated.tables![1].heading!, /2000 ล่าสุด/);
  const full = buildComplianceSpec({ ...base, sensitiveTruncated: false });
  assert.equal(full.tables![1].heading, "การเข้าถึงข้อมูลอ่อนไหว");
});

test("acquisitions spec: KPIs + table reflects passed rows", () => {
  const spec = buildAcquisitionsSpec({
    rows: [{ assetId: "A1", name: "PC", categoryLabel: "คอม", sourceLabel: "ซื้อ", dateDisplay: "1 ม.ค. 2569", price: 20000 }],
    totalCount: 1, totalValue: 20000, filterLabel: "ปี 2569",
  });
  assert.equal(spec.filterSummary, "ปี 2569");
  // หน้าสรุปแบบใหม่ (2569-10-18): จำนวน · มูลค่า · กรอกราคาครบ
  assert.equal(spec.kpis?.length, 3);
  assert.equal(spec.kpis?.[2].value, "100%");
  assert.deepEqual(spec.callouts, []);
  assert.deepEqual(spec.table?.columns, ["Asset ID", "ชื่อ/รุ่น", "หมวด", "วิธีได้มา", "วันที่รับเข้า", "ราคา"]);
  assert.equal(spec.table?.rows[0][0], "A1");
});


test("acquisitions spec: เทียบงวดก่อน + เตือนเมื่อราคาขาดเกิน 20%", () => {
  const spec = buildAcquisitionsSpec({
    rows: [
      { assetId: "A1", name: "PC", categoryLabel: "คอม", sourceLabel: "ซื้อ", dateDisplay: "-", price: 20000 },
      { assetId: "A2", name: "จอ", categoryLabel: "จอ", sourceLabel: "ซื้อ", dateDisplay: "-", price: null },
    ],
    totalCount: 2, totalValue: 20000, filterLabel: "ปี 2569",
    prev: { word: "ปีก่อน", count: 4, value: 10000 },
  });
  assert.equal(spec.kpis?.[0].delta, "▼ 2 ตัว (−50%) จากปีก่อน");
  assert.equal(spec.kpis?.[1].delta, "▲ 10,000 (+100%) จากปีก่อน");
  assert.equal(spec.kpis?.[2].tone, "warn");
  assert.match(spec.callouts?.[0].text ?? "", /^มี 1 จาก 2 ตัวยังไม่กรอกราคา/);
});

test("kpi summary spec: มีข้อความกำกับไม่ใช่ FM-MR-16-1 + ไม่มีตารางสาเหตุเมื่อไม่มีงวดตก", () => {
  const spec = buildKpiSummarySpec({
    year: 2026,
    metricName: "ส่งงานตรงกำหนดที่ยืนยันไว้",
    cadenceLabel: "ทุกเดือน",
    targetText: "ไม่น้อยกว่า 90%",
    detailRows: [{ label: "วัตถุประสงค์", value: "ทดสอบ" }],
    yearSummaryValue: "95.0%",
    yearSummaryTone: "ok",
    counts: { pass: 4, fail: 0, empty: 8 },
    trend: [{ label: "ก.ย.", value: 95 }],
    periodTable: { heading: "ผลรายงวด", columns: ["งวด", "ค่า KPI"], rows: [["ก.ย. 2569", "95.0%"]] },
  });
  assert.match(spec.filterSummary ?? "", /ไม่ใช่แบบฟอร์ม FM-MR-16-1/);
  assert.equal(spec.appendix, false);
  // ไม่มีบล็อกลงชื่อ — spec ไม่มีฟิลด์ signatures เลย (ต่างจาก FormSpec)
  assert.ok(!("signatures" in spec));
  assert.equal(spec.tables?.length, 2); // รายละเอียดตัวชี้วัด + ผลรายงวด เท่านั้น (ไม่มี reasonTable/ภาคผนวก)
});

test("kpi summary spec: มีตารางสาเหตุเมื่อส่งมา + ภาคผนวกเมื่อส่ง appendixTables มา", () => {
  const spec = buildKpiSummarySpec({
    year: 2026,
    metricName: "แก้ปัญหาเสร็จภายใน SLA",
    cadenceLabel: "ทุกเดือน",
    detailRows: [],
    yearSummaryValue: "60.0%",
    counts: { pass: 1, fail: 1, empty: 0 },
    trend: [],
    periodTable: { heading: "ผลรายงวด", columns: ["งวด"], rows: [] },
    reasonTable: { heading: "สาเหตุและการแก้ไข (เฉพาะงวดที่ไม่ถึงเป้า)", columns: ["งวด", "สาเหตุ"], rows: [["ก.ย. 2569", "ทดสอบ"]] },
    appendixTables: [{ heading: "ก.ย. 2569", columns: ["รายการ"], rows: [["RQ-1"]] }],
  });
  assert.equal(spec.tables?.length, 4); // รายละเอียด + ผลรายงวด + สาเหตุ + ภาคผนวก 1 ตาราง
  assert.equal(spec.appendix, true);
});

test("programmer requests spec: KPI tile ใช้ %เฉพาะ stream นี้ + callout ใช้ %รวม HIS+CRM คนละตัว", () => {
  const spec = buildProgrammerRequestsSpec({
    streamName: "HIS",
    intake: 10, finished: 6, openNow: 4,
    slaPct: 80, slaOntime: 8, slaTotal: 10, slaWaiting: 0,
    combinedSlaPct: 75, combinedSlaOntime: 15, combinedSlaTotal: 20,
    avgRespondText: "30 นาที", avgResolveText: "2 ชม.", avgRatingText: null,
    monthlyTrend: [{ label: "ก.ย. 69", pct: 80 }, { label: "ส.ค. 69", pct: null }],
    byDepartment: [{ name: "เภสัชกรรม", count: 4 }],
    rows: [{
      requestNo: "HIS-1", reporterName: "ก", departmentName: "เภสัชกรรม", description: "ทดสอบ",
      priorityLabel: "สูง", statusLabel: "ปิดแล้ว", createdAtText: "1 ก.ย. 69", finishedAtText: "2 ก.ย. 69",
      slaOutcomeLabel: "ตอบรับทันเวลา",
    }],
  });
  assert.equal(spec.title, "รายงานคำร้องระบบ HIS");
  assert.equal(spec.kpis?.find((k) => k.label.includes("เฉพาะ HIS"))?.value, "80%");
  assert.match(spec.callouts?.[0]?.text ?? "", /75%/);
  assert.match(spec.callouts?.[0]?.text ?? "", /15\/20/);
  assert.equal(spec.table?.rows.length, 1);
  assert.equal(spec.table?.rows[0][0], "HIS-1");
});
