import { test } from "node:test";
import assert from "node:assert/strict";
import { groupVendorHoldings, UNKNOWN_VENDOR_KEY, UNKNOWN_VENDOR_LABEL } from "./vendor-holdings";

const NOW = new Date("2026-08-13T00:00:00Z").getTime();
const daysAgo = (n: number) => new Date(NOW - n * 86400000);
const daysAhead = (n: number) => new Date(NOW + n * 86400000);

test("groupVendorHoldings: รวมร้านเดียวกันที่สะกดคนละตัวพิมพ์เป็นกลุ่มเดียว", () => {
  const out = groupVendorHoldings(
    [
      { vendorName: "Dell", sentDate: daysAgo(3), expectedReturn: null },
      { vendorName: "dell", sentDate: daysAgo(1), expectedReturn: null },
      { vendorName: " DELL ", sentDate: daysAgo(2), expectedReturn: null },
    ],
    NOW,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].count, 3);
  assert.equal(out[0].label, "Dell"); // ใช้ตัวสะกดแรกที่เจอเป็นชื่อแสดง
});

test("groupVendorHoldings: นับเกินกำหนดเฉพาะใบที่วันนัดคืนผ่านไปแล้ว", () => {
  const out = groupVendorHoldings(
    [
      { vendorName: "ABC", sentDate: daysAgo(10), expectedReturn: daysAgo(2) },
      { vendorName: "ABC", sentDate: daysAgo(5), expectedReturn: daysAhead(3) },
      { vendorName: "ABC", sentDate: daysAgo(1), expectedReturn: null },
    ],
    NOW,
  );
  assert.equal(out[0].count, 3);
  assert.equal(out[0].overdue, 1);
});

test("groupVendorHoldings: maxDaysOut คือใบที่ค้างนานสุดของร้านนั้น", () => {
  const out = groupVendorHoldings(
    [
      { vendorName: "ABC", sentDate: daysAgo(4), expectedReturn: null },
      { vendorName: "ABC", sentDate: daysAgo(12), expectedReturn: null },
    ],
    NOW,
  );
  assert.equal(out[0].maxDaysOut, 12);
});

test("groupVendorHoldings: เรียงร้านที่ค้างนานสุดขึ้นก่อน", () => {
  const out = groupVendorHoldings(
    [
      { vendorName: "เร็ว", sentDate: daysAgo(2), expectedReturn: null },
      { vendorName: "ช้า", sentDate: daysAgo(30), expectedReturn: null },
      { vendorName: "กลาง", sentDate: daysAgo(9), expectedReturn: null },
    ],
    NOW,
  );
  assert.deepEqual(out.map((g) => g.label), ["ช้า", "กลาง", "เร็ว"]);
});

test("groupVendorHoldings: ใบที่ไม่ระบุร้านไม่หายจากยอดรวม และถูกดันไปท้ายสุด", () => {
  const out = groupVendorHoldings(
    [
      { vendorName: null, sentDate: null, expectedReturn: null },
      { vendorName: "", sentDate: null, expectedReturn: null },
      { vendorName: "ABC", sentDate: daysAgo(1), expectedReturn: null },
    ],
    NOW,
  );
  assert.equal(out.length, 2);
  const unknown = out[out.length - 1];
  assert.equal(unknown.key, UNKNOWN_VENDOR_KEY);
  assert.equal(unknown.label, UNKNOWN_VENDOR_LABEL);
  assert.equal(unknown.count, 2);
  assert.equal(out.reduce((sum, g) => sum + g.count, 0), 3);
});

test("groupVendorHoldings: วันส่งเป็นอนาคต (คีย์วันผิด) ไม่ทำให้ค่าติดลบ", () => {
  const out = groupVendorHoldings(
    [{ vendorName: "ABC", sentDate: daysAhead(5), expectedReturn: null }],
    NOW,
  );
  assert.equal(out[0].maxDaysOut, 0);
});

test("groupVendorHoldings: ไม่มีใบเลย → ลิสต์ว่าง", () => {
  assert.deepEqual(groupVendorHoldings([], NOW), []);
});
