import { test } from "node:test";
import assert from "node:assert/strict";
import { PAIR_TTL_MS, isPairExpired, newPairCode } from "./pairing.pure";

test("newPairCode: 6 หลักตัวเลขเสมอ รวมขึ้นต้น 0 และค่าสุดขอบ", () => {
  assert.equal(newPairCode(() => 0), "000000");
  assert.equal(newPairCode(() => 0.000042), "000042");
  assert.equal(newPairCode(() => 0.999999999), "999999");
  assert.equal(newPairCode(() => 1), "999999");
  for (let i = 0; i < 200; i++) assert.match(newPairCode(Math.random), /^\d{6}$/);
});

test("isPairExpired: ที่ 10:00 นาทีพอดี = หมดอายุ", () => {
  const created = new Date("2026-10-27T03:00:00Z");
  const exp = new Date(created.getTime() + PAIR_TTL_MS);
  assert.equal(isPairExpired(exp, new Date(exp.getTime() - 1)), false);
  assert.equal(isPairExpired(exp, exp), true);
  assert.equal(isPairExpired(exp, new Date(exp.getTime() + 1)), true);
});
