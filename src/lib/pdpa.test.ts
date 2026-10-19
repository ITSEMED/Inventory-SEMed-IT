import test from "node:test";
import assert from "node:assert/strict";
import {
  breachMinutesLeft, breachSteps, daysLeft, fmtHoursMinutes, isSensitiveCategory, nextPdpaSeq, pdpaDocNo, requestDueDate,
} from "./pdpa";

test("requestDueDate: 30 วันนับจากวันที่ได้รับ ข้ามเดือน/ปีถูก", () => {
  assert.equal(requestDueDate("2026-09-22"), "2026-10-22");
  assert.equal(requestDueDate("2026-12-15"), "2027-01-14");
});

test("daysLeft: วันเดียวกัน = 0 · เลยกำหนด = ติดลบ", () => {
  assert.equal(daysLeft("2026-10-22", "2026-10-19"), 3);
  assert.equal(daysLeft("2026-10-19", "2026-10-19"), 0);
  assert.equal(daysLeft("2026-10-18", "2026-10-19"), -1);
});

test("breachMinutesLeft + fmtHoursMinutes: นับ 72 ชม. จากเวลาที่พบ", () => {
  const found = Date.parse("2026-10-17T07:20:00Z");
  assert.equal(fmtHoursMinutes(breachMinutesLeft(found, found)), "72:00");
  assert.equal(fmtHoursMinutes(breachMinutesLeft(found, found + (30 * 60 + 45) * 60_000)), "41:15");
  assert.equal(fmtHoursMinutes(breachMinutesLeft(found, found + 73 * 3_600_000)), "-1:00");
});

test("breachSteps: ความเสี่ยงสูงต้องแจ้งเจ้าของข้อมูล · ไม่ต้องแจ้งสำนักงานถ้ามีเหตุผลบันทึกไว้", () => {
  const base = { containedAt: null, riskLevel: null, officeNotifiedAt: null, officeNotRequiredReason: null, subjectsNotifiedAt: null };
  assert.equal(breachSteps(base).officePending, true);
  assert.equal(breachSteps({ ...base, riskLevel: "high" }).subjectsDone, false);
  assert.equal(breachSteps({ ...base, riskLevel: "low" }).subjectsDone, true);
  assert.equal(breachSteps({ ...base, riskLevel: "low", officeNotRequiredReason: "ไม่มีความเสี่ยงต่อสิทธิ" }).officePending, false);
});

test("เลขที่เอกสาร: ต่อจากเลขสูงสุดของปีนั้น ปีอื่นไม่นับ", () => {
  assert.equal(pdpaDocNo("DSR", 2569, 7), "DSR-2569-0007");
  assert.equal(nextPdpaSeq(["DSR-2569-0003", "DSR-2569-0011", "DSR-2568-0099", "BR-2569-0050"], "DSR", 2569), 12);
  assert.equal(nextPdpaSeq([], "BR", 2569), 1);
});

test("isSensitiveCategory: ข้อมูลสุขภาพเป็นข้อมูลอ่อนไหว ม.26 · เลขบัตรไม่ใช่", () => {
  assert.equal(isSensitiveCategory("health"), true);
  assert.equal(isSensitiveCategory("national_id"), false);
});
