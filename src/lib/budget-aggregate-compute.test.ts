import test from "node:test";
import assert from "node:assert/strict";
import { aggregateBudgetSummary, sumPlanTotal, MK } from "./budget-aggregate-compute";

const CATS = [
  { id: 1, nameTh: "เครือข่าย", color: "#111" },
  { id: 2, nameTh: "ซอฟต์แวร์", color: "#222" },
];

function blankMonths(overrides: Partial<Record<(typeof MK)[number], number>> = {}) {
  return Object.fromEntries(MK.map((k) => [k, overrides[k] ?? 0])) as Record<(typeof MK)[number], number>;
}

test("aggregateBudgetSummary: ไม่มีแผน/ไม่มีค่าใช้จ่ายเลย — ทุกยอดเป็น 0 ไม่ throw", () => {
  const sum = aggregateBudgetSummary({ year: 2569, planStatus: null, categories: CATS, planLines: [], expenses: [] });
  assert.equal(sum.totals.plan, 0);
  assert.equal(sum.totals.committed, 0);
  assert.equal(sum.totals.paid, 0);
  assert.equal(sum.totals.obligated, 0);
  assert.equal(sum.planStatus, null);
  assert.deepEqual(sum.planByMonth, new Array(12).fill(0));
  assert.equal(sum.categories.length, 2);
});

test("aggregateBudgetSummary: sum แผนรายเดือนถูกต้อง จัดกลุ่มตามหมวด", () => {
  const planLines = [
    { categoryId: 1, ...blankMonths({ m01: 1000, m02: 2000 }) },
    { categoryId: 2, ...blankMonths({ m01: 500 }) },
  ];
  const sum = aggregateBudgetSummary({ year: 2569, planStatus: "approved", categories: CATS, planLines, expenses: [] });
  assert.equal(sum.planByMonth[0], 1500); // ม.ค. = 1000(net1) + 500(net2)
  assert.equal(sum.planByMonth[1], 2000);
  assert.equal(sum.totals.plan, 3500);
  assert.equal(sum.categories.find((c) => c.id === 1)?.plan, 3000);
  assert.equal(sum.categories.find((c) => c.id === 2)?.plan, 500);
});

test("aggregateBudgetSummary: net = base + vat - wht", () => {
  const expenses = [{ categoryId: 1, date: "2569-01-15", baseAmount: 1000, vatAmount: 70, whtAmount: 10, status: "committed" as const }];
  const sum = aggregateBudgetSummary({ year: 2569, planStatus: null, categories: CATS, planLines: [], expenses });
  assert.equal(sum.totals.committed, 1060);
});

test("aggregateBudgetSummary: จัดกลุ่ม expense ตามเดือนปฏิทินของ date (ไม่ใช่เดือนที่บันทึก)", () => {
  const expenses = [
    { categoryId: 1, date: "2026-03-05", baseAmount: 100, vatAmount: 0, whtAmount: 0, status: "paid" as const },
    { categoryId: 1, date: "2026-12-31", baseAmount: 200, vatAmount: 0, whtAmount: 0, status: "paid" as const },
  ];
  const sum = aggregateBudgetSummary({ year: 2569, planStatus: null, categories: CATS, planLines: [], expenses });
  assert.equal(sum.paidByMonth[2], 100); // มีนาคม = index 2
  assert.equal(sum.paidByMonth[11], 200); // ธันวาคม = index 11
});

test("aggregateBudgetSummary: committed นับเฉพาะ status=committed ไม่รวม paid (wayfinder #14)", () => {
  const expenses = [
    { categoryId: 1, date: "2569-01-01", baseAmount: 100, vatAmount: 0, whtAmount: 0, status: "committed" as const },
    { categoryId: 1, date: "2569-01-01", baseAmount: 200, vatAmount: 0, whtAmount: 0, status: "paid" as const },
  ];
  const sum = aggregateBudgetSummary({ year: 2569, planStatus: null, categories: CATS, planLines: [], expenses });
  assert.equal(sum.totals.committed, 100, "committed ต้องไม่รวมยอดที่จ่ายแล้ว");
  assert.equal(sum.totals.paid, 200);
});

test("aggregateBudgetSummary: obligated = committed + paid เสมอ (ตัวเลขที่ใช้เทียบเพดานงบจริง)", () => {
  const expenses = [
    { categoryId: 1, date: "2569-01-01", baseAmount: 300, vatAmount: 0, whtAmount: 0, status: "committed" as const },
    { categoryId: 1, date: "2569-02-01", baseAmount: 700, vatAmount: 0, whtAmount: 0, status: "paid" as const },
  ];
  const sum = aggregateBudgetSummary({ year: 2569, planStatus: null, categories: CATS, planLines: [], expenses });
  assert.equal(sum.totals.obligated, 1000);
  assert.equal(sum.categories.find((c) => c.id === 1)?.obligated, 1000);
});

test("aggregateBudgetSummary: ค่าใช้จ่ายของหมวดที่ไม่อยู่ใน categories list ยังนับได้ (ไม่ throw / ไม่หาย)", () => {
  const expenses = [{ categoryId: 999, date: "2569-01-01", baseAmount: 50, vatAmount: 0, whtAmount: 0, status: "paid" as const }];
  const sum = aggregateBudgetSummary({ year: 2569, planStatus: null, categories: CATS, planLines: [], expenses });
  assert.equal(sum.totals.paid, 50); // รวมเข้า totals ได้แม้ไม่มีหมวดโผล่ใน categories array
  assert.equal(sum.categories.some((c) => c.id === 999), false); // แต่ไม่ปรากฏเป็นแถวหมวดใหม่ (ไม่อยู่ใน input.categories)
});

test("sumPlanTotal: รวม 12 เดือนของหลายแถว", () => {
  const lines = [
    { categoryId: 1, ...blankMonths({ m01: 100, m12: 200 }) },
    { categoryId: 2, ...blankMonths({ m06: 50 }) },
  ];
  assert.equal(sumPlanTotal(lines), 350);
});

test("sumPlanTotal: ไม่มีแถวเลย = 0", () => {
  assert.equal(sumPlanTotal([]), 0);
});
