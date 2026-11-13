import { test } from "node:test";
import assert from "node:assert/strict";
import { todayItems, todayCountOf, ageBuckets, dayGroups, daysSince, kpiMonthCounts, type ViewItem } from "./board-view";
import { ALERT_CATEGORY_BY_KEY, countRedTier } from "./registry";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";

const it = (o: Partial<ViewItem> = {}): ViewItem => ({ name: "x", sub: "", href: "/x", ...o });

test("todayItems ใช้กฎเดียวกับเลขแดงบนกระดิ่ง (countRedTier)", () => {
  const data = {
    outOfStock: [it(), it()],                       // always → นับทั้งหมด
    warranty: [it({ days: 21 }), it({ days: 43 })], // byDays → เฉพาะ ≤30 วัน
    warrantyExpired: [it({ days: -3 })],            // never → ไม่นับ
    pendingAccessRequests: [it()],
  };
  const today = todayItems(data, DEFAULT_POLICY.redTierDays);
  assert.equal(today.length, countRedTier(data, DEFAULT_POLICY.redTierDays));
  assert.equal(today.length, 4);
  assert.deepEqual(today.map((t) => t.cat.key), ["outOfStock", "outOfStock", "pendingAccessRequests", "warranty"]);
});

test("todayCountOf: หมวด never ได้ 0 เสมอ", () => {
  assert.equal(todayCountOf(ALERT_CATEGORY_BY_KEY.warrantyExpired, [it({ days: -1 })], DEFAULT_POLICY.redTierDays), 0);
  assert.equal(todayCountOf(ALERT_CATEGORY_BY_KEY.warranty, [it({ days: 21 }), it({ days: 60 })], DEFAULT_POLICY.redTierDays), 1);
  assert.equal(todayCountOf(ALERT_CATEGORY_BY_KEY.outOfStock, [it(), it()], DEFAULT_POLICY.redTierDays), 2);
});

test("ageBuckets แบ่งตามอายุที่ค้าง (days ติดลบ) และข้ามรายการที่ไม่มี days", () => {
  const b = ageBuckets([it({ days: -3 }), it({ days: -30 }), it({ days: -31 }), it({ days: -90 }), it({ days: -307 }), it({ days: -368 }), it({ days: null })]);
  assert.deepEqual(b.map((x) => x.count), [2, 2, 1, 1]);
});

test("dayGroups รวมวันเดียวกัน เรียงจากน้อยไปมาก ข้ามค่าติดลบ/ว่าง", () => {
  assert.deepEqual(dayGroups([43, 21, 21, null, 33, -2, 21, undefined]), [[21, 3], [33, 1], [43, 1]]);
});

test("daysSince รับทั้ง yyyy-mm-dd และ yyyymmdd · อ่านไม่ออกคืน null", () => {
  assert.equal(daysSince("2026-09-27", "2026-10-03"), 6);
  assert.equal(daysSince("20260917", "2026-10-03"), 16);
  assert.equal(daysSince("never", "2026-10-03"), null);
  assert.equal(daysSince(undefined, "2026-10-03"), null);
});

test("kpiMonthCounts นับต่อเดือนของปีล่าสุด และบอกเดือนสุดท้ายที่มีรายการ", () => {
  const r = kpiMonthCounts([it({ conditionParts: "2026-1" }), it({ conditionParts: "2026-4" }), it({ conditionParts: "2026-4" }), it({ conditionParts: "2025-12" }), it({ conditionParts: "bad" })]);
  assert.ok(r);
  assert.equal(r.year, 2026);
  assert.equal(r.counts[0], 1);
  assert.equal(r.counts[3], 2);
  assert.equal(r.counts[11], 0); // ของปี 2025 ไม่ปนเข้ามา
  assert.equal(r.lastMonth, 4);
  assert.equal(kpiMonthCounts([it()]), null);
});
