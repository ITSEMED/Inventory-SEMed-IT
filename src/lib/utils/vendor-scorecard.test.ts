import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeTurnaroundDays,
  computeVendorTurnaroundAvg,
  computeRecurrenceRate,
  buildVendorScorecard,
} from "./vendor-scorecard";

test("computeTurnaroundDays: นับวันจากส่งซ่อมถึงรับคืน", () => {
  assert.equal(computeTurnaroundDays(new Date("2026-01-01"), new Date("2026-01-04")), 3);
});

test("computeTurnaroundDays: ยังไม่มีวันใดวันหนึ่ง → null", () => {
  assert.equal(computeTurnaroundDays(null, new Date("2026-01-04")), null);
  assert.equal(computeTurnaroundDays(new Date("2026-01-01"), null), null);
});

test("computeVendorTurnaroundAvg: เฉลี่ยเฉพาะใบที่คำนวณ turnaround ได้", () => {
  const avg = computeVendorTurnaroundAvg([
    { sentDate: new Date("2026-01-01"), returnedDate: new Date("2026-01-03") }, // 2 วัน
    { sentDate: new Date("2026-01-01"), returnedDate: new Date("2026-01-05") }, // 4 วัน
    { sentDate: new Date("2026-01-01"), returnedDate: null }, // ยังไม่คืน — ไม่นับ
  ]);
  assert.equal(avg, 3);
});

test("computeVendorTurnaroundAvg: ไม่มีใบที่คืนแล้วเลย → null", () => {
  assert.equal(computeVendorTurnaroundAvg([{ sentDate: new Date(), returnedDate: null }]), null);
});

test("computeRecurrenceRate: เครื่องเดิมเปิดใบใหม่ภายใน 30 วัน → นับซ่อมซ้ำ", () => {
  const rate = computeRecurrenceRate(
    [{ assetId: 1, returnedDate: new Date("2026-01-01") }],
    [
      { assetId: 1, createdAt: new Date("2026-01-10"), status: "open" }, // 9 วันหลัง ภายในหน้าต่าง
    ],
    30,
  );
  assert.equal(rate, 100);
});

test("computeRecurrenceRate: เกินขอบเขตวัน (31 วัน) ไม่นับ", () => {
  const rate = computeRecurrenceRate(
    [{ assetId: 1, returnedDate: new Date("2026-01-01") }],
    [{ assetId: 1, createdAt: new Date("2026-02-01"), status: "open" }], // 31 วันหลัง
    30,
  );
  assert.equal(rate, 0);
});

test("computeRecurrenceRate: พอดี 30 วัน → นับ (ขอบเขตรวม)", () => {
  const returnedAt = new Date("2026-01-01T00:00:00.000Z");
  const followUpAt = new Date(returnedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
  const rate = computeRecurrenceRate(
    [{ assetId: 1, returnedDate: returnedAt }],
    [{ assetId: 1, createdAt: followUpAt, status: "open" }],
    30,
  );
  assert.equal(rate, 100);
});

test("computeRecurrenceRate: ใบถัดไปถูกยกเลิก ไม่นับเป็นซ่อมซ้ำ", () => {
  const rate = computeRecurrenceRate(
    [{ assetId: 1, returnedDate: new Date("2026-01-01") }],
    [{ assetId: 1, createdAt: new Date("2026-01-05"), status: "cancelled" }],
    30,
  );
  assert.equal(rate, 0);
});

test("computeRecurrenceRate: ไม่มีใบที่คืนแล้ว → null", () => {
  assert.equal(computeRecurrenceRate([{ assetId: 1, returnedDate: null }], [], 30), null);
});

test("buildVendorScorecard: จัดกลุ่มตาม vendorKey รวมจำนวน+ค่าใช้จ่าย", () => {
  const rows = buildVendorScorecard(
    [
      { vendorKey: "1", vendorLabel: "Advice", assetId: 1, status: "returned", cost: 1000, sentDate: new Date("2026-01-01"), returnedDate: new Date("2026-01-03") },
      { vendorKey: "1", vendorLabel: "Advice", assetId: 2, status: "open", cost: null, sentDate: new Date("2026-01-05"), returnedDate: null },
    ],
    [],
    30,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].vendorLabel, "Advice");
  assert.equal(rows[0].ticketCount, 2);
  assert.equal(rows[0].totalCost, 1000);
  assert.equal(rows[0].avgTurnaroundDays, 2);
});

test("buildVendorScorecard: ร้านที่มีแต่ชื่อ (ไม่มี Vendor record) ก็จัดกลุ่มได้ปกติ", () => {
  const rows = buildVendorScorecard(
    [
      { vendorKey: "ซ่อมเอง", vendorLabel: "ซ่อมเอง", assetId: 1, status: "returned", cost: 0, sentDate: new Date("2026-01-01"), returnedDate: new Date("2026-01-02") },
    ],
    [],
    30,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].vendorKey, "ซ่อมเอง");
});
