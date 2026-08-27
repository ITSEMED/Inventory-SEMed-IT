import { test } from "node:test";
import assert from "node:assert/strict";
import { carryOverFields, IDENTITY_KEYS, writePrefill, readPrefill } from "./asset-prefill";
import { BLANK_ASSET_FORM, type AssetFormState } from "@/components/assets/asset-form";

function sample(): AssetFormState {
  return {
    ...BLANK_ASSET_FORM,
    assetId: "11004242", itemType: "Barcode Scanner", deviceName: "Barcode Scanner",
    brand: "Honeywell", series: "Voyager 1200g", serialNo: "SN-0001",
    location: "115", departmentId: "3", vendorName: "ร้าน A", status: "spare",
    remark: "ตัวที่ 1", imei: "1234", phoneNumber: "0800000000", deskPhone: "021",
    anyDeskId: "999", macAddress: "AA:BB", ipAddress: "10.0.0.1", port: "5", deviceNumber: "2",
    osProductKey: "K1", msProductKey: "K2", anyDeskPass: "P1", ubuntuPass: "P2",
    omId: "O1", omPass: "O2", loginPass: "L1", hikconnectPass: "H1",
    customData: { color: "black" },
    color: "ดำ", labelAttached: true,
  };
}

test("carryOverFields: ล้างทุกช่องเอกลักษณ์เป็นค่าว่าง", () => {
  const out = carryOverFields(sample());
  for (const k of IDENTITY_KEYS) assert.equal(out[k], "", `${k} ควรถูกล้าง`);
});

test("carryOverFields: คงช่องที่ไม่ใช่เอกลักษณ์ไว้ครบ (ยี่ห้อ/รุ่น/ผู้ขาย/สถานที่/แผนก/สถานะ/customData)", () => {
  const src = sample();
  const out = carryOverFields(src);
  assert.equal(out.itemType, src.itemType);
  assert.equal(out.deviceName, src.deviceName);
  assert.equal(out.brand, src.brand);
  assert.equal(out.series, src.series);
  assert.equal(out.location, src.location);
  assert.equal(out.departmentId, src.departmentId);
  assert.equal(out.vendorName, src.vendorName);
  assert.equal(out.status, src.status);
  assert.deepEqual(out.customData, src.customData);
  assert.equal(out.color, src.color);
});

test("carryOverFields: ล้าง labelAttached เป็น false เสมอ (ชิ้นถัดไปยังไม่เคยติดป้าย)", () => {
  const out = carryOverFields(sample());
  assert.equal(out.labelAttached, false);
});

test("carryOverFields: ไม่แก้ก้อนต้นฉบับ (immutable)", () => {
  const src = sample();
  const before = { ...src };
  carryOverFields(src);
  assert.deepEqual(src, before);
});

test("writePrefill/readPrefill: ไม่มี window (server) → no-op ปลอดภัย ไม่ throw", () => {
  assert.doesNotThrow(() => writePrefill("01", { brand: "ASUS" }));
  assert.equal(readPrefill("01"), null);
});
