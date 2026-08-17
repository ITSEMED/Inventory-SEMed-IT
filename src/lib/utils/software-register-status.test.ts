import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveRegisterStatus, REGISTER_STATUS_LABEL } from "./software-register-status";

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

test("REGISTER_STATUS_LABEL ครบทั้ง 5 สถานะเป็นภาษาไทย", () => {
  assert.equal(REGISTER_STATUS_LABEL.active, "ใช้งานอยู่");
  assert.equal(REGISTER_STATUS_LABEL.nearExpiry, "ใกล้หมดอายุ");
  assert.equal(REGISTER_STATUS_LABEL.pendingRenewal, "รอต่ออายุ");
  assert.equal(REGISTER_STATUS_LABEL.expired, "หมดอายุแล้ว");
  assert.equal(REGISTER_STATUS_LABEL.cancelled, "ยกเลิกใช้งาน");
});
