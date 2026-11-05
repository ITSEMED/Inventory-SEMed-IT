import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSignupKey, formatSignupKey, signupKeyStatus, isCompanyEmail } from "./signup-key.pure";

test("normalizeSignupKey: ตัดขีด/ช่องว่าง ตัวพิมพ์เล็ก และแก้ O/I/L ตาม Crockford", () => {
  assert.equal(normalizeSignupKey("k7qm-4xpa-9trc"), "K7QM4XPA9TRC");
  assert.equal(normalizeSignupKey(" K7QM 4XPA 9TRC "), "K7QM4XPA9TRC");
  assert.equal(normalizeSignupKey("OOOO-IIII-LLLL"), "000011111111");
  assert.equal(normalizeSignupKey("K7QM-4XPA-9TR"), null); // สั้นไป
  assert.equal(normalizeSignupKey("K7QM-4XPA-9TRU"), null); // U ไม่อยู่ในชุดอักษร
  assert.equal(formatSignupKey("K7QM4XPA9TRC"), "K7QM-4XPA-9TRC");
});

test("signupKeyStatus: ใช้แล้ว > ยกเลิก > หมดอายุ > รอใช้", () => {
  const now = Date.parse("2026-11-05T10:00:00Z");
  const future = "2026-11-12T10:00:00Z";
  assert.equal(signupKeyStatus({ usedAt: null, revokedAt: null, expiresAt: future }, now), "waiting");
  assert.equal(signupKeyStatus({ usedAt: null, revokedAt: null, expiresAt: "2026-11-05T10:00:00Z" }, now), "expired");
  assert.equal(signupKeyStatus({ usedAt: null, revokedAt: "2026-11-05T09:00:00Z", expiresAt: future }, now), "revoked");
  assert.equal(signupKeyStatus({ usedAt: "2026-11-05T09:00:00Z", revokedAt: null, expiresAt: "2026-11-01T00:00:00Z" }, now), "used");
});

test("isCompanyEmail: รับเฉพาะ @semed.co.th", () => {
  assert.equal(isCompanyEmail("Somchai.J@semed.co.th"), true);
  assert.equal(isCompanyEmail("a@gmail.com"), false);
  assert.equal(isCompanyEmail("a@evil-semed.co.th"), false);
  assert.equal(isCompanyEmail("semed.co.th"), false);
});
