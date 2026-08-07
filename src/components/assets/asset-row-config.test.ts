import { test } from "node:test";
import assert from "node:assert/strict";
import { CARE, ROW_CONFIG, careCounts } from "./asset-row-config";
import type { AssetRow } from "./asset-list-table";

/** วันเมื่อวาน/พรุ่งนี้แบบคงที่ (relative to a fixed "today" ที่ไม่ผูกกับนาฬิกาจริง) */
const PAST = "2020-01-01";
const FUTURE = "2999-01-01";
/** เวลาอ้างอิงคงที่ — เทสต์ต้องให้ผลเดิมไม่ว่ารันวันไหน (เดิมผูกกับ Date.now() จริง) */
const NOW = Date.parse("2026-08-07T00:00:00Z");

function asset(p: Partial<AssetRow>): AssetRow {
  return {
    id: 1, assetId: "11001001", itemType: null, deviceName: null,
    brand: null, series: null, serialNo: null, location: null, status: "active",
    warrantyEnd: null, assignedDate: null, purchasePrice: null, remark: null,
    assignedEmployee: null, department: null,
    edrInstalled: undefined, deviceType: null, osLicenseType: null,
    ...p,
  } as AssetRow;
}

test("warrantyExpired: null ไม่นับ / อดีตนับ / อนาคตไม่นับ", () => {
  assert.equal(CARE.warrantyExpired.match(asset({ warrantyEnd: null }), NOW), false);
  assert.equal(CARE.warrantyExpired.match(asset({ warrantyEnd: PAST }), NOW), true);
  assert.equal(CARE.warrantyExpired.match(asset({ warrantyEnd: FUTURE }), NOW), false);
});

test("noEdr: false นับ / true ไม่นับ / null ไม่นับ", () => {
  assert.equal(CARE.noEdr.match(asset({ edrInstalled: false }), NOW), true);
  assert.equal(CARE.noEdr.match(asset({ edrInstalled: true }), NOW), false);
  assert.equal(CARE.noEdr.match(asset({ edrInstalled: null }), NOW), false);
});

test("unassigned: ไม่มีผู้ใช้นับ / มีผู้ใช้ไม่นับ", () => {
  assert.equal(CARE.unassigned.match(asset({ assignedEmployee: null }), NOW), true);
  assert.equal(CARE.unassigned.match(asset({ assignedEmployee: { fullName: "ก" } }), NOW), false);
});

test("inRepair: status repair นับ / อื่นไม่นับ", () => {
  assert.equal(CARE.inRepair.match(asset({ status: "repair" }), NOW), true);
  assert.equal(CARE.inRepair.match(asset({ status: "active" }), NOW), false);
});

test("careCounts นับครบทุกกฎในชุดเดียว", () => {
  const rows = [
    asset({ id: 1, warrantyEnd: PAST, edrInstalled: false, assignedEmployee: null }),
    asset({ id: 2, status: "repair", edrInstalled: true, assignedEmployee: { fullName: "ข" } }),
  ];
  const c = careCounts(rows, ROW_CONFIG.computer!.care, NOW);
  assert.equal(c.warrantyExpired, 1);
  assert.equal(c.noEdr, 1);
  assert.equal(c.unassigned, 1);
  assert.equal(c.inRepair, 1);
});

test("ROW_CONFIG.computer.chips: ครบ 3 ชิปเมื่อข้อมูลครบ", () => {
  const chips = ROW_CONFIG.computer!.chips(asset({ deviceName: "PC-10-01", osLicenseType: "OEM", edrInstalled: true } as Partial<AssetRow>), NOW);
  assert.equal(chips.length, 3);
  assert.equal(chips[2].label, "EDR");
  assert.equal(chips[2].tone, "good");
});

test("ROW_CONFIG.computer.chips: ตัดชิปที่ข้อมูลว่าง + EDR null ไม่มีชิป", () => {
  const chips = ROW_CONFIG.computer!.chips(asset({ deviceName: null, osLicenseType: null, edrInstalled: null } as Partial<AssetRow>), NOW);
  assert.equal(chips.length, 0);
});

test("ROW_CONFIG.computer.chips: edr=false → ชิป 'ไม่มี EDR' tone bad", () => {
  const chips = ROW_CONFIG.computer!.chips(asset({ edrInstalled: false } as Partial<AssetRow>), NOW);
  assert.equal(chips[0].label, "ไม่มี EDR");
  assert.equal(chips[0].tone, "bad");
});

// ── Phase 7b: config หมวดอื่น ──
test("CARE.batteryDue: null ไม่นับ / ครบใน 30 วันนับ / ไกลไม่นับ", () => {
  const soon = new Date(NOW + 10 * 86400000).toISOString();
  const far = new Date(NOW + 200 * 86400000).toISOString();
  assert.equal(CARE.batteryDue.match(asset({ upsNextBattery: null } as Partial<AssetRow>), NOW), false);
  assert.equal(CARE.batteryDue.match(asset({ upsNextBattery: soon } as Partial<AssetRow>), NOW), true);
  assert.equal(CARE.batteryDue.match(asset({ upsNextBattery: far } as Partial<AssetRow>), NOW), false);
});

test("ROW_CONFIG.ups: care มี batteryDue ไม่มี unassigned", () => {
  const keys = ROW_CONFIG.ups!.care.map((c) => c.key);
  assert.ok(keys.includes("batteryDue"));
  assert.ok(!keys.includes("unassigned"));
});

test("ROW_CONFIG.network: infrastructure — ไม่มี unassigned ใน care", () => {
  const keys = ROW_CONFIG.network!.care.map((c) => c.key);
  assert.ok(!keys.includes("unassigned"));
  assert.ok(keys.includes("warrantyExpired"));
});

test("ROW_CONFIG.network.chips: โชว์ IP เมื่อมี", () => {
  const chips = ROW_CONFIG.network!.chips(asset({ deviceName: "Switch-1", ipAddress: "10.0.0.1" } as Partial<AssetRow>), NOW);
  assert.ok(chips.some((c) => c.label.includes("10.0.0.1")));
});

test("ROW_CONFIG.mobile.chips: ตัดช่องว่างทิ้ง (มีแค่เบอร์)", () => {
  const chips = ROW_CONFIG.mobile!.chips(asset({ phoneNumber: "0812345678", simPackage: null, imei: null } as Partial<AssetRow>), NOW);
  assert.equal(chips.length, 1);
  assert.equal(chips[0].label, "0812345678");
});
