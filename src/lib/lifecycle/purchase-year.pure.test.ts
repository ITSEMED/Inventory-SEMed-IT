import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePurchaseYearBE } from "./purchase-year.pure";

const TODAY = "2026-10-27";

test("พ.ศ. 2565 → ค.ศ. 2022", () => {
  assert.deepEqual(parsePurchaseYearBE("2565", TODAY), { ok: true, yearCE: 2022 });
  assert.deepEqual(parsePurchaseYearBE(" 2569 ", TODAY), { ok: true, yearCE: 2026 });
});

test("ว่าง = ล้างค่า", () => {
  assert.deepEqual(parsePurchaseYearBE("", TODAY), { ok: true, yearCE: null });
  assert.deepEqual(parsePurchaseYearBE("  ", TODAY), { ok: true, yearCE: null });
});

test("กรอกเป็น ค.ศ. → บอกให้กรอก พ.ศ.", () => {
  assert.deepEqual(parsePurchaseYearBE("2020", TODAY), { ok: false, error: "กรอกเป็นปี พ.ศ. เช่น 2565" });
});

test("ปีอนาคต → ปฏิเสธ", () => {
  assert.deepEqual(parsePurchaseYearBE("2570", TODAY), { ok: false, error: "ปีที่ซื้อยังไม่ถึง (ปีนี้คือ 2569)" });
});

test("เก่ากว่า 2533 หรือไม่ใช่ตัวเลข → ปฏิเสธ", () => {
  assert.deepEqual(parsePurchaseYearBE("2532", TODAY), { ok: false, error: "ปีที่ซื้อต้องอยู่ระหว่าง 2533–2569" });
  assert.deepEqual(parsePurchaseYearBE("abc", TODAY), { ok: false, error: "ปีที่ซื้อต้องเป็นตัวเลข 4 หลัก (พ.ศ.)" });
  assert.deepEqual(parsePurchaseYearBE("2565.5", TODAY), { ok: false, error: "ปีที่ซื้อต้องเป็นตัวเลข 4 หลัก (พ.ศ.)" });
});
