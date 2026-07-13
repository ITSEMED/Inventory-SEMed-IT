import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRamGB, ageYearsOf, warrantyDaysOf } from "./report-fields";

test("parseRamGB: รูปแบบ GB ต่างๆ", () => {
  assert.equal(parseRamGB("8 GB"), 8);
  assert.equal(parseRamGB("8GB"), 8);
  assert.equal(parseRamGB("16"), 16);
  assert.equal(parseRamGB("32 gb"), 32);
});

test("parseRamGB: หน่วย MB → แปลงเป็น GB", () => {
  assert.equal(parseRamGB("8192 MB"), 8);
  assert.equal(parseRamGB("4096mb"), 4);
});

test("parseRamGB: ค่าว่าง/ไม่มีตัวเลข → null", () => {
  assert.equal(parseRamGB(null), null);
  assert.equal(parseRamGB(""), null);
  assert.equal(parseRamGB("N/A"), null);
});

test("parseRamGB: ไม่หลงเลขจาก DDRx", () => {
  assert.equal(parseRamGB("DDR4 16GB"), 16);
  assert.equal(parseRamGB("16GB DDR4 3200MHz"), 16);
  assert.equal(parseRamGB("DDR3 4GB"), 4);
  assert.equal(parseRamGB("8GB DDR4"), 8);
});

test("parseRamGB: NxM และ M+M", () => {
  assert.equal(parseRamGB("2x8GB"), 16);
  assert.equal(parseRamGB("2 x 8 GB"), 16);
  assert.equal(parseRamGB("8+8"), 16);
  assert.equal(parseRamGB("4+4 GB"), 8);
});

test("ageYearsOf: คำนวณอายุจาก now ที่กำหนด", () => {
  const now = new Date("2026-01-01T00:00:00Z").getTime();
  assert.equal(ageYearsOf("2020-01-01T00:00:00Z", now), 6);
  assert.equal(ageYearsOf(null, now), null);
});

test("warrantyDaysOf: วันเหลือ/หมดแล้ว", () => {
  const now = new Date("2026-07-13T10:00:00Z").getTime();
  assert.equal(warrantyDaysOf("2026-07-23", now), 10);
  assert.equal(warrantyDaysOf("2026-07-03", now), -10);
  assert.equal(warrantyDaysOf("2026-07-13", now), 0);
  assert.equal(warrantyDaysOf(null, now), null);
});
