// src/lib/software-register/department-map.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapExcelDeptCode, EXCEL_DEPT_CODES } from "./department-map";

const DEPTS = [
  { id: 1, name: "เทคโนโลยีสารสนเทศ" },
  { id: 2, name: "การพยาบาล" },
  { id: 3, name: "บัญชี" },
  { id: 4, name: "แผนงาน" },
  { id: 5, name: "ส่งเสริมสุขภาพ" },
  { id: 6, name: "การตลาด" },
  { id: 7, name: "ตรวจสอบและประกันคุณภาพ" },
  { id: 8, name: "เอ็กซเรย์" },
  { id: 9, name: "ประมวลผลและวิเคราะห์ข้อมูล" },
  { id: 10, name: "หน่วยแพทย์" },
  { id: 11, name: "บริหาร" },
  { id: 12, name: "ทะเบียน" },
  { id: 13, name: "อาชีวอนามัย" },
  { id: 14, name: "วิทยาศาสตร์การแพทย์" },
];

test("14 โค้ดที่ map ได้ → คืน id ของแผนกที่ชื่อตรงกัน", () => {
  assert.equal(mapExcelDeptCode("IT", DEPTS), 1);
  assert.equal(mapExcelDeptCode("Nurse", DEPTS), 2);
  assert.equal(mapExcelDeptCode("FIN", DEPTS), 3);
  assert.equal(mapExcelDeptCode("PL", DEPTS), 4);
  assert.equal(mapExcelDeptCode("HP", DEPTS), 5);
  assert.equal(mapExcelDeptCode("SALE", DEPTS), 6);
  assert.equal(mapExcelDeptCode("QA", DEPTS), 7);
  assert.equal(mapExcelDeptCode("Xray", DEPTS), 8);
  assert.equal(mapExcelDeptCode("Process", DEPTS), 9);
  assert.equal(mapExcelDeptCode("MU", DEPTS), 10);
  assert.equal(mapExcelDeptCode("MD", DEPTS), 11);
  assert.equal(mapExcelDeptCode("Register", DEPTS), 12);
  assert.equal(mapExcelDeptCode("Safety", DEPTS), 13);
  assert.equal(mapExcelDeptCode("LAB", DEPTS), 14);
});

test("AS และ Hospitel ตัดออกโดยตั้งใจ → null เสมอ", () => {
  assert.equal(mapExcelDeptCode("AS", DEPTS), null);
  assert.equal(mapExcelDeptCode("Hospitel", DEPTS), null);
});

test("โค้ดที่ไม่รู้จักเลย → null (ไม่เดา)", () => {
  assert.equal(mapExcelDeptCode("Unknown", DEPTS), null);
});

test("map ได้ตามชื่อ แต่แผนกนั้นไม่มีอยู่จริงในลิสต์ที่ส่งมา → null", () => {
  assert.equal(mapExcelDeptCode("IT", []), null);
});

test("EXCEL_DEPT_CODES ครบ 18 คอลัมน์ตามต้นฉบับ (ยืนยันตรงกับ header แถวที่ 4 ของชีทจริง)", () => {
  assert.equal(EXCEL_DEPT_CODES.length, 18);
  assert.ok(EXCEL_DEPT_CODES.includes("AS"));
  assert.ok(EXCEL_DEPT_CODES.includes("Hospitel"));
});
