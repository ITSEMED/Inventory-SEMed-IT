import { test } from "node:test";
import assert from "node:assert/strict";
import { initials } from "./user-display";

test("initials: ชื่อ + นามสกุล ธรรมดา", () => {
  assert.equal(initials("รัชชานนท์ สายทอง"), "รส");
  assert.equal(initials("John Smith"), "JS");
});

test("initials: ข้ามคำนำหน้า (นาย/นาง/นางสาว/น.ส./ดร./Mr.) — เดิมได้ 'นร' จาก 'นาย รัชชานนท์'", () => {
  assert.equal(initials("นาย รัชชานนท์ ใจดี"), "รจ");
  assert.equal(initials("นางสาว กรษณ แสงมณี"), "กส");
  assert.equal(initials("น.ส. กรษณ แสงมณี"), "กส");
  assert.equal(initials("ดร. สมชาย ใจดี"), "สจ");
  assert.equal(initials("Mr. John Smith"), "JS");
});

test("initials: สระหน้า (เ แ โ ใ ไ) ข้ามไปเอาพยัญชนะ — 'เสือสิงห์' ต้องได้ 'ส' ไม่ใช่ 'เ'", () => {
  assert.equal(initials("นาย รัชชานนท์ เสือสิงห์"), "รส");
  assert.equal(initials("ไพลิน แก้วดี"), "พก");
  assert.equal(initials("โชคดี ใจเย็น"), "ชจ");
});

test("initials: ชื่อคำเดียว / มีแต่คำนำหน้า / ว่าง → ใช้อีเมล", () => {
  assert.equal(initials("นัท"), "น");
  assert.equal(initials("นาย"), "น");
  assert.equal(initials("", "admin@semed.co.th"), "AD");
  assert.equal(initials(null, null), "?");
});
