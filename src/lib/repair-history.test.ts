import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_HISTORY_FILTER, filterHistory, groupHistory, repeatAssetFacet, vendorFacet, type HistoryFilter, type RepairHistoryRow } from "./repair-history";

// "ตอนนี้" = 6 ต.ค. 2569 (ปี 2026 เดือน 9 นับจาก 0)
const NOW = { ym: 2026 * 12 + 9, ms: Date.parse("2026-10-06T03:00:00Z") };
let seq = 0;
function row(day: string, over: Partial<RepairHistoryRow> = {}): RepairHistoryRow {
  seq++;
  return {
    key: `t${seq}`, no: `RP-2569-${String(seq).padStart(4, "0")}`, href: "#", dateMs: Date.parse(`${day}T03:00:00Z`), day,
    ym: Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1, assetId: `A${seq}`, assetLabel: `เครื่อง ${seq}`, assignedUser: null,
    kind: "internal", detail: null, vendorName: null, cost: null, status: "returned", outcomeLabel: null, isComponent: false, createdByName: null, ...over,
  };
}
const f = (over: Partial<HistoryFilter>): HistoryFilter => ({ ...EMPTY_HISTORY_FILTER, ...over });

const ROWS = [
  row("2026-10-02", { kind: "claim", vendorName: "Advice", status: "open" }),
  row("2026-09-18", { cost: 1810, assetId: "PC1", assetLabel: "PC-13-03" }),
  row("2026-08-25", { cost: 2250, vendorName: "Advice", assetId: "PC1", assetLabel: "PC-13-03" }),
  row("2026-08-11", { kind: "repair", cost: 3500, vendorName: "พรินเตอร์ เซอร์วิส" }),
  row("2026-05-01", { kind: "visit", status: "completed", cost: 900 }),
];

test("ช่วงเวลา: เดือนนี้ / เดือนก่อน / 90 วัน / กำหนดเอง", () => {
  assert.equal(filterHistory(ROWS, f({ range: "month" }), NOW).length, 1);
  assert.equal(filterHistory(ROWS, f({ range: "prev" }), NOW).length, 1);
  assert.equal(filterHistory(ROWS, f({ range: "90" }), NOW).length, 4);
  assert.deepEqual(filterHistory(ROWS, f({ range: "custom", from: "2026-08-11", to: "2026-08-25" }), NOW).map((r) => r.day), ["2026-08-25", "2026-08-11"]);
  assert.equal(filterHistory(ROWS, f({ range: "custom", from: "", to: "" }), NOW).length, 5);
});

test("กดแท่งเดือนแล้วใช้แทนช่วงเวลาที่เลือกไว้", () => {
  const aug = 2026 * 12 + 7;
  assert.equal(filterHistory(ROWS, f({ range: "month", month: aug }), NOW).length, 2);
});

test("สถานะ: ยังไม่จบงาน = ใบที่ยังเปิด · จบแล้ว รวม completed ของใบช่างเข้าหน้างาน", () => {
  assert.equal(filterHistory(ROWS, f({ status: "active" }), NOW).length, 1);
  assert.equal(filterHistory(ROWS, f({ status: "done" }), NOW).length, 4);
});

test("ร้าน: \"\" คือไม่ระบุร้าน ไม่ใช่ไม่กรอง", () => {
  assert.equal(filterHistory(ROWS, f({ vendor: "" }), NOW).length, 2);
  assert.equal(filterHistory(ROWS, f({ vendor: "Advice" }), NOW).length, 2);
  assert.equal(filterHistory(ROWS, f({ vendor: null }), NOW).length, 5);
});

test("ค้นหา: เจอจากชื่อชนิดงานภาษาไทยและไม่สนตัวพิมพ์", () => {
  assert.equal(filterHistory(ROWS, f({ q: "ช่างเข้าหน้างาน" }), NOW).length, 1);
  assert.equal(filterHistory(ROWS, f({ q: "ADVICE" }), NOW).length, 2);
});

test("skip: จำนวนของหมวดตัวเองนับโดยไม่ใช้ตัวกรองของหมวดนั้น", () => {
  const cur = f({ kind: "claim", vendor: "Advice" });
  assert.equal(filterHistory(ROWS, cur, NOW).length, 1);
  assert.equal(filterHistory(ROWS, cur, NOW, "kind").length, 2);
});

test("จัดกลุ่มตามเดือน: กลุ่มล่าสุดขึ้นก่อน มียอดรวมและจำนวนงานค้าง", () => {
  const g = groupHistory(ROWS, "month", "recent");
  assert.deepEqual(g.map((x) => x.rows.length), [1, 1, 2, 1]);
  assert.equal(g[0].openCount, 1);
  assert.equal(g[2].cost, 5750);
});

test("จัดกลุ่มตามอุปกรณ์ เรียงตามจำนวนงาน / ตามค่าใช้จ่าย", () => {
  assert.equal(groupHistory(ROWS, "asset", "count")[0].key, "PC1");
  assert.equal(groupHistory(ROWS, "asset", "cost")[0].cost, 4060);
  assert.equal(groupHistory(ROWS, "vendor", "cost")[0].key, "พรินเตอร์ เซอร์วิส");
});

test("ตัวเลือกร้าน: ไม่ระบุร้านอยู่ท้ายแม้มีงานมากสุด", () => {
  const v = vendorFacet([...ROWS, row("2026-04-01")]);
  assert.equal(v[0].key, "Advice");
  assert.deepEqual(v.at(-1), { key: "", count: 3 });
});

test("เครื่องที่ซ่อมซ้ำ: เฉพาะ 2 ครั้งขึ้นไป แต่เครื่องที่เลือกอยู่ต้องไม่หาย", () => {
  assert.deepEqual(repeatAssetFacet(ROWS, null).map((x) => [x.assetId, x.count]), [["PC1", 2]]);
  const only = ROWS.filter((r) => r.assetId === ROWS[3].assetId);
  assert.equal(repeatAssetFacet(only, ROWS[3].assetId).length, 1);
  assert.equal(repeatAssetFacet(only, null).length, 0);
});
