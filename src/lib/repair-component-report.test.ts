import { test } from "node:test";
import assert from "node:assert/strict";
import { batteryLife, batteryTone, groupPartsByDevice, matchesPartFocus, samePartFocus, summarizeParts, type PartFocus, type PartRow } from "./repair-component-report";

let seq = 0;
function part(assetId: string, groupKey: string, day: string, over: Partial<PartRow> = {}): PartRow {
  seq++;
  return {
    id: seq, assetId, device: `เครื่อง ${assetId}`, groupKey, groupLabel: groupKey.toUpperCase(), tag: groupKey, name: `ชิ้น ${seq}`, serialNo: null, vendor: null, performer: null,
    startDay: day, startLabel: day, endDay: null, endLabel: null, price: null, status: "active", statusLabel: "ใช้งานอยู่", tickets: [], replacedBy: null,
    sortMs: Date.parse(`${day}T00:00:00Z`), ...over,
  };
}
const ROWS = [
  part("A1", "ram", "2026-08-27", { price: 3040 }),
  part("A2", "gpu", "2026-08-26"),
  part("A2", "ram", "2026-08-26"),
  part("A2", "ram", "2026-08-26"),
  part("A2", "cpu", "2026-08-26"),
  part("A3", "storage", "2026-08-25", { price: 2250 }),
  part("A4", "storage", "2026-06-09", { price: 6290 }),
  part("A4", "cpu", "2026-06-09", { price: 10590 }),
  part("A3", "storage", "2025-02-25", { price: 710, status: "replaced", endDay: "2026-08-25" }),
];

test("สรุป: จำนวน มูลค่ารวม และจำนวนรายการที่ระบุราคา (ราคา 0/ไม่ระบุไม่นับ)", () => {
  const s = summarizeParts(ROWS);
  assert.equal(s.n, 9);
  assert.equal(s.total, 22880);
  assert.equal(s.pricedCount, 5);
});

test("กลุ่ม: เรียงตามจำนวน เสมอกันคงลำดับที่พบ · ผลรวมของกลุ่มเท่าทั้งหมด", () => {
  const s = summarizeParts(ROWS);
  assert.deepEqual(s.groups.map((g) => [g.key, g.n]), [["ram", 3], ["storage", 3], ["cpu", 2], ["gpu", 1]]);
  assert.equal(s.groups.reduce((a, g) => a + g.n, 0), s.n);
  assert.equal(s.groups.reduce((a, g) => a + g.cost, 0), s.total);
});

test("เครื่องที่เปลี่ยนมากที่สุด: จำนวนมากสุดก่อน เสมอกันดูมูลค่า", () => {
  const s = summarizeParts(ROWS);
  assert.deepEqual(s.devices.map((d) => [d.assetId, d.n, d.cost]), [["A2", 4, 0], ["A4", 2, 16880], ["A3", 2, 2960], ["A1", 1, 3040]]);
});

test("ตัวกรองจากการกด: จำนวนที่ได้ตรงกับตัวเลขบนชิ้นส่วนที่กด", () => {
  const s = summarizeParts(ROWS);
  const count = (f: PartFocus | null) => ROWS.filter((r) => matchesPartFocus(r, f)).length;
  for (const g of s.groups) assert.equal(count({ by: "group", key: g.key }), g.n);
  for (const d of s.devices) assert.equal(count({ by: "asset", assetId: d.assetId }), d.n);
  assert.equal(count({ by: "priced" }), s.pricedCount);
  assert.equal(count(null), s.n);
  assert.ok(samePartFocus({ by: "group", key: "ram" }, { by: "group", key: "ram" }));
  assert.ok(!samePartFocus({ by: "group", key: "ram" }, { by: "priced" }));
});

test("แยกตามเครื่อง: เครื่องที่มีรายการล่าสุดขึ้นก่อน และในเครื่องเรียงใหม่ไปเก่า", () => {
  const g = groupPartsByDevice(ROWS);
  assert.deepEqual(g.map((x) => x.assetId), ["A1", "A2", "A3", "A4"]);
  assert.deepEqual(g[2].rows.map((r) => r.startDay), ["2026-08-25", "2025-02-25"]);
  assert.equal(g[2].cost, 2960);
});

test("ไม่มีรายการ: ทุกอย่างเป็นศูนย์และไม่พัง", () => {
  const s = summarizeParts([]);
  assert.deepEqual([s.n, s.total, s.pricedCount, s.groups.length, s.devices.length], [0, 0, 0, 0, 0]);
  assert.deepEqual(groupPartsByDevice([]), []);
});

test("อายุแบตเตอรี่: สัดส่วนที่เหลือของรอบ และไม่ติดลบเมื่อเลยกำหนด", () => {
  const fresh = batteryLife("2026-07-06", "2028-07-06", "2026-10-06");
  assert.equal(fresh?.leftDays, 639);
  assert.ok(fresh && fresh.fraction > 0.87 && fresh.fraction < 0.88);
  assert.deepEqual(batteryLife("2024-07-06", "2026-07-06", "2026-10-06"), { leftDays: 0, fraction: 0 });
  assert.equal(batteryLife("2026-07-06", "2028-07-06", "2026-01-01")?.fraction, 1);
});

test("อายุแบตเตอรี่: ไม่มีวันครบกำหนด หรือวันครบกำหนดไม่ได้อยู่หลังวันเปลี่ยน = ไม่วาดแท่ง", () => {
  assert.equal(batteryLife("2026-07-06", null, "2026-10-06"), null);
  assert.equal(batteryLife("2026-07-06", "2026-07-06", "2026-10-06"), null);
  assert.equal(batteryLife("2026-07-06", "2026-01-01", "2026-10-06"), null);
});

test("สีของแท่งอายุแบตเตอรี่ตามสัดส่วนที่เหลือ", () => {
  assert.deepEqual([0, 0.1, 0.11, 0.25, 0.26, 1].map(batteryTone), ["crit", "crit", "warn", "warn", "ok", "ok"]);
});
