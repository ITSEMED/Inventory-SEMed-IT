import { test } from "node:test";
import assert from "node:assert/strict";
import { pendingRequestAgeDays, PENDING_REQUEST_STALE_DAYS } from "./pending-request-age";

const now = new Date("2026-08-02T10:00:00");

test("pendingRequestAgeDays: ยื่นวันนี้ → 0", () => {
  assert.equal(pendingRequestAgeDays(new Date("2026-08-02T03:00:00"), now), 0);
});

test("pendingRequestAgeDays: ยื่นเมื่อวาน → 1", () => {
  assert.equal(pendingRequestAgeDays(new Date("2026-08-01T20:00:00"), now), 1);
});

test("pendingRequestAgeDays: ยื่นมา 3 วัน → 3 (เกินเกณฑ์)", () => {
  const days = pendingRequestAgeDays(new Date("2026-07-30T10:00:00"), now);
  assert.equal(days, 3);
  assert.ok(days > PENDING_REQUEST_STALE_DAYS);
});

test("pendingRequestAgeDays: ยื่นมาพอดี 2 วัน → ยังไม่เกินเกณฑ์ (> ไม่ใช่ >=)", () => {
  const days = pendingRequestAgeDays(new Date("2026-07-31T10:00:00"), now);
  assert.equal(days, 2);
  assert.ok(!(days > PENDING_REQUEST_STALE_DAYS));
});

test("pendingRequestAgeDays: รับ ISO string ได้เหมือน Date", () => {
  assert.equal(pendingRequestAgeDays("2026-08-01T20:00:00", now), 1);
});
