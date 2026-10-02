import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseNumberInput,
  resolveAnswer,
  evaluateClose,
  summarizeProgress,
  validateTemplateInput,
  templateItemsToRows,
  type CloseItem,
} from "./pm-item-result";

const num = { kind: "number" as const, required: true, minValue: 18, maxValue: 27 };

test("parseNumberInput: จุดทศนิยม/จุลภาค/ว่าง/ไม่ใช่ตัวเลข", () => {
  assert.equal(parseNumberInput("24.5"), 24.5);
  assert.equal(parseNumberInput(" 24,5 "), 24.5);
  assert.equal(parseNumberInput(""), null);
  assert.ok(Number.isNaN(parseNumberInput("abc")));
  assert.ok(Number.isNaN(parseNumberInput("1.2.3")));
  assert.equal(parseNumberInput("-3"), -3);
});

test("ข้อตัวเลข: พอดีขอบ min/max = ผ่าน, เกินขอบ = ไม่ผ่านอัตโนมัติ", () => {
  assert.equal(resolveAnswer(num, { valueNumber: 18 }).result, "pass");
  assert.equal(resolveAnswer(num, { valueNumber: 27 }).result, "pass");
  const hi = resolveAnswer(num, { valueNumber: 27.1 });
  assert.equal(hi.result, "fail");
  assert.equal(hi.outOfRange, true);
  assert.equal(hi.checked, false);
  assert.equal(resolveAnswer(num, { valueNumber: 17.9 }).result, "fail");
});

test("ข้อตัวเลข: ไม่รับ result จาก client — ส่ง pass มาก็ถูกคำนวณทับ", () => {
  assert.equal(resolveAnswer(num, { result: "pass", valueNumber: 40 }).result, "fail");
  assert.equal(resolveAnswer(num, { result: "fail", valueNumber: 20 }).result, "pass");
});

test("ข้อตัวเลข: ไม่มีค่า = ยังไม่ตอบ, ตั้งเกณฑ์ด้านเดียวได้", () => {
  assert.equal(resolveAnswer(num, {}).result, null);
  assert.equal(resolveAnswer(num, { valueNumber: Number.NaN }).result, null);
  const onlyMin = { kind: "number" as const, required: true, minValue: 20, maxValue: null };
  assert.equal(resolveAnswer(onlyMin, { valueNumber: 1000 }).result, "pass");
  assert.equal(resolveAnswer(onlyMin, { valueNumber: 19 }).result, "fail");
});

test("passfail: N/A นับเป็นผ่านใน checked แต่ result ยังเป็น na", () => {
  const pf = { kind: "passfail" as const, required: true, minValue: null, maxValue: null };
  const na = resolveAnswer(pf, { result: "na" });
  assert.deepEqual([na.result, na.checked], ["na", true]);
  assert.equal(resolveAnswer(pf, { result: "fail" }).checked, false);
  assert.equal(resolveAnswer(pf, {}).result, null);
});

test("section ไม่มีคำตอบเสมอ / text ใช้ข้อความ", () => {
  const sec = { kind: "section" as const, required: false, minValue: null, maxValue: null };
  assert.equal(resolveAnswer(sec, { result: "pass" }).result, null);
  const txt = { kind: "text" as const, required: true, minValue: null, maxValue: null };
  assert.equal(resolveAnswer(txt, { valueText: "  ปกติ " }).valueText, "ปกติ");
  assert.equal(resolveAnswer(txt, { valueText: "   " }).checked, false);
});

const item = (over: Partial<CloseItem>): CloseItem => ({
  id: 1, label: "x", kind: "passfail", required: true, result: null, valueText: null, note: null, ...over,
});

test("evaluateClose: ตอบครบไม่มี fail = ผ่าน", () => {
  const r = evaluateClose([item({ result: "pass" }), item({ id: 2, result: "na" }), item({ id: 3, kind: "section", required: false })]);
  assert.equal(r.overall, "ผ่าน");
  assert.equal(r.missing.length, 0);
});

test("evaluateClose: ข้อบังคับยังไม่ตอบ = missing + ไม่ผ่าน; ข้อไม่บังคับที่ว่างไม่นับ", () => {
  const r = evaluateClose([item({ result: "pass" }), item({ id: 2 }), item({ id: 3, required: false })]);
  assert.deepEqual(r.missing.map((m) => m.id), [2]);
  assert.equal(r.overall, "ไม่ผ่าน");
});

test("evaluateClose: มี fail ต้องมีหมายเหตุสาเหตุ", () => {
  const r = evaluateClose([item({ result: "fail" }), item({ id: 2, result: "fail", note: "พัดลมเสีย" })]);
  assert.deepEqual(r.failedWithoutNote.map((m) => m.id), [1]);
  assert.equal(r.overall, "ไม่ผ่าน");
});

test("evaluateClose: ข้อ text ที่บังคับต้องมีข้อความ", () => {
  assert.equal(evaluateClose([item({ kind: "text", valueText: "  " })]).missing.length, 1);
  assert.equal(evaluateClose([item({ kind: "text", valueText: "ok" })]).missing.length, 0);
});

test("summarizeProgress นับเฉพาะข้อบังคับในแถบความคืบหน้า", () => {
  const s = summarizeProgress([
    item({ result: "pass" }),
    item({ id: 2, result: "fail" }),
    item({ id: 3, required: false }),
    item({ id: 4, kind: "section", required: false }),
  ]);
  assert.deepEqual([s.requiredTotal, s.requiredAnswered, s.total, s.pass, s.fail], [2, 2, 3, 1, 1]);
});

const DT = ["computer", "server"];
const CY = ["monthly", "yearly"];
const okTpl = { code: "CL-SRV-M", name: "x", deviceType: "server", cycle: "monthly", items: [{ kind: "passfail" as const, label: "a" }] };

test("validateTemplateInput: แม่แบบที่ถูกต้องไม่มี error", () => {
  assert.deepEqual(validateTemplateInput(okTpl, DT, CY), {});
});

test("validateTemplateInput: รหัส/ชื่อ/ชนิด/รอบ/ไม่มีข้อ", () => {
  const e = validateTemplateInput({ code: "", name: "", deviceType: "zzz", cycle: "zzz", items: [{ kind: "section", label: "หัวข้อ" }] }, DT, CY);
  assert.ok(e.code && e.name && e.deviceType && e.cycle && e.items);
  assert.ok(validateTemplateInput({ ...okTpl, code: "a b" }, DT, CY).code);
});

test("validateTemplateInput: ข้อตัวเลขต้องมีเกณฑ์, min<=max, ชื่อข้อห้ามว่าง", () => {
  const items = [
    { kind: "number" as const, label: "t" },
    { kind: "number" as const, label: "t2", minValue: 30, maxValue: 20 },
    { kind: "number" as const, label: "t3", minValue: 20, maxValue: 20 },
    { kind: "passfail" as const, label: " " },
  ];
  const e = validateTemplateInput({ ...okTpl, items }, DT, CY);
  assert.ok(e["item-0-range"]);
  assert.ok(e["item-1-range"]);
  assert.equal(e["item-2-range"], undefined);
  assert.ok(e["item-3-label"]);
});

test("templateItemsToRows: ติ๊กข้อออก + เพิ่มข้อเอง + ไม่ทิ้งหัวข้อกลุ่มที่ว่าง", () => {
  const items = [
    { id: 1, kind: "section" as const, label: "ฮาร์ดแวร์" },
    { id: 2, kind: "passfail" as const, label: "A" },
    { id: 3, kind: "section" as const, label: "ซอฟต์แวร์" },
    { id: 4, kind: "passfail" as const, label: "B" },
  ];
  const rows = templateItemsToRows(items, { excludeIds: [2], extraLabels: ["ข้อเพิ่ม", " "] });
  assert.deepEqual(rows.map((r) => r.label), ["ซอฟต์แวร์", "B", "ข้อเพิ่ม"]);
  assert.equal(rows[0].required, false);
});
