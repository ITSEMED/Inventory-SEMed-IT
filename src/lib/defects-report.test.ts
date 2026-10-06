import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defectFocusLabel, defectMonths, groupDefects, matchesDefectFocus, matchesDefectQuery, orderDefects, paginateDefects, sameDefectFocus, summarizeDefects,
  NO_DEPARTMENT, type DefectRow,
} from "./defects-report";

let seq = 0;
function row(over: Partial<DefectRow> = {}): DefectRow {
  seq++;
  return {
    id: seq, assetId: `A${seq}`, assetLabel: "Acer", category: "จอมอนิเตอร์", kind: "retire",
    dayKey: "2026-09-01", dayLabel: "1 ก.ย. 2569", dateLabel: "1 ก.ย. 69", monthIndex: 2026 * 12 + 8,
    department: "เทคโนโลยีสารสนเทศ", employee: null, location: "อาคาร 111", notes: "จอเก่า", recordedBy: "it@example.com", recordedLabel: "1 ก.ย. 2569", ...over,
  };
}

const MOUSE = row({ assetLabel: "RAPOO", category: "คีย์บอร์ด / เมาส์", kind: "lost", dayKey: "2025-04-24", dayLabel: "24 เม.ย. 2568", monthIndex: 2025 * 12 + 3, department: null, notes: "ทำหายระหว่างไปพรีเซ็นต์" });
const ROWS = [row(), row(), row({ dayKey: "2026-09-03", dayLabel: "3 ก.ย. 2569" }), MOUSE];

test("สรุป: ชำรุด + สูญหาย เท่ากับทั้งหมด และประเภทที่มากสุดขึ้นก่อน", () => {
  const s = summarizeDefects(ROWS);
  assert.equal(s.n, 4);
  assert.deepEqual(s.kinds, { retire: 3, lost: 1 });
  assert.deepEqual(s.categories, [{ name: "จอมอนิเตอร์", n: 3 }, { name: "คีย์บอร์ด / เมาส์", n: 1 }]);
  assert.deepEqual(summarizeDefects([]), { n: 0, kinds: { retire: 0, lost: 0 }, categories: [] });
});

test("รายเดือน: ช่วงไม่เกิน 12 เดือนได้ทุกเดือนรวมเดือนที่เป็น 0 · ช่วงยาวกว่านั้นได้เฉพาะเดือนที่มีรายการ", () => {
  const year = defectMonths(ROWS, 2026 * 12, 2026 * 12 + 9);
  assert.equal(year.length, 10);
  assert.deepEqual(year[8], { index: 2026 * 12 + 8, retire: 3, lost: 0 });
  assert.equal(year.filter((m) => m.retire + m.lost > 0).length, 1);
  const long = defectMonths(ROWS, 2025 * 12, 2026 * 12 + 9);
  assert.deepEqual(long, [{ index: 2025 * 12 + 3, retire: 0, lost: 1 }, { index: 2026 * 12 + 8, retire: 3, lost: 0 }]);
});

test("ตัวกรองจากชิ้นส่วนสรุป และป้ายของตัวกรอง", () => {
  assert.equal(ROWS.filter((r) => matchesDefectFocus(r, null)).length, 4);
  assert.equal(ROWS.filter((r) => matchesDefectFocus(r, { by: "kind", kind: "lost" })).length, 1);
  assert.equal(ROWS.filter((r) => matchesDefectFocus(r, { by: "category", name: "จอมอนิเตอร์" })).length, 3);
  assert.equal(ROWS.filter((r) => matchesDefectFocus(r, { by: "month", index: 2025 * 12 + 3 })).length, 1);
  assert.equal(defectFocusLabel({ by: "kind", kind: "retire" }), "ชำรุด");
  assert.equal(defectFocusLabel({ by: "month", index: 2025 * 12 + 3 }), "เม.ย. 2568");
  assert.ok(sameDefectFocus({ by: "kind", kind: "lost" }, { by: "kind", kind: "lost" }));
  assert.ok(!sameDefectFocus({ by: "kind", kind: "lost" }, null));
});

test("ค้นหา: ไม่สนตัวพิมพ์ ค้นได้ทั้งรหัส ยี่ห้อ และสาเหตุ · คำค้นว่างได้ทุกแถว", () => {
  assert.equal(ROWS.filter((r) => matchesDefectQuery(r, "rapoo")).length, 1);
  assert.equal(ROWS.filter((r) => matchesDefectQuery(r, "พรีเซ็นต์")).length, 1);
  assert.equal(ROWS.filter((r) => matchesDefectQuery(r, ROWS[0].assetId.toLowerCase())).length, 1);
  assert.equal(ROWS.filter((r) => matchesDefectQuery(r, "  ")).length, 4);
});

test("เรียงและจัดกลุ่ม: ตามวันใหม่ขึ้นก่อน · ตามแผนกกลุ่มใหญ่ขึ้นก่อน และแถวที่ไม่มีแผนกมีกลุ่มของตัวเอง", () => {
  const byDate = orderDefects(ROWS, "date");
  assert.deepEqual(byDate.map((r) => r.dayKey), ["2026-09-03", "2026-09-01", "2026-09-01", "2025-04-24"]);
  assert.deepEqual(groupDefects(byDate, byDate, "date").map((g) => [g.label, g.total]), [["3 ก.ย. 2569", 1], ["1 ก.ย. 2569", 2], ["24 เม.ย. 2568", 1]]);
  const byDept = orderDefects(ROWS, "department");
  assert.deepEqual(groupDefects(byDept, byDept, "department").map((g) => [g.label, g.rows.length]), [["เทคโนโลยีสารสนเทศ", 3], [NO_DEPARTMENT, 1]]);
});

test("แบ่งหน้า: กลุ่มที่ถูกตัดข้ามหน้ายังบอกยอดรวมจริง และเลขหน้าเกินช่วงถูกดึงกลับ", () => {
  const all = orderDefects(ROWS, "category");
  const p1 = paginateDefects(all, 1, 2);
  assert.deepEqual([p1.page, p1.pages, p1.from, p1.to], [1, 2, 1, 2]);
  assert.deepEqual(groupDefects(p1.rows, all, "category").map((g) => [g.label, g.total, g.rows.length]), [["จอมอนิเตอร์", 3, 2]]);
  const p2 = paginateDefects(all, 99, 2);
  assert.deepEqual([p2.page, p2.from, p2.to], [2, 3, 4]);
  assert.deepEqual(groupDefects(p2.rows, all, "category").map((g) => g.label), ["จอมอนิเตอร์", "คีย์บอร์ด / เมาส์"]);
  const none = paginateDefects([], 3, 25);
  assert.deepEqual([none.page, none.pages, none.from, none.to], [1, 1, 0, 0]);
});
