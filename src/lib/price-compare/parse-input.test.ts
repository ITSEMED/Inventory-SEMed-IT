import { test } from "node:test";
import assert from "node:assert/strict";
import { numberToInput, parseDecimalInput, parseIntInput } from "./parse-input";

test("parseDecimalInput: ว่าง = ไม่มีค่า ไม่ผิด · วางตัวเลขมีลูกน้ำ/ช่องว่างได้", () => {
  assert.deepEqual(parseDecimalInput(""), { value: null, invalid: false });
  assert.deepEqual(parseDecimalInput("   "), { value: null, invalid: false });
  assert.deepEqual(parseDecimalInput(null), { value: null, invalid: false });
  assert.deepEqual(parseDecimalInput("25,900.50"), { value: 25900.5, invalid: false });
  assert.deepEqual(parseDecimalInput(" 1 234 "), { value: 1234, invalid: false });
  assert.deepEqual(parseDecimalInput("0"), { value: 0, invalid: false });
  assert.deepEqual(parseDecimalInput(".5"), { value: 0.5, invalid: false });
  assert.deepEqual(parseDecimalInput("12."), { value: 12, invalid: false });
});

test("parseDecimalInput: ตัวอักษร/เครื่องหมายแปลก = invalid (ไม่กลืนเงียบ ๆ)", () => {
  for (const bad of ["abc", "12abc", "1.2.3", "--5", "฿100", "1e5", "Infinity", "NaN"]) {
    assert.equal(parseDecimalInput(bad).invalid, true, bad);
  }
});

test("parseIntInput: จำนวนเต็มเท่านั้น", () => {
  assert.deepEqual(parseIntInput("30"), { value: 30, invalid: false });
  assert.deepEqual(parseIntInput(""), { value: null, invalid: false });
  assert.equal(parseIntInput("7.5").invalid, true);
  assert.equal(parseIntInput("x").invalid, true);
});

test("numberToInput", () => {
  assert.equal(numberToInput(25900.5), "25900.5");
  assert.equal(numberToInput(null), "");
  assert.equal(numberToInput(0), "0");
});
