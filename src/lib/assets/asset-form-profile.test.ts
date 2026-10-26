import { test } from "node:test";
import assert from "node:assert/strict";
import { adminUrl, netFieldsFor, showIsp, typeMode, upsNextDue, isRouterType, namePrimary, categoryGroupTitle } from "./asset-form-profile";
import { assetFieldFlags } from "@/components/assets/asset-field-flags";

test("ช่องเครือข่ายต่อหมวด: AP/กล้อง/สวิตช์ มีล็อกอิน · เครื่องพิมพ์ USB ไม่มี IP · ซิมเฉพาะ Router", () => {
  for (const code of ["11", "12", "13", "10"]) assert.ok(netFieldsFor(code, null).includes("loginPass"), code);
  assert.ok(netFieldsFor("12", null).includes("hikconnectPass"));
  assert.deepEqual(netFieldsFor("14", "Laser Printer", false), []);
  assert.deepEqual(netFieldsFor("14", "Laser Printer", true), ["ipAddress", "macAddress", "loginUser", "loginPass"]);
  assert.equal(netFieldsFor("13", "Switch POE").includes("simNumber"), false);
  assert.equal(netFieldsFor("13", "Router 4G").includes("simNumber"), true);
  assert.equal(isRouterType("Rounter 4G"), true); // คำสะกดผิดที่มีอยู่จริงยังนับเป็น Router
  assert.deepEqual(netFieldsFor("09", null), []);
  assert.deepEqual(netFieldsFor("02", null), []);
});

test("ทุกช่องเครือข่ายที่ฟอร์มแสดง อยู่ในหมวดที่บันทึกตารางเครือข่าย (assetFieldFlags) — ไม่งั้นกรอกแล้วไม่ถูกบันทึก", () => {
  for (let i = 1; i <= 16; i++) {
    const code = String(i).padStart(2, "0");
    const f = assetFieldFlags(code);
    const saves = f.showIp || f.showLogin || f.showHik;
    if (netFieldsFor(code, "Router", true).length > 0) assert.ok(saves, code);
  }
});

test("ISP ขึ้นเฉพาะ Router หรือเครื่องที่มีข้อมูล ISP อยู่แล้ว", () => {
  assert.equal(showIsp("13", "Router 4G", false), true);
  assert.equal(showIsp("13", "Switch POE", false), false);
  assert.equal(showIsp("11", null, true), true);
  assert.equal(showIsp("14", null, true), false);
});

test("ประเภท: ปุ่ม / ช่องค้น / พับ ตามการใช้งานจริง", () => {
  assert.equal(typeMode("14"), "chips");
  assert.equal(typeMode("04"), "combo");
  assert.equal(typeMode("09"), "fold");
  assert.equal(namePrimary("01"), true);
  assert.equal(namePrimary("14"), false);
  assert.equal(categoryGroupTitle("08"), null);
});

test("ลิงก์เปิดหน้าจัดการ: พอร์ต 443 เป็น https · หมวด 10 ไม่ใช้พอร์ต · คอมไม่มีลิงก์", () => {
  assert.equal(adminUrl("11", "192.168.20.31", null), "http://192.168.20.31");
  assert.equal(adminUrl("12", "192.168.30.10", 8080), "http://192.168.30.10:8080");
  assert.equal(adminUrl("13", "192.168.1.1", 443), "https://192.168.1.1");
  assert.equal(adminUrl("10", "192.168.5.5", 4370), "http://192.168.5.5");
  assert.equal(adminUrl("01", "192.168.1.9", null), null);
  assert.equal(adminUrl("14", "printer.local", null), null);
});

test("วันครบกำหนดเปลี่ยนแบต = +2 ปี", () => {
  assert.equal(upsNextDue("2026-10-26"), "2028-10-26");
  assert.equal(upsNextDue("2028-02-29"), "2030-02-28");
  assert.equal(upsNextDue(""), "");
});
