import { test } from "node:test";
import assert from "node:assert/strict";
import { nextSoftwareRegisterNo, parseSoftwareRegisterRunning } from "./software-register-no";

test("รูปแบบเลขทะเบียน: type-category-พ.ศ.-ลำดับ 4 หลัก", () => {
  assert.equal(nextSoftwareRegisterNo("external", "APP", 2022, 0), "EXT-APP-2565-0001");
  assert.equal(nextSoftwareRegisterNo("internal", "APP", 2026, 4), "INT-APP-2569-0005");
});

test("category ต่างกัน ปีเดียวกัน ต่างก็เริ่มที่ 0001 (ไม่ปนกัน)", () => {
  assert.equal(nextSoftwareRegisterNo("external", "APP", 2022, 0), "EXT-APP-2565-0001");
  assert.equal(nextSoftwareRegisterNo("external", "UTL", 2022, 0), "EXT-UTL-2565-0001");
});

test("parse: ดึงลำดับกลับจากเลขทะเบียนที่ type/category/ปีตรงกัน", () => {
  assert.equal(parseSoftwareRegisterRunning("EXT-APP-2565-0007", "external", "APP", 2565), 7);
});

test("parse: type ไม่ตรง → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("INT-APP-2565-0007", "external", "APP", 2565), 0);
});

test("parse: category ไม่ตรง → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("EXT-UTL-2565-0007", "external", "APP", 2565), 0);
});

test("parse: ปีไม่ตรง → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("EXT-APP-2566-0007", "external", "APP", 2565), 0);
});

test("parse: รูปแบบไม่ตรงเลย → 0", () => {
  assert.equal(parseSoftwareRegisterRunning("garbage", "external", "APP", 2565), 0);
});
