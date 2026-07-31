import { test } from "node:test";
import assert from "node:assert/strict";
import { loanDeviceLabel, loanDeviceIconKey, loanDeviceSublabel } from "./loan-device-label";

const computer = { categoryCode: "01", categoryNameTh: "เครื่องคอมพิวเตอร์" };

test("loanDeviceLabel: หมวดคอมพิวเตอร์ใช้ itemType", () => {
  assert.equal(loanDeviceLabel({ ...computer, itemType: "Notebook" }), "โน้ตบุ๊ก");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "PC" }), "คอมพิวเตอร์ตั้งโต๊ะ");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "AIO" }), "ออลอินวัน");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "SERVER" }), "เซิร์ฟเวอร์");
});

// itemType เป็น free text ไม่ใช่ enum — เคยมี Mini PC สะกด 3 แบบพร้อมกันในระบบจริงมาแล้ว
// (ล้างข้อมูลไปเมื่อ 2026-07-31 แต่กันไว้เพราะไม่มีอะไรห้ามคนพิมพ์เข้ามาใหม่)
test("loanDeviceLabel: itemType ตัวพิมพ์/ช่องว่างไม่ตรงกันต้องได้ผลเดียวกัน", () => {
  assert.equal(loanDeviceLabel({ ...computer, itemType: "Mini PC" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "MINi PC" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "MINI PC" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "mini  pc" }), "มินิพีซี");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "  notebook  " }), "โน้ตบุ๊ก");
});

// ค่าที่พิมพ์ผิด/ว่าง ห้ามหลุดไปโชว์ให้พนักงานเห็นเป็นข้อความดิบ
// (ยังมีแถว null เหลืออยู่ 1 แถวในระบบจริง)
test("loanDeviceLabel: itemType ที่ไม่รู้จักหรือว่าง fallback เป็นชื่อหมวด", () => {
  assert.equal(loanDeviceLabel({ ...computer, itemType: "ก" }), "เครื่องคอมพิวเตอร์");
  assert.equal(loanDeviceLabel({ ...computer, itemType: null }), "เครื่องคอมพิวเตอร์");
  assert.equal(loanDeviceLabel({ ...computer, itemType: "   " }), "เครื่องคอมพิวเตอร์");
});

test("loanDeviceLabel: หมวดอื่นใช้ชื่อหมวด ไม่สนใจ itemType", () => {
  assert.equal(loanDeviceLabel({ categoryCode: "08", categoryNameTh: "โทรทัศน์", itemType: "LED" }), "โทรทัศน์");
  assert.equal(loanDeviceLabel({ categoryCode: "14", categoryNameTh: "เครื่องพิมพ์", itemType: "Office Laser" }), "เครื่องพิมพ์");
  assert.equal(loanDeviceLabel({ categoryCode: "07", categoryNameTh: "แท็บเล็ต", itemType: null }), "แท็บเล็ต");
});

test("loanDeviceIconKey: หมวดคอมพิวเตอร์แยกโน้ตบุ๊กออกจากตั้งโต๊ะ", () => {
  assert.equal(loanDeviceIconKey({ ...computer, itemType: "Notebook" }), "notebook");
  assert.equal(loanDeviceIconKey({ ...computer, itemType: "PC" }), "desktop");
  assert.equal(loanDeviceIconKey({ ...computer, itemType: "AIO" }), "desktop");
  assert.equal(loanDeviceIconKey({ ...computer, itemType: null }), "desktop");
});

test("loanDeviceIconKey: หมวดอื่น map ตามรหัสหมวด", () => {
  assert.equal(loanDeviceIconKey({ categoryCode: "07", categoryNameTh: "แท็บเล็ต", itemType: null }), "tablet");
  assert.equal(loanDeviceIconKey({ categoryCode: "08", categoryNameTh: "โทรทัศน์", itemType: null }), "tv");
  assert.equal(loanDeviceIconKey({ categoryCode: "14", categoryNameTh: "เครื่องพิมพ์", itemType: null }), "printer");
  assert.equal(loanDeviceIconKey({ categoryCode: "02", categoryNameTh: "จอมอนิเตอร์", itemType: null }), "monitor");
  assert.equal(loanDeviceIconKey({ categoryCode: "09", categoryNameTh: "โทรศัพท์มือถือ", itemType: null }), "phone");
  assert.equal(loanDeviceIconKey({ categoryCode: "04", categoryNameTh: "อุปกรณ์เสริม", itemType: null }), "other");
});

test("loanDeviceSublabel: ครบทั้งสี่ฟิลด์ต้องต่อกันด้วยช่องว่างและรวม screenSize ด้วย", () => {
  assert.equal(
    loanDeviceSublabel({ brand: "Dell", series: "Latitude 5420", screenSize: "14 นิ้ว", deviceName: "NB-IT-01" }),
    "Dell Latitude 5420 14 นิ้ว",
  );
});

test("loanDeviceSublabel: มี brand/series แต่ screenSize เป็น null ต้องไม่มีช่องว่างเกิน", () => {
  assert.equal(
    loanDeviceSublabel({ brand: "Dell", series: "Latitude 5420", screenSize: null, deviceName: "NB-IT-01" }),
    "Dell Latitude 5420",
  );
});

test("loanDeviceSublabel: brand/series/screenSize ว่างหมด fallback เป็น deviceName", () => {
  assert.equal(
    loanDeviceSublabel({ brand: null, series: null, screenSize: null, deviceName: "NB-IT-01" }),
    "NB-IT-01",
  );
});

test("loanDeviceSublabel: ไม่มีข้อมูลเลยคืนสตริงว่าง", () => {
  assert.equal(loanDeviceSublabel({ brand: null, series: null, screenSize: null, deviceName: null }), "");
  assert.equal(loanDeviceSublabel({ brand: "", series: "", screenSize: "", deviceName: "" }), "");
});
