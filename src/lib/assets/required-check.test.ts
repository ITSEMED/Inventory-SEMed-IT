import { test } from "node:test";
import assert from "node:assert/strict";
import { missingRequiredFields, type RequiredCheckInput } from "./required-check";

const cfg = (o: Record<string, { label: string; required?: boolean; visible?: boolean }>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { label: v.label, required: v.required ?? true, visible: v.visible ?? true }]));

const base: RequiredCheckInput = {
  categoryCode: "01",
  values: { deviceName: "", brand: "", serialNo: "" },
  fieldConfig: cfg({ deviceName: { label: "ชื่อเครื่อง" }, brand: { label: "ยี่ห้อ" }, serialNo: { label: "Serial No." } }),
};

test("คืนช่องที่ขาด **ทั้งหมดในครั้งเดียว** ไม่ใช่ทีละช่อง", () => {
  const miss = missingRequiredFields(base);
  assert.deepEqual(miss.map((m) => m.key), ["deviceName", "brand", "serialNo"]);
  assert.deepEqual(miss.map((m) => m.label), ["ชื่อเครื่อง", "ยี่ห้อ", "Serial No."]);
});

test("กรอกครบแล้วไม่มีอะไรขาด", () => {
  const miss = missingRequiredFields({ ...base, values: { deviceName: "PC-01", brand: "Dell", serialNo: "SN1" } });
  assert.deepEqual(miss, []);
});

test("ช่องว่างล้วนถือว่าไม่ได้กรอก", () => {
  assert.equal(missingRequiredFields({ ...base, values: { deviceName: "   ", brand: "Dell", serialNo: "SN1" } }).length, 1);
});

test("ช่องที่ไม่ได้ตั้งบังคับ หรือถูกซ่อนไว้ ไม่นับว่าขาด", () => {
  const c = cfg({ deviceName: { label: "ชื่อเครื่อง", required: false }, brand: { label: "ยี่ห้อ", visible: false } });
  assert.deepEqual(missingRequiredFields({ ...base, fieldConfig: c, values: { deviceName: "", brand: "" } }), []);
});

test("ไม่มี fieldConfig เลย (ยังโหลดไม่เสร็จ) ต้องไม่บล็อกผู้ใช้", () => {
  assert.deepEqual(missingRequiredFields({ ...base, fieldConfig: undefined }), []);
});

// ── ช่องที่มีเฉพาะบางหมวด ────────────────────────────────────────────────────

test("ขนาดจอบังคับเฉพาะจอมอนิเตอร์กับทีวี", () => {
  const c = cfg({ screenSize: { label: "ขนาดจอ" } });
  assert.equal(missingRequiredFields({ categoryCode: "02", values: { screenSize: "" }, fieldConfig: c }).length, 1);
  assert.equal(missingRequiredFields({ categoryCode: "08", values: { screenSize: "" }, fieldConfig: c }).length, 1);
  assert.equal(missingRequiredFields({ categoryCode: "01", values: { screenSize: "" }, fieldConfig: c }).length, 0,
    "คอมพิวเตอร์ไม่มีช่องนี้ในฟอร์ม บังคับไปก็กรอกไม่ได้");
});

test("เบอร์โทรตั้งโต๊ะบังคับเฉพาะหมวดโทรศัพท์", () => {
  const c = cfg({ deskPhone: { label: "เบอร์โทร" } });
  assert.equal(missingRequiredFields({ categoryCode: "06", values: { deskPhone: "" }, fieldConfig: c }).length, 1);
  assert.equal(missingRequiredFields({ categoryCode: "01", values: { deskPhone: "" }, fieldConfig: c }).length, 0);
});

test("ค่าที่ไม่ใช่สตริง (null/ตัวเลข) จัดการได้", () => {
  const c = cfg({ purchasePrice: { label: "ราคา" } });
  assert.equal(missingRequiredFields({ categoryCode: "01", values: { purchasePrice: null }, fieldConfig: c }).length, 1);
  assert.equal(missingRequiredFields({ categoryCode: "01", values: { purchasePrice: "0" }, fieldConfig: c }).length, 0,
    "ราคา 0 คือค่าที่กรอกแล้ว ไม่ใช่ช่องว่าง");
});

test("ช่องในตารางย่อยที่ตั้งบังคับ: ตรวจเฉพาะเมื่อมีความหมายกับเครื่องนั้น และคืน key เป็นชื่อช่องในฟอร์ม", () => {
  const c = cfg({ simExpiry: { label: "วันหมดอายุ SIM" }, nextBatteryChangeDate: { label: "วันเปลี่ยนแบต" }, simRenewalDate: { label: "วันต่ออายุ SIM" } });
  // มือถือที่มีเบอร์ต้องกรอกวันหมดอายุซิม · ไม่มีเบอร์ไม่ต้อง
  assert.deepEqual(missingRequiredFields({ categoryCode: "09", values: { phoneNumber: "0812345678", simExpiry: "" }, fieldConfig: c }).map((m) => m.key), ["simExpiry"]);
  assert.equal(missingRequiredFields({ categoryCode: "09", values: { phoneNumber: "" }, fieldConfig: c }).length, 0);
  // UPS: เฉพาะตอนเพิ่มเครื่อง
  assert.deepEqual(missingRequiredFields({ categoryCode: "05", values: { upsBatteryNext: "" }, fieldConfig: c, mode: "add" }).map((m) => m.key), ["upsBatteryNext"]);
  assert.equal(missingRequiredFields({ categoryCode: "05", values: { upsBatteryNext: "" }, fieldConfig: c, mode: "edit" }).length, 0);
  // เครือข่าย: Router เท่านั้น (คำสะกดผิดที่มีอยู่จริงยังนับ)
  assert.equal(missingRequiredFields({ categoryCode: "13", values: { itemType: "Rounter 4G", simRenewalDate: "" }, fieldConfig: c }).length, 1);
  assert.equal(missingRequiredFields({ categoryCode: "13", values: { itemType: "Switch POE", simRenewalDate: "" }, fieldConfig: c }).length, 0);
  // หมวดอื่นไม่โดน
  assert.equal(missingRequiredFields({ categoryCode: "01", values: { phoneNumber: "1" }, fieldConfig: c, mode: "add" }).length, 0);
});
