import { test } from "node:test";
import assert from "node:assert/strict";
import { placeText, relocationMovement } from "./asset-relocation";

const NWK = { siteId: 3, siteName: "คลินิกสาขานวนคร" };
const RJN = { siteId: 4, siteName: "คลินิกสาขาโรจนะ" };

test("ย้ายสาขา: ต้นทาง/ปลายทางเป็น สาขา · จุดติดตั้ง", () => {
  const r = relocationMovement({ ...NWK, location: "เคาน์เตอร์ลงทะเบียน" }, { ...RJN, location: "ห้องแลป" });
  assert.deepEqual(r, {
    fromLocation: "คลินิกสาขานวนคร · เคาน์เตอร์ลงทะเบียน",
    toLocation: "คลินิกสาขาโรจนะ · ห้องแลป",
    notes: "ย้ายสาขา: คลินิกสาขานวนคร → คลินิกสาขาโรจนะ",
  });
});

test("ย้ายจุดในสาขาเดียวกัน", () => {
  const r = relocationMovement({ ...RJN, location: "ห้องหมอ" }, { ...RJN, location: "ห้องแลป" });
  assert.equal(r?.notes, "ย้ายจุดติดตั้ง: ห้องหมอ → ห้องแลป");
  assert.equal(r?.toLocation, "คลินิกสาขาโรจนะ · ห้องแลป");
});

test("ไม่มีอะไรเปลี่ยน (ต่างแค่ช่องว่าง) = null", () => {
  assert.equal(relocationMovement({ ...RJN, location: "ห้องหมอ" }, { ...RJN, location: " ห้องหมอ " }), null);
  assert.equal(relocationMovement({ ...RJN, location: null }, { ...RJN, location: "" }), null);
});

test("ค่าว่างไม่แต่งขึ้นเอง", () => {
  const r = relocationMovement({ siteId: null, siteName: null, location: null }, { ...RJN, location: null });
  assert.equal(r?.fromLocation, null);
  assert.equal(r?.toLocation, "คลินิกสาขาโรจนะ");
  assert.equal(r?.notes, "ย้ายสาขา: (ไม่ระบุ) → คลินิกสาขาโรจนะ");
});

test("ตัดให้พอดีคอลัมน์ 100 ตัวอักษร", () => {
  assert.equal(placeText("ก", "ข".repeat(200))!.length, 100);
});
