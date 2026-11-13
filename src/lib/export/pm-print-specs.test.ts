import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPmRecordSpec, type PmRecordItem } from "./pm-record-spec";
import { buildPmRoundSummarySpec, type PmRoundTask } from "./pm-round-summary-spec";

const item = (label: string, result: PmRecordItem["result"], extra: Partial<PmRecordItem> = {}): PmRecordItem => ({
  label, kind: "passfail", required: true, result, valueNumber: null, valueText: null, unit: null, minValue: null, maxValue: null, note: null, ...extra,
});
const task = (pmNo: string, items: PmRecordItem[], status = "done"): PmRoundTask => ({
  pmNo, status, deviceName: `เครื่อง ${pmNo}`, assetId: null, serialNo: null, location: null, templateLabel: null, batchNo: "PMB-1",
  assignedToName: "ช่าง", dueDate: "2026-11-30", completedDate: status === "done" ? "2026-11-14" : null, closedByName: null, notes: null, items,
});
const text = (spec: ReturnType<typeof buildPmRecordSpec>) => JSON.stringify(spec.sections);

test("ใบรายเครื่อง: ผลรวมไม่ผ่านเมื่อมีข้อไม่ผ่าน · คอลัมน์เกณฑ์/ค่าที่วัดขึ้นเฉพาะเมื่อมีข้อตัวเลข", () => {
  const ok = buildPmRecordSpec(task("PM-1", [item("ก", "pass"), item("ข", "na")]), new Date());
  assert.match(text(ok), /ผ่าน · ผ่าน 1 · ไม่ผ่าน 0 · N\/A 1 จาก 2 ข้อ/);
  const cols = (s: typeof ok) => (s.sections.find((x) => x.type === "table") as { columns: { key: string }[] }).columns.map((c) => c.key);
  assert.deepEqual(cols(ok), ["no", "item", "res", "note"]);
  const bad = buildPmRecordSpec(task("PM-2", [item("อุณหภูมิ", "fail", { kind: "number", valueNumber: 88, unit: "°C", maxValue: 80, note: "พัดลมเสีย" })]), new Date());
  assert.match(text(bad), /"ไม่ผ่าน · ผ่าน 0/);
  assert.deepEqual(cols(bad), ["no", "item", "crit", "val", "res", "note"]);
  assert.match(text(bad), /≤ 80 °C/);
});

test("ใบรายเครื่อง: งานที่ยังไม่ปิดไม่สรุปผ่าน/ไม่ผ่าน", () => {
  const s = buildPmRecordSpec(task("PM-3", [item("ก", null)], "pending"), new Date());
  assert.match(text(s), /ยังไม่ปิดงาน · ตอบแล้ว 0\/1 ข้อ/);
});

test("ใบสรุปรอบ: รายการตรวจชุดเดียวกัน ≤10 ข้อ = ตารางไขว้ · ต่างกันหรือเกิน 10 = ตารางนับจำนวน", () => {
  const same = buildPmRoundSummarySpec({ batchNo: "PMB-1", title: "รอบ", departmentName: null, assignedToName: null, scheduledDate: "2026-11-30", fiscalYear: 2570, templateLabel: null, notes: null,
    tasks: [task("PM-1", [item("ก", "pass"), item("ข", "fail", { note: "เสีย" })]), task("PM-2", [item("ก", "pass"), item("ข", "pass")]), task("PM-3", [item("ก", null), item("ข", null)], "pending")] }, new Date());
  const tables = same.sections.filter((x) => x.type === "table") as { heading?: string; columns: { key: string }[]; rows: unknown[] }[];
  assert.deepEqual(tables[0].columns.map((c) => c.key), ["no", "pm", "dev", "date", "i0", "i1", "ov"]);
  assert.match(JSON.stringify(same.sections[0]), /ทั้งหมด 3 เครื่อง · ผ่าน 1 · ไม่ผ่าน 1 · ยังไม่ตรวจ 1/);
  assert.equal(tables[1].heading, "ข้อที่ไม่ผ่านและการติดตาม (1 ข้อ)");

  const many = Array.from({ length: 11 }, (_, i) => item(`ข้อ${i}`, "pass"));
  const wide = buildPmRoundSummarySpec({ ...{ batchNo: "PMB-2", title: "รอบ", departmentName: null, assignedToName: null, scheduledDate: "2026-11-30", fiscalYear: 2570, templateLabel: null, notes: null }, tasks: [task("PM-1", many)] }, new Date());
  assert.deepEqual((wide.sections.find((x) => x.type === "table") as { columns: { key: string }[] }).columns.map((c) => c.key), ["no", "pm", "dev", "date", "pass", "fail", "na", "ov"]);
  const mixed = buildPmRoundSummarySpec({ batchNo: "PMB-3", title: "รอบ", departmentName: null, assignedToName: null, scheduledDate: "2026-11-30", fiscalYear: 2570, templateLabel: null, notes: null,
    tasks: [task("PM-1", [item("ก", "pass")]), task("PM-2", [item("ข", "pass")])] }, new Date());
  assert.ok((mixed.sections.find((x) => x.type === "table") as { columns: { key: string }[] }).columns.some((c) => c.key === "pass"));
});

test("ใบสรุปรอบ + ใบรายเครื่อง: เครื่องละหน้า แนวตั้ง ช่องเซ็นผูกหน้าของตัวเอง", () => {
  const s = buildPmRoundSummarySpec({ batchNo: "PMB-1", title: "รอบ", departmentName: null, assignedToName: "ช่าง", scheduledDate: "2026-11-30", fiscalYear: 2570, templateLabel: null, notes: null,
    tasks: [task("PM-1", [item("ก", "pass")]), task("PM-2", [item("ก", "pass")])] }, new Date(), { withDevices: true });
  assert.equal(s.sections.filter((x) => x.pageBreakBefore).length, 2);
  assert.deepEqual(s.pageOrientation, ["landscape", "portrait", "portrait"]);
  assert.deepEqual(s.signatures.map((x) => x.page), [0, 0, 0, 1, 1, 2, 2]);
  const plain = buildPmRoundSummarySpec({ batchNo: "PMB-1", title: "รอบ", departmentName: null, assignedToName: null, scheduledDate: "2026-11-30", fiscalYear: 2570, templateLabel: null, notes: null, tasks: [task("PM-1", [item("ก", "pass")])] }, new Date());
  assert.equal(plain.pageOrientation, undefined);
  assert.equal(plain.sections.some((x) => x.pageBreakBefore), false);
});
