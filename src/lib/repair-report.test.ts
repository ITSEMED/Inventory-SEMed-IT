import { test } from "node:test";
import assert from "node:assert/strict";
import { focusLabel, matchesFocus, sameFocus, summarizeReport, type ReportFocus, type ReportRow } from "./repair-report";

let seq = 0;
function row(over: Partial<ReportRow> = {}): ReportRow {
  seq++;
  return {
    no: `RP-${seq}`, href: "#", kind: "internal", typeLabel: "ซ่อมภายใน", detail: "-", assetId: `A${seq}`, assetLabel: "-", category: "เครื่องคอมพิวเตอร์",
    vendor: null, startLabel: null, endLabel: null, sortMs: seq, cost: null, statusLabel: "รับคืนแล้ว", state: "done", returned: true, outcome: null, ...over,
  };
}

const ROWS = [
  row({ cost: 1810, outcome: "repaired" }),
  row({ kind: "claim", cost: 0, outcome: "replaced", category: "อุปกรณ์เสริม" }),
  row({ kind: "claim", cost: 0, outcome: "replaced", category: "อุปกรณ์เสริม" }),
  row({ cost: 3520, outcome: "repaired", category: "เครื่องสำรองไฟ" }),
  row({ cost: 2880, category: "เครื่องสำรองไฟ" }),
  row({ state: "active", returned: false, statusLabel: "รออะไหล่", category: "เครื่องสำรองไฟ" }),
  row({ kind: "repair", state: "cancelled", returned: false, statusLabel: "ยกเลิก" }),
  row({ kind: "visit", state: "done", returned: false, statusLabel: "เสร็จสิ้น", cost: 900, category: "เครื่องพิมพ์" }),
];

test("ตัวเลขหลัก: เคลม/ซ่อมรวมกันเท่างานทั้งหมด · รับคืนนับเฉพาะใบซ่อม ไม่นับใบช่างเข้าหน้างาน", () => {
  const s = summarizeReport(ROWS);
  assert.equal(s.n, 8);
  assert.equal(s.claims + s.repairs, s.n);
  assert.equal(s.claims, 2);
  assert.equal(s.returned, 5);
  assert.deepEqual(s.states, { done: 6, active: 1, cancelled: 1 });
});

test("ค่าซ่อม: ใบที่ค่าใช้จ่ายเป็น 0 หรือไม่ระบุ ไม่นับเป็นใบที่มีค่าใช้จ่าย", () => {
  const s = summarizeReport(ROWS);
  assert.equal(s.cost, 9110);
  assert.equal(s.costedCount, 4);
});

test("ผลการซ่อมนับเฉพาะใบที่รับคืนแล้ว และผลรวมเท่าจำนวนใบที่รับคืน", () => {
  const s = summarizeReport(ROWS);
  assert.equal(s.outcomes.reduce((a, o) => a + o.count, 0), s.returned);
  assert.deepEqual(s.outcomes.map((o) => [o.key, o.count]), [["repaired", 2], ["replaced", 2], ["unrepairable", 0], ["returned_unfixed", 0], ["none", 1]]);
});

test("ประเภทอุปกรณ์: เรียงตามจำนวนงาน · หมวดที่จ่ายมากที่สุดดูจากค่าใช้จ่าย ไม่ใช่จำนวน", () => {
  const s = summarizeReport(ROWS);
  assert.deepEqual(s.categories.map((c) => [c.name, c.n]), [["เครื่องสำรองไฟ", 3], ["เครื่องคอมพิวเตอร์", 2], ["อุปกรณ์เสริม", 2], ["เครื่องพิมพ์", 1]]);
  assert.deepEqual(s.topCost, { name: "เครื่องสำรองไฟ", cost: 6400 });
  assert.equal(s.categories[0].byKind.internal, 3);
  assert.deepEqual(s.kinds, ["internal", "repair", "claim", "visit"]);
});

test("ไม่มีงาน: ไม่มีหมวดที่จ่ายมากที่สุด และไม่มีคอลัมน์ชนิดงาน", () => {
  const s = summarizeReport([]);
  assert.equal(s.topCost, null);
  assert.deepEqual(s.kinds, []);
  assert.equal(s.n, 0);
});

test("ทุกงานไม่มีค่าใช้จ่าย: ไม่ยกหมวดไหนเป็นหมวดที่จ่ายมากที่สุด", () => {
  assert.equal(summarizeReport([row(), row({ cost: 0 })]).topCost, null);
});

test("ตัวกรองจากการกดชิ้นส่วนสรุป: จำนวนที่กรองได้ตรงกับตัวเลขบนชิ้นส่วนที่กด", () => {
  const s = summarizeReport(ROWS);
  const count = (f: ReportFocus) => ROWS.filter((r) => matchesFocus(r, f)).length;
  assert.equal(count({ by: "returned" }), s.returned);
  assert.equal(count({ by: "costed" }), s.costedCount);
  assert.equal(count({ by: "unrepairable" }), s.unrepairable);
  for (const st of ["done", "active", "cancelled"] as const) assert.equal(count({ by: "state", state: st }), s.states[st]);
  for (const o of s.outcomes) assert.equal(count({ by: "outcome", outcome: o.key }), o.count);
  for (const c of s.categories) assert.equal(count({ by: "category", name: c.name }), c.n);
  assert.equal(ROWS.filter((r) => matchesFocus(r, null)).length, ROWS.length);
});

test("ไม่ได้ระบุผล: ไม่รวมใบที่ยังไม่รับคืน (ซึ่งยังไม่มีผลอยู่แล้ว)", () => {
  const got = ROWS.filter((r) => matchesFocus(r, { by: "outcome", outcome: "none" }));
  assert.equal(got.length, 1);
  assert.ok(got.every((r) => r.returned));
});

test("ป้ายตัวกรองและการเทียบว่าเป็นตัวกรองเดียวกัน", () => {
  assert.equal(focusLabel({ by: "outcome", outcome: "replaced" }), "รับคืนแล้ว · ได้ของทดแทน");
  assert.equal(focusLabel({ by: "category", name: "เครื่องพิมพ์" }), "เครื่องพิมพ์");
  assert.ok(sameFocus({ by: "state", state: "done" }, { by: "state", state: "done" }));
  assert.ok(!sameFocus({ by: "state", state: "done" }, { by: "returned" }));
  assert.ok(sameFocus(null, null));
});
