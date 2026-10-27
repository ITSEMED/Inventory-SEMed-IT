import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ageLabel, deviceGroup, escapeWifiField, isPassiveItem, isPasswordOld, matchesQuery, monthsBetween, siteShortName, wifiQrPayload,
} from "./wifi.pure";

test("QR WiFi: escape อักขระพิเศษทั้ง 5 ตัว", () => {
  assert.equal(escapeWifiField(`a\\b;c,d:e"f`), `a\\\\b\\;c\\,d\\:e\\"f`);
  assert.equal(escapeWifiField("ธรรมดา123"), "ธรรมดา123");
});

test("QR WiFi: WPA2/WPA3 ใช้ T:WPA · วงเปิดไม่มี P · ซ่อนชื่อวงใส่ H:true", () => {
  assert.equal(wifiQrPayload({ ssid: "SEMED-Staff", security: "WPA2", password: "p;1" }), "WIFI:T:WPA;S:SEMED-Staff;P:p\\;1;;");
  assert.equal(wifiQrPayload({ ssid: "X", security: "WPA3", password: "abc" }), "WIFI:T:WPA;S:X;P:abc;;");
  assert.equal(wifiQrPayload({ ssid: "Guest", security: "OPEN", password: "ignored" }), "WIFI:T:nopass;S:Guest;;");
  assert.equal(wifiQrPayload({ ssid: "IoT", security: "WPA2", password: "k", hidden: true }), "WIFI:T:WPA;S:IoT;P:k;H:true;;");
});

test("อายุรหัส: นับเดือนเต็ม ยังไม่ถึงวันที่เดิมไม่นับ", () => {
  assert.equal(monthsBetween("2025-10-27", "2026-10-27"), 12);
  assert.equal(monthsBetween("2025-10-28", "2026-10-27"), 11);
  assert.equal(monthsBetween("2026-10-01", "2026-10-27"), 0);
  assert.equal(monthsBetween("2027-01-01", "2026-10-27"), 0);
});

test("อายุรหัส: เกิน 12 เดือนควรเปลี่ยน ยกเว้นวงเปิดหรือไม่รู้วันที่", () => {
  assert.equal(isPasswordOld("WPA2", 12), true);
  assert.equal(isPasswordOld("WPA2", 11), false);
  assert.equal(isPasswordOld("OPEN", 40), false);
  assert.equal(isPasswordOld("WPA2", null), false);
  assert.equal(ageLabel(0), "ไม่ถึงเดือน");
  assert.equal(ageLabel(23), "1 ปี 11 เดือน");
  assert.equal(ageLabel(24), "2 ปี");
});

test("อุปกรณ์: กลุ่มตามหมวด/ชนิด และตัดของที่ไม่มีหน้าล็อกอิน", () => {
  assert.equal(deviceGroup("10", "Access Control"), "ac");
  assert.equal(deviceGroup("13", "Switch POE"), "sw");
  assert.equal(deviceGroup("13", "Router 4G"), "fw");
  assert.equal(deviceGroup("13", "Firewall"), "fw");
  assert.equal(isPassiveItem("Patch Panel"), true);
  assert.equal(isPassiveItem(" fiber optic panel "), true);
  assert.equal(isPassiveItem("Switch POE"), false);
});

test("ชื่อสาขาแบบสั้น", () => {
  assert.equal(siteShortName("โรงพยาบาลซีเมดลีฟวิ่งแคร์"), "โรงพยาบาล");
  assert.equal(siteShortName("คลินิกสาขากิ่งแก้ว"), "กิ่งแก้ว");
  assert.equal(siteShortName("คลินิกโรจนะ"), "โรจนะ");
  assert.equal(siteShortName("คลินิก"), "คลินิก");
});

test("ค้นหา: ทุกคำต้องเจอ ไม่สนตัวพิมพ์", () => {
  assert.equal(matchesQuery(["Reyee", "RAP2260(G)", "อาคาร 115"], "reyee 115"), true);
  assert.equal(matchesQuery(["Reyee", null], "ruijie"), false);
  assert.equal(matchesQuery(["x"], "  "), true);
});
