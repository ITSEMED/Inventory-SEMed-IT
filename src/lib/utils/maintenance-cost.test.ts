import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeLineTotal,
  computePartsCost,
  computeVisitTotal,
  mergeRepairAggregate,
} from "./maintenance-cost";

test("computeLineTotal: จำนวน × ราคา/หน่วย", () => {
  assert.equal(computeLineTotal(3, 250), 750);
});

test("computePartsCost: รวมทุกบรรทัด", () => {
  assert.equal(
    computePartsCost([
      { quantity: 2, unitPrice: 100 },
      { quantity: 1, unitPrice: 50.5 },
    ]),
    250.5,
  );
});

test("computeVisitTotal: อะไหล่ + ค่าแรง (ค่าแรง null = 0)", () => {
  assert.equal(computeVisitTotal(250.5, 500), 750.5);
  assert.equal(computeVisitTotal(250.5, null), 250.5);
});

test("mergeRepairAggregate: cost รวมทั้ง ticket + visit ทุก kind", () => {
  const agg = mergeRepairAggregate(
    [1000, null, 500],
    [
      { kind: "corrective", totalCost: 800 },
      { kind: "preventive", totalCost: 300 },
    ],
  );
  assert.equal(agg.totalCost, 1000 + 500 + 800 + 300);
});

test("mergeRepairAggregate: correctiveCount นับเฉพาะ visit corrective", () => {
  const agg = mergeRepairAggregate(
    [],
    [
      { kind: "corrective", totalCost: 800 },
      { kind: "preventive", totalCost: 300 },
      { kind: "corrective", totalCost: null },
    ],
  );
  assert.equal(agg.correctiveCount, 2);
  assert.equal(agg.totalCost, 800 + 300);
});

test("mergeRepairAggregate: วัสดุสิ้นเปลือง (แบต/หมึก) แยกหมวดแต่รวมใน totalCost", () => {
  const agg = mergeRepairAggregate(
    [1000],
    [{ kind: "corrective", totalCost: 500 }],
    [800, null, 200], // แบต/หมึก
  );
  assert.equal(agg.repairCost, 1500);
  assert.equal(agg.consumableCost, 1000);
  assert.equal(agg.totalCost, 2500);
});

test("mergeRepairAggregate: ไม่ส่ง consumables → consumableCost = 0 (backward compat)", () => {
  const agg = mergeRepairAggregate([100], []);
  assert.equal(agg.consumableCost, 0);
  assert.equal(agg.totalCost, 100);
});

test("mergeRepairAggregate: repairCount = ทุกใบซ่อม + visit corrective (ไม่กรองด้วยค่าใช้จ่าย)", () => {
  const agg = mergeRepairAggregate(
    [1000, null, 0], // 3 ใบ — รวมใบที่ไม่มีค่าใช้จ่าย (เคลม/ซ่อมในประกัน) ก็ยังนับ
    [
      { kind: "corrective", totalCost: null }, // ซ่อมเสีย ไม่มีค่าใช้จ่าย ก็ยังนับ
      { kind: "preventive", totalCost: 300 },  // บำรุงตามรอบ ไม่นับเป็นครั้งซ่อม
    ],
  );
  assert.equal(agg.repairCount, 4); // 3 tickets + 1 corrective visit
});
