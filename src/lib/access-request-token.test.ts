import test from "node:test";
import assert from "node:assert/strict";
import { tokenState, accessApprovalUrl } from "./access-request-token";

const NOW = new Date(2026, 7, 22, 10, 0);
const FUTURE = new Date(2026, 7, 25);
const PAST = new Date(2026, 7, 20);

test("valid: ยังไม่หมดอายุ ยังไม่ใช้ ไม่ถูกเพิกถอน", () => {
  assert.equal(tokenState({ expiresAt: FUTURE, usedAt: null, revokedAt: null }, NOW), "valid");
});

test("expired: หมดอายุแล้วและยังไม่ได้ใช้", () => {
  assert.equal(tokenState({ expiresAt: PAST, usedAt: null, revokedAt: null }, NOW), "expired");
});

test("used ชนะ expired — ใช้ไปแล้วคือใช้ไปแล้ว ไม่ว่าจะหมดอายุยัง", () => {
  assert.equal(tokenState({ expiresAt: PAST, usedAt: PAST, revokedAt: null }, NOW), "used");
});

test("revoked ชนะทุกอย่าง แม้ใช้ไปแล้วหรือยังไม่หมดอายุ", () => {
  assert.equal(tokenState({ expiresAt: FUTURE, usedAt: null, revokedAt: PAST }, NOW), "revoked");
  assert.equal(tokenState({ expiresAt: FUTURE, usedAt: PAST, revokedAt: PAST }, NOW), "revoked");
});

test("หมดอายุพอดีเวลาปัจจุบัน (<=) ถือว่าหมดอายุแล้ว", () => {
  assert.equal(tokenState({ expiresAt: NOW, usedAt: null, revokedAt: null }, NOW), "expired");
});

test("accessApprovalUrl: ต่อ path ให้ถูกต้องแม้ baseUrl มี trailing slash", () => {
  assert.equal(accessApprovalUrl("https://it.semed.co.th", "abc123"), "https://it.semed.co.th/approve-access/abc123");
  assert.equal(accessApprovalUrl("https://it.semed.co.th/", "abc123"), "https://it.semed.co.th/approve-access/abc123");
});
