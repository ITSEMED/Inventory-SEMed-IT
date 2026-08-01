import { test } from "node:test";
import assert from "node:assert/strict";
import { timeAgo } from "./time-ago";

const isoAt = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString();

test("timeAgo: วันนี้ (past-dated, days===0)", () => {
  assert.equal(timeAgo(isoAt(0)), "วันนี้");
});

test("timeAgo: เมื่อวาน", () => {
  assert.equal(timeAgo(isoAt(-1)), "เมื่อวาน");
});

test("timeAgo: N วันที่แล้ว", () => {
  assert.equal(timeAgo(isoAt(-5)), "5 วันที่แล้ว");
});

test("timeAgo: วันที่ในอนาคต → null (ยังไม่มีอะไรให้รายงาน)", () => {
  assert.equal(timeAgo(isoAt(14)), null);
  assert.equal(timeAgo(isoAt(1)), null);
});
