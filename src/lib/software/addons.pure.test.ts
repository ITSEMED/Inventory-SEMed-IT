import { test } from "node:test";
import assert from "node:assert/strict";
import { addonActive, addonTag, addonYearly, planCost, type AddonRow } from "./addons.pure";

const addon = (over: Partial<AddonRow> = {}): AddonRow => ({
  id: 1, licenseId: 1, name: "เพิ่มผู้ใช้งาน 10 คน", kind: "seats", quantity: 10, unit: null, billingCycle: "monthly",
  priceMode: "flat", price: 1200, priceIncludesVat: false, startISO: "2026-06-15", expiryISO: null, followMainExpiry: true, notes: null, ...over,
});
// PEAK จริง: PRO Plus 10 ที่นั่ง เหมา 12,000/ปี + เพิ่มผู้ใช้ 10 คน 1,200/เดือน + ช่องทางการเงิน 25 ช่อง ฟรี
const peak = {
  pricePerSeat: null, totalSeats: 10, purchasePrice: 12000, billingCycle: "annual", endISO: "2027-06-14",
  addons: [addon(), addon({ id: 2, name: "เพิ่มช่องทางการเงิน 25 ช่องทาง", kind: "other", quantity: 25, unit: "ช่องทาง", billingCycle: "free", price: null })],
};

test("PEAK: ที่นั่งรวม 20 ค่าต่อปี 26,400 ต่อที่นั่ง 1,320", () => {
  const c = planCost(peak, "2026-10-28");
  assert.equal(c.total, 20);
  assert.equal(c.baseTotal, 10);
  assert.equal(c.extraSeats, 10);
  assert.equal(c.baseYearly, 12000);
  assert.equal(c.addonYearly, 14400);
  assert.equal(c.yearly, 26400);
  assert.equal(c.perSeatYear, 1320);
  assert.equal(c.active.length, 2);
});

test("แพ็กเสริมชนิดอื่นไม่เพิ่มที่นั่ง และฟรีไม่มีค่าต่อปี", () => {
  const free = peak.addons[1];
  assert.equal(addonYearly(free), null);
  assert.equal(planCost({ ...peak, addons: [free] }, "2026-10-28").total, 10);
});

test("ราคาต่อหน่วย × จำนวน และราคารวม VAT ถูกหารออก", () => {
  assert.equal(addonYearly(addon({ priceMode: "unit", price: 120, billingCycle: "monthly" })), 14400);
  assert.equal(Math.round(addonYearly(addon({ price: 12840, billingCycle: "annual", priceIncludesVat: true })) ?? 0), 12000);
});

test("แพ็กเสริมที่หมดอายุแล้วไม่นับ", () => {
  const own = addon({ followMainExpiry: false, expiryISO: "2026-10-27" });
  assert.equal(addonActive(own, "2027-06-14", "2026-10-28"), false);
  assert.equal(addonActive(own, "2027-06-14", "2026-10-27"), true);
  assert.equal(planCost({ ...peak, addons: [own] }, "2026-10-28").total, 10);
  // หมดพร้อมแผนหลัก: แผนหลักหมดแล้ว แพ็กเสริมก็หมด
  assert.equal(addonActive(addon(), "2026-01-01", "2026-10-28"), false);
});

test("ไม่มีแพ็กเสริม: สูตรเดิม (ราคาต่อที่นั่ง หรือราคาเหมา ÷ ที่นั่ง)", () => {
  const c = planCost({ pricePerSeat: 100, totalSeats: 5, purchasePrice: 500, billingCycle: "monthly", endISO: null, addons: [] }, "2026-10-28");
  assert.equal(c.total, 5);
  assert.equal(c.yearly, 6000);
  assert.equal(c.perSeatYear, 1200);
  assert.equal(planCost({ pricePerSeat: null, totalSeats: null, purchasePrice: null, billingCycle: null, endISO: null, addons: [] }, "2026-10-28").total, null);
});

test("แผนไม่ระบุจำนวนสิทธิ์แต่มีแพ็กเสริมเพิ่มที่นั่ง → นับเฉพาะที่แพ็กเสริมให้", () => {
  assert.equal(planCost({ ...peak, totalSeats: null, addons: [addon()] }, "2026-10-28").total, 10);
});

test("ป้ายสั้น", () => {
  assert.equal(addonTag(addon()), "+10 ที่นั่ง");
  assert.equal(addonTag(addon({ kind: "other", quantity: 25, unit: "ช่องทาง" })), "25 ช่องทาง");
  assert.equal(addonTag(addon({ quantity: null })), null);
});
