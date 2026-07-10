import { test } from "node:test";
import assert from "node:assert/strict";
import { diffFields, normVal, fmtVal } from "./diff";

test("ไม่มีการเปลี่ยน → สตริงว่าง", () => {
  assert.equal(diffFields({ a: "x" }, { a: "x" }, { a: "A" }), "");
});

test("ข้ามฟิลด์ที่ after เป็น undefined (ไม่ได้แก้)", () => {
  assert.equal(diffFields({ a: "x" }, { a: undefined }, { a: "A" }), "");
});

test("แสดงค่าก่อน→หลัง", () => {
  assert.equal(diffFields({ status: "active" }, { status: "repair" }, { status: "สถานะ" }), "สถานะ: active→repair");
});

test("null กับ \"\" ถือว่าเท่ากัน (ไม่นับเป็นการเปลี่ยน)", () => {
  assert.equal(diffFields({ x: null }, { x: "" }, { x: "X" }), "");
});

test("null → ค่า แสดง — เป็นค่าเดิม", () => {
  assert.equal(diffFields({ x: null }, { x: "5" }, { x: "X" }), "X: —→5");
});

test("หลายฟิลด์ต่อด้วย ' · '", () => {
  const out = diffFields(
    { a: "1", b: "2" }, { a: "9", b: "8" }, { a: "A", b: "B" },
  );
  assert.equal(out, "A: 1→9 · B: 2→8");
});

test("วันที่ format เป็น yyyy-mm-dd", () => {
  const out = diffFields(
    { d: new Date("2020-01-02T10:00:00Z") },
    { d: new Date("2021-03-04T00:00:00Z") },
    { d: "วันที่" },
  );
  assert.equal(out, "วันที่: 2020-01-02→2021-03-04");
});

test("boolean → มี/ไม่มี", () => {
  assert.equal(diffFields({ e: false }, { e: true }, { e: "EDR" }), "EDR: ไม่มี→มี");
});

test("normVal: null/undefined/'' → ''", () => {
  assert.equal(normVal(null), "");
  assert.equal(normVal(undefined), "");
  assert.equal(normVal(""), "");
  assert.equal(normVal(0), "0");
});

test("fmtVal: ตัดข้อความยาว >40 ด้วย …", () => {
  const long = "a".repeat(50);
  assert.equal(fmtVal(long), "a".repeat(40) + "…");
  assert.equal(fmtVal(null), "—");
});
