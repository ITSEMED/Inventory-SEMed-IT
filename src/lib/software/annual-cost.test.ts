import { test } from "node:test";
import assert from "node:assert/strict";
import { annualCost } from "./annual-cost";

const base = { pricePerSeat: null, totalSeats: null, purchasePrice: null, billingCycle: null };

test("รายเดือน = ฐาน × 12", () => {
  assert.equal(annualCost({ ...base, pricePerSeat: 100, totalSeats: 10, billingCycle: "monthly" }), 12000);
});

test("รายปี = ฐานตรง ๆ", () => {
  assert.equal(annualCost({ ...base, pricePerSeat: 100, totalSeats: 10, billingCycle: "annual" }), 1000);
});

test("ซื้อขาด ไม่มีค่าใช้จ่ายรายปี", () => {
  assert.equal(annualCost({ ...base, purchasePrice: 50000, billingCycle: "perpetual" }), null);
});

test("ไม่มีราคา/seat → ใช้ยอดรวมแทน", () => {
  assert.equal(annualCost({ ...base, purchasePrice: 24000, billingCycle: "annual" }), 24000);
  assert.equal(annualCost({ ...base, purchasePrice: 2000, billingCycle: "monthly" }), 24000);
});

test("ราคา/seat ครบคู่กับ seat ชนะยอดรวมที่กรอกมา", () => {
  assert.equal(annualCost({ pricePerSeat: 50, totalSeats: 4, purchasePrice: 999999, billingCycle: "annual" }), 200);
});

test("ราคาที่กรอกรวม VAT → หาร 1.07 ออกเป็นยอดก่อน VAT", () => {
  assert.equal(Math.round(annualCost({ ...base, purchasePrice: 12840, billingCycle: "annual", includesVat: true }) ?? 0), 12000);
  assert.equal(annualCost({ ...base, purchasePrice: 12000, billingCycle: "annual", includesVat: false }), 12000);
});

test("ข้อมูลไม่พอ → null (ไม่เดา)", () => {
  assert.equal(annualCost(base), null);
  assert.equal(annualCost({ ...base, billingCycle: "annual" }), null);          // ไม่มีราคาเลย
  assert.equal(annualCost({ ...base, purchasePrice: 1000 }), null);              // ไม่รู้รอบบิล
  assert.equal(annualCost({ ...base, pricePerSeat: 100, billingCycle: "annual" }), null); // มีราคา/seat แต่ไม่รู้จำนวน seat
});
