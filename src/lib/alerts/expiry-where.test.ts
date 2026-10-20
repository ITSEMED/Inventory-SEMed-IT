import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dateWindow, EXPIRY_EXCLUDED_ASSET_STATUSES, ispContractWhere, mobileSimWhere, networkSimWhere,
  softwareLicenseExpiryWhere, upsBatteryWhere, warrantyExpiredWhere, warrantySoonWhere,
} from "./expiry-where";

const today = new Date("2026-10-20T00:00:00.000Z"); // thTodayDate() — เที่ยงคืน UTC ของวันนี้ตามเวลาไทย

test("dateWindow: เริ่มที่เที่ยงคืนวันนี้ (แถวที่หมดวันนี้ยังอยู่ในช่วง) ปลายช่วง = วันนี้ + N วัน", () => {
  const w = dateWindow(today, 30);
  assert.equal(w.gte.toISOString(), "2026-10-20T00:00:00.000Z");
  assert.equal(w.lte.toISOString(), "2026-11-19T00:00:00.000Z");
});

test("UPS / SIM มือถือ / SIM เครือข่าย / ISP ตัดเครื่องที่ retired, transferred, lost ทิ้งทุกตัว", () => {
  assert.deepEqual([...EXPIRY_EXCLUDED_ASSET_STATUSES].sort(), ["lost", "retired", "transferred"]);
  for (const w of [upsBatteryWhere(today, 30), mobileSimWhere(today, 30), networkSimWhere(today, 30), ispContractWhere(today, 90)]) {
    assert.deepEqual(w.asset, { status: { notIn: ["retired", "transferred", "lost"] } });
  }
});

test("ตัวนับกับรายการได้เงื่อนไขเดียวกันเมื่อส่งวันเดียวกัน (ไม่มีนาฬิกาซ่อนใน builder)", () => {
  assert.deepEqual(upsBatteryWhere(today, 30), upsBatteryWhere(new Date(today), 30));
  assert.deepEqual(mobileSimWhere(today, 30).simExpiry, dateWindow(today, 30));
  assert.deepEqual(networkSimWhere(today, 30).simRenewalDate, dateWindow(today, 30));
});

test("ประกัน: ใกล้หมดเริ่มวันนี้ หมดแล้ว = ก่อนวันนี้ (ไม่ซ้อนกัน)", () => {
  assert.deepEqual(warrantySoonWhere(today, 90).warrantyEnd, dateWindow(today, 90));
  assert.deepEqual(warrantyExpiredWhere(today).warrantyEnd, { lt: today });
});

test("ลิขสิทธิ์ซอฟต์แวร์: ไม่นับใบที่ลบหรือยกเลิกแล้ว", () => {
  const w = softwareLicenseExpiryWhere(today, 90);
  assert.equal(w.deletedAt, null);
  assert.equal(w.cancelledAt, null);
  assert.deepEqual(w.expiryDate, dateWindow(today, 90));
});
