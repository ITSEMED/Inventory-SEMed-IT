import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeRatings, type RatingRow } from "./ratings";

const row = (rating: number, channelKey = "it_support", channelLabel = "IT Support"): RatingRow => ({
  kind: "request", id: rating, requestNo: `RQ-${rating}`, topic: "t", channelKey, channelLabel, rating, comment: null, ratedAt: "2026-10-27T08:00:00.000Z",
});

test("summarizeRatings: ไม่มีคะแนน → average เป็น null ไม่ใช่ 0", () => {
  const s = summarizeRatings([], 6);
  assert.equal(s.count, 0);
  assert.equal(s.average, null);
  assert.equal(s.responseRate, 0);
  assert.deepEqual(s.channels, []);
});

test("summarizeRatings: ไม่มีงานที่ปิด → responseRate เป็น null", () => {
  assert.equal(summarizeRatings([], 0).responseRate, null);
});

test("summarizeRatings: เฉลี่ย แยกดาว และแยกช่องรับงาน", () => {
  const s = summarizeRatings([row(5), row(4), row(3, "design", "งานกราฟิก")], 10);
  assert.equal(s.count, 3);
  assert.equal(s.average, 4);
  assert.deepEqual(s.distribution, [0, 0, 0, 1, 1, 1]);
  assert.deepEqual(s.channels, [
    { key: "it_support", label: "IT Support", count: 2, average: 4.5 },
    { key: "design", label: "งานกราฟิก", count: 1, average: 3 },
  ]);
  assert.ok(Math.abs((s.responseRate ?? 0) - 0.3) < 1e-9);
});

test("summarizeRatings: ข้ามค่าคะแนนที่อยู่นอก 1–5", () => {
  assert.equal(summarizeRatings([row(0), row(6), row(5)], 1).count, 1);
});

test("summarizeRatings: responseRate ไม่เกิน 100%", () => {
  assert.equal(summarizeRatings([row(5), row(5)], 1).responseRate, 1);
});
