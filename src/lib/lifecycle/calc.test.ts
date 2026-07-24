import { test } from "node:test";
import assert from "node:assert/strict";
import { assetAgeYears, straightLineBookValue, accumulatedDepreciation, replacementFiscalYearBE, tco } from "./calc";

test("assetAgeYears: null dateAdded → null", () => {
  assert.equal(assetAgeYears(null, new Date("2026-01-01")), null);
});

test("assetAgeYears: 2 ปีพอดี ≈ 2", () => {
  const age = assetAgeYears(new Date("2024-01-01"), new Date("2026-01-01"))!;
  assert.ok(Math.abs(age - 2) < 0.02, `got ${age}`);
});

test("assetAgeYears: asOf ก่อน dateAdded → 0 (ไม่ติดลบ)", () => {
  assert.equal(assetAgeYears(new Date("2026-01-01"), new Date("2025-01-01")), 0);
});

test("bookValue: อายุครึ่งหนึ่งของ life → ครึ่งราคา", () => {
  assert.equal(straightLineBookValue({ price: 20000, usefulLifeYears: 4, ageYears: 2 }), 10000);
});

test("bookValue: อายุเกิน life → 0 (ไม่ติดลบ)", () => {
  assert.equal(straightLineBookValue({ price: 20000, usefulLifeYears: 4, ageYears: 6 }), 0);
});

test("bookValue: life <= 0 → คืนราคาเต็ม (กันหารศูนย์)", () => {
  assert.equal(straightLineBookValue({ price: 20000, usefulLifeYears: 0, ageYears: 3 }), 20000);
});

test("accumulatedDepreciation = price - bookValue", () => {
  assert.equal(accumulatedDepreciation({ price: 20000, usefulLifeYears: 4, ageYears: 2 }), 10000);
});

test("replacementFiscalYearBE: null dateAdded → null", () => {
  assert.equal(replacementFiscalYearBE(null, 5), null);
});

test("replacementFiscalYearBE: ซื้อ ม.ค. 2024 + life 5 = ครบ ม.ค. 2029 → ปีงบ 2572", () => {
  // ม.ค. 2029 อยู่ก่อน ต.ค. → ปีงบ = 2029 + 543 = 2572
  assert.equal(replacementFiscalYearBE(new Date("2024-01-15"), 5), 2572);
});

test("tco = ราคาซื้อ + ค่าซ่อมสะสม", () => {
  assert.equal(tco(20000, 3500), 23500);
});
