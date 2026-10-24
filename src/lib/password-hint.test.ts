import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikePasswordIssue } from "./password-hint";

test("looksLikePasswordIssue: เรื่องรหัสผ่าน/บัญชีล็อกขึ้นข้อความส่งต่อ", () => {
  for (const t of [
    "ลืมรหัสผ่าน email microsoft 365",
    "ขอรีเซ็ตรหัส HIS",
    "reset password M365",
    "บัญชีโดนล็อค",
    "เข้าระบบไม่ได้",
    "เข้า ไม่ได้ ตั้งแต่เช้า",
    "อยากเปลี่ยนรหัสใหม่",
  ]) assert.equal(looksLikePasswordIssue(t), true, t);
});

test("looksLikePasswordIssue: คำขอสิทธิ์ปกติไม่ขึ้น", () => {
  for (const t of [
    "",
    "พนักงานใหม่ แผนกบัญชี ขอ user ใช้ล็อกอินเข้า CRM",
    "ขอเพิ่มสิทธิ์อนุมัติใบสั่งซื้อ",
    "ย้ายแผนกไปการตลาด",
  ]) assert.equal(looksLikePasswordIssue(t), false, t);
});
