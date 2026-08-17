import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveRegisterStatus, daysToRegisterExpiry, REGISTER_STATUS_LABEL } from "./software-register-status";

const NOW = new Date("2026-08-17T00:00:00Z");
const base = { status: "active" as const, expiryDate: null as Date | null, isPerpetual: false, renewalRequested: false };

test("cancelled ชนะทุกเงื่อนไข", () => {
  assert.equal(
    deriveRegisterStatus({ ...base, status: "cancelled", expiryDate: new Date("2020-01-01"), renewalRequested: true }, NOW),
    "cancelled",
  );
});

test("หมดอายุแล้ว (expiryDate < now) → expired", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: new Date("2026-08-01") }, NOW), "expired");
});

test("renewalRequested=true และยังไม่หมดอายุ → pendingRenewal แม้เหลือมากกว่า 90 วัน", () => {
  assert.equal(
    deriveRegisterStatus({ ...base, expiryDate: new Date("2027-08-17"), renewalRequested: true }, NOW),
    "pendingRenewal",
  );
});

test("เหลือ ≤90 วัน ไม่ได้ renewalRequested → nearExpiry", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: new Date("2026-10-01") }, NOW), "nearExpiry");
});

test("เหลือ >90 วัน → active", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: new Date("2027-01-01") }, NOW), "active");
});

test("isPerpetual=true → active ไม่ว่า expiryDate จะเป็นอะไร", () => {
  assert.equal(deriveRegisterStatus({ ...base, isPerpetual: true, expiryDate: new Date("2020-01-01") }, NOW), "active");
});

test("expiryDate เป็น null และไม่ perpetual → active (ไม่ถือว่าหมดอายุ)", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: null }, NOW), "active");
});

test("expiryDate ตรงกับวันนี้พอดี (0 วันเหลือ) → nearExpiry ไม่ใช่ expired", () => {
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: NOW }, NOW), "nearExpiry");
});

test("expiryDate = วันนี้ (เที่ยงคืน) แต่ now = บ่ายของวันเดียวกัน → ยังเป็น nearExpiry ไม่ expired (กันบั๊ก timezone)", () => {
  const laterSameDay = new Date("2026-08-17T14:00:00Z");
  assert.equal(deriveRegisterStatus({ ...base, expiryDate: new Date("2026-08-17T00:00:00Z") }, laterSameDay), "nearExpiry");
});

test("expired ∧ renewalRequested=true พร้อมกัน → expired ชนะ (priority order)", () => {
  assert.equal(
    deriveRegisterStatus({ ...base, expiryDate: new Date("2026-08-01"), renewalRequested: true }, NOW),
    "expired",
  );
});

test("daysToRegisterExpiry: วันเดียวกัน → 0, อนาคต → บวก, อดีต → ลบ", () => {
  // ใช้ local Date constructor ล้วนๆ (ไม่ผสม Z-suffix กับ local) กัน timezone ของเครื่องรันเทสต์ทำให้ผลเพี้ยน
  const anchorNow = new Date(2026, 7, 17, 14, 0, 0);
  const sameDay = new Date(2026, 7, 17, 0, 0, 0);
  const future = new Date(2026, 7, 27, 0, 0, 0);
  const past = new Date(2026, 7, 1, 0, 0, 0);
  assert.equal(daysToRegisterExpiry(sameDay, anchorNow), 0);
  assert.equal(daysToRegisterExpiry(future, anchorNow), 10);
  assert.equal(daysToRegisterExpiry(past, anchorNow), -16);
});

test("REGISTER_STATUS_LABEL ครบทั้ง 5 สถานะเป็นภาษาไทย", () => {
  assert.equal(REGISTER_STATUS_LABEL.active, "ใช้งานอยู่");
  assert.equal(REGISTER_STATUS_LABEL.nearExpiry, "ใกล้หมดอายุ");
  assert.equal(REGISTER_STATUS_LABEL.pendingRenewal, "รอต่ออายุ");
  assert.equal(REGISTER_STATUS_LABEL.expired, "หมดอายุแล้ว");
  assert.equal(REGISTER_STATUS_LABEL.cancelled, "ยกเลิกใช้งาน");
});
