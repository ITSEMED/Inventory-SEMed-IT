import { test } from "node:test";
import assert from "node:assert/strict";
import { PM_FORM_FIELDS, PM_ROW_FIELD_KEYS, pmRowFieldText, type PmPrintItem } from "./pm-form-fields";

const item = (over: Partial<PmPrintItem>): PmPrintItem => ({
  label: "Backup ล่าสุดสำเร็จ", kind: "passfail", checked: false, result: null, valueNumber: null, valueText: null, unit: null, note: null, ...over,
});

test("ช่องแถวทุกตัวอยู่ในทะเบียนกลุ่ม row", () => {
  for (const k of PM_ROW_FIELD_KEYS) {
    const def = PM_FORM_FIELDS.find((f) => f.key === k);
    assert.ok(def, k);
    assert.equal(def!.group, "row");
  }
});

test("checklist_row: [X] เมื่อผ่าน, [ ] เมื่อไม่ผ่าน/N/A/ยังไม่ตอบ, งานเก่าที่ติ๊กไว้ไม่มี result นับเป็นผ่าน", () => {
  assert.equal(pmRowFieldText("checklist_row", item({ result: "pass" })), "[X] Backup ล่าสุดสำเร็จ");
  assert.equal(pmRowFieldText("checklist_row", item({ result: "fail" })), "[ ] Backup ล่าสุดสำเร็จ");
  assert.equal(pmRowFieldText("checklist_row", item({ result: "na" })), "[ ] Backup ล่าสุดสำเร็จ");
  assert.equal(pmRowFieldText("checklist_row", item({})), "[ ] Backup ล่าสุดสำเร็จ");
  assert.equal(pmRowFieldText("checklist_row", item({ checked: true })), "[X] Backup ล่าสุดสำเร็จ");
});

test("checklist_result: ผ่าน / ไม่ผ่าน / N/A / ว่าง", () => {
  assert.equal(pmRowFieldText("checklist_result", item({ result: "pass" })), "ผ่าน");
  assert.equal(pmRowFieldText("checklist_result", item({ result: "fail" })), "ไม่ผ่าน");
  assert.equal(pmRowFieldText("checklist_result", item({ result: "na" })), "N/A");
  assert.equal(pmRowFieldText("checklist_result", item({})), "");
});

test("checklist_value: ตัวเลข+หน่วย, ข้อความ, ว่าง; checklist_note", () => {
  assert.equal(pmRowFieldText("checklist_value", item({ kind: "number", valueNumber: 24.5, unit: "°C" })), "24.5 °C");
  assert.equal(pmRowFieldText("checklist_value", item({ kind: "number", valueNumber: 0, unit: null })), "0");
  assert.equal(pmRowFieldText("checklist_value", item({ kind: "text", valueText: "ปกติ" })), "ปกติ");
  assert.equal(pmRowFieldText("checklist_value", item({})), "");
  assert.equal(pmRowFieldText("checklist_note", item({ note: "พัดลมเสีย" })), "พัดลมเสีย");
});

test("หัวข้อกลุ่ม: พิมพ์เฉพาะชื่อในช่อง checklist_row ช่องอื่นว่าง", () => {
  const sec = item({ kind: "section", label: "ฮาร์ดแวร์" });
  assert.equal(pmRowFieldText("checklist_row", sec), "ฮาร์ดแวร์");
  for (const k of ["checklist_result", "checklist_value", "checklist_note"]) assert.equal(pmRowFieldText(k, sec), "");
});

test("ไม่ใช้ glyph checkbox/checkmark ของ Unicode (ฟอนต์ Sarabun ไม่มี)", () => {
  const all = [item({ result: "pass" }), item({ result: "fail" }), item({ result: "na" }), item({})];
  for (const it of all) for (const k of PM_ROW_FIELD_KEYS) assert.doesNotMatch(pmRowFieldText(k, it), /[☑☒✓✔✗✘□■]/u);
});
