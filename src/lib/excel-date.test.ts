import { test } from "node:test";
import assert from "node:assert/strict";
import { excelCellToDateStr } from "./excel-date";

/** จำลอง Date ที่ SheetJS คืนมาจริง — เที่ยงคืนท้องถิ่นแบบขาดไปไม่กี่วินาที */
function sheetjsLike(y: number, m: number, d: number, offSeconds: number): Date {
  const local = new Date(y, m - 1, d, 0, 0, 0);
  return new Date(local.getTime() - offSeconds * 1000);
}

test("เคสจริง: 2027-12-18 ที่ SheetJS คืนมาขาด 4 วินาที ต้องได้ 2027-12-18 ไม่ใช่ 12-17", () => {
  assert.equal(excelCellToDateStr(sheetjsLike(2027, 12, 18, 4)), "2027-12-18");
});

test("ขาดไปเกือบเต็มวัน (ไม่เกินครึ่งวัน) ยังปัดขึ้นถูก", () => {
  assert.equal(excelCellToDateStr(sheetjsLike(2027, 12, 18, 11 * 3600)), "2027-12-18");
});

test("เที่ยงคืนท้องถิ่นเป๊ะ ๆ ไม่ถูกปัดเพี้ยน", () => {
  assert.equal(excelCellToDateStr(new Date(2025, 0, 1, 0, 0, 0)), "2025-01-01");
  assert.equal(excelCellToDateStr(new Date(2025, 11, 31, 0, 0, 0)), "2025-12-31");
});

test("เกินเที่ยงคืนมานิดหน่อยก็ยังได้วันเดิม", () => {
  assert.equal(excelCellToDateStr(sheetjsLike(2025, 6, 15, -30)), "2025-06-15");
});

test("ข้ามปี/ข้ามเดือนไม่หลุด", () => {
  assert.equal(excelCellToDateStr(sheetjsLike(2025, 1, 1, 4)), "2025-01-01");
  assert.equal(excelCellToDateStr(sheetjsLike(2024, 3, 1, 4)), "2024-03-01"); // ปีอธิกสุรทิน
});

test("ค่าที่ไม่ใช่วันที่ส่งคืนเป็นข้อความเดิม (trim)", () => {
  assert.equal(excelCellToDateStr("  2025-03-04  "), "2025-03-04");
  assert.equal(excelCellToDateStr(""), "");
  assert.equal(excelCellToDateStr(null), "");
  assert.equal(excelCellToDateStr(undefined), "");
});

test("Date ที่ใช้ไม่ได้ → ค่าว่าง ไม่ throw", () => {
  assert.equal(excelCellToDateStr(new Date("ไม่ใช่วันที่")), "");
});
