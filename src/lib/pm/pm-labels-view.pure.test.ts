import { test } from "node:test";
import assert from "node:assert/strict";
import {
  groupCheckState, groupKeyOf, groupLabelRows, groupTargets, labelSecondLine, matchLabelFilter, matchLabelSearch, rollOf, selectionMix, type LabelRow,
} from "./pm-labels-view.pure";

let seq = 0;
const row = (over: Partial<LabelRow> = {}): LabelRow => {
  seq++;
  return { id: seq, assetId: String(13101000 + seq), name: `PC-${seq}`, location: "อาคาร 115 ชั้น 4", category: "เครื่องคอมพิวเตอร์", department: "รังสีวิทยา", token: null, ...over };
};
const ROWS: LabelRow[] = [
  row(), row(), row({ token: "AAAA1111" }),
  row({ department: "ทะเบียน" }),
  row({ department: "", name: "", location: "", category: "ระบบควบคุมการเข้าออก" }),
];

test("groupKeyOf: ค่าว่างได้ชื่อกลุ่มที่อ่านได้ ไม่ใช่กลุ่มไม่มีชื่อ", () => {
  assert.equal(groupKeyOf(ROWS[4], "dept"), "ไม่ระบุแผนก");
  assert.equal(groupKeyOf(ROWS[4], "loc"), "ไม่ระบุที่ตั้ง");
  assert.equal(groupKeyOf(ROWS[4], "cat"), "ระบบควบคุมการเข้าออก");
});

test("matchLabelFilter / matchLabelSearch", () => {
  assert.deepEqual(ROWS.map((r) => matchLabelFilter(r, "todo")), [true, true, false, true, true]);
  assert.deepEqual(ROWS.map((r) => matchLabelFilter(r, "done")), [false, false, true, false, false]);
  assert.equal(ROWS.every((r) => matchLabelFilter(r, "all")), true);
  assert.equal(matchLabelSearch(ROWS[0], "  115 ชั้น "), true);
  assert.equal(matchLabelSearch(ROWS[0], "รังสี"), true);
  assert.equal(matchLabelSearch(ROWS[3], "รังสี"), false);
  assert.equal(matchLabelSearch(ROWS[4], ""), true);
});

test("groupLabelRows: ยอดของกลุ่มนับทั้งกลุ่ม ไม่ขึ้นกับตัวกรอง และกลุ่มใหญ่ขึ้นก่อน", () => {
  const shown = ROWS.filter((r) => matchLabelFilter(r, "todo"));
  const g = groupLabelRows(ROWS, shown, "dept");
  assert.deepEqual(g.map((x) => [x.key, x.rows.length, x.total, x.done]), [["รังสีวิทยา", 2, 3, 1], ["ทะเบียน", 1, 1, 0], ["ไม่ระบุแผนก", 1, 1, 0]]);
  assert.deepEqual(groupLabelRows(ROWS, [], "dept"), []);
});

test("groupTargets: ติ๊กหัวกลุ่มเลือกเฉพาะเครื่องที่ยังไม่เคยพิมพ์ เว้นแต่ทั้งกลุ่มพิมพ์แล้ว", () => {
  const rad = ROWS.slice(0, 3);
  const t = groupTargets(rad);
  assert.equal(t.onlyTodo, true);
  assert.deepEqual(t.targets.map((r) => r.id), [rad[0].id, rad[1].id]);
  const done = groupTargets([ROWS[2]]);
  assert.equal(done.onlyTodo, false);
  assert.equal(done.targets.length, 1);
});

test("groupCheckState: ว่าง · บางส่วน · ครบ", () => {
  const targets = ROWS.slice(0, 2);
  assert.deepEqual(groupCheckState(targets, new Set()), { state: "false", picked: 0 });
  assert.deepEqual(groupCheckState(targets, new Set([targets[0].id])), { state: "mixed", picked: 1 });
  assert.deepEqual(groupCheckState(targets, new Set([targets[0].id, targets[1].id, 999])), { state: "true", picked: 2 });
});

test("labelSecondLine: ชื่อเครื่อง → ที่ตั้ง → หมวด ไม่พิมพ์รหัสซ้ำ", () => {
  assert.equal(labelSecondLine({ name: "PC-31-01", location: "อาคาร 115 ชั้น 4", category: "เครื่องคอมพิวเตอร์" }), "PC-31-01");
  assert.equal(labelSecondLine({ name: " ", location: "อาคาร 115 FL3", category: "ระบบควบคุมการเข้าออก" }), "อาคาร 115 FL3");
  assert.equal(labelSecondLine({ name: "", location: "", category: "เครื่องพิมพ์" }), "เครื่องพิมพ์");
});

test("rollOf: 2 ดวงต่อแถว จำนวนคี่เหลือว่าง 1 ช่อง", () => {
  assert.deepEqual(rollOf(0), { rows: 0, blank: 0 });
  assert.deepEqual(rollOf(1), { rows: 1, blank: 1 });
  assert.deepEqual(rollOf(15), { rows: 8, blank: 1 });
  assert.deepEqual(rollOf(16), { rows: 8, blank: 0 });
});

test("selectionMix: นับตามกลุ่มที่กำลังดู มากไปน้อย", () => {
  assert.deepEqual(selectionMix(ROWS, "dept"), [{ key: "รังสีวิทยา", n: 3 }, { key: "ทะเบียน", n: 1 }, { key: "ไม่ระบุแผนก", n: 1 }]);
  assert.deepEqual(selectionMix([], "cat"), []);
});
