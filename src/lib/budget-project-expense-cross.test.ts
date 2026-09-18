import test from "node:test";
import assert from "node:assert/strict";
import { buildProjectExpenseCross, projectTotals, type ExpenseCrossInput } from "./budget-project-expense-cross";

function row(over: Partial<ExpenseCrossInput> = {}): ExpenseCrossInput {
  return { projectId: 1, projectName: "โครงการ A", categoryId: 1, categoryNameTh: "Hardware", net: 1000, ...over };
}

test("ไม่ผูกโครงการ (projectId=null) → ตกไป unlinked ตามหมวด ไม่ปนกับ byProject/byCategory", () => {
  const r = buildProjectExpenseCross([row({ projectId: null, projectName: null, net: 500 })]);
  assert.equal(r.byProject.length, 0);
  assert.equal(r.byCategory.length, 0);
  assert.deepEqual(r.unlinked, [{ categoryId: 1, categoryNameTh: "Hardware", amount: 500 }]);
  assert.equal(r.totals.unlinked, 500);
  assert.equal(r.totals.linked, 0);
});

test("ผูกโครงการ → รวมยอดเข้า byProject/byCategory ทั้งคู่ (คนละมุมมองของข้อมูลชุดเดียวกัน)", () => {
  const r = buildProjectExpenseCross([row({ net: 1200 })]);
  assert.equal(r.byProject.length, 1);
  assert.equal(r.byProject[0].primaryName, "โครงการ A");
  assert.equal(r.byProject[0].secondaryName, "Hardware");
  assert.equal(r.byProject[0].amount, 1200);

  assert.equal(r.byCategory.length, 1);
  assert.equal(r.byCategory[0].primaryName, "Hardware", "byCategory สลับ primary เป็นหมวด");
  assert.equal(r.byCategory[0].secondaryName, "โครงการ A");
  assert.equal(r.byCategory[0].amount, 1200);

  assert.equal(r.totals.linked, 1200);
  assert.equal(r.totals.unlinked, 0);
});

test("ใบเบิกจ่ายหลายใบของโครงการ+หมวดเดียวกัน → รวมยอดเข้าแถวเดียว ไม่แยกแถว", () => {
  const r = buildProjectExpenseCross([row({ net: 1000 }), row({ net: 500 })]);
  assert.equal(r.byProject.length, 1);
  assert.equal(r.byProject[0].amount, 1500);
});

test("โครงการเดียวกันกินหลายหมวด → แยกแถวตามหมวด ไม่รวม", () => {
  const r = buildProjectExpenseCross([
    row({ categoryId: 1, categoryNameTh: "Hardware", net: 1000 }),
    row({ categoryId: 2, categoryNameTh: "Software", net: 300 }),
  ]);
  assert.equal(r.byProject.length, 2);
  const names = r.byProject.map((x) => x.secondaryName).sort();
  assert.deepEqual(names, ["Hardware", "Software"]);
});

test("byProject เรียงตามชื่อโครงการก่อน แล้วยอดมาก→น้อยในแต่ละโครงการ", () => {
  const r = buildProjectExpenseCross([
    row({ projectId: 1, projectName: "ข โครงการ", categoryId: 1, categoryNameTh: "Hardware", net: 100 }),
    row({ projectId: 1, projectName: "ข โครงการ", categoryId: 2, categoryNameTh: "Software", net: 900 }),
    row({ projectId: 2, projectName: "ก โครงการ", categoryId: 1, categoryNameTh: "Hardware", net: 50 }),
  ]);
  assert.deepEqual(r.byProject.map((x) => x.primaryName), ["ก โครงการ", "ข โครงการ", "ข โครงการ"]);
  assert.deepEqual(r.byProject.map((x) => x.secondaryName).slice(1), ["Software", "Hardware"], "ในโครงการเดียวกัน ยอดมากมาก่อน");
});

test("หลายโครงการกินหมวดเดียวกัน → byCategory รวมทุกโครงการไว้ใต้หมวดนั้น", () => {
  const r = buildProjectExpenseCross([
    row({ projectId: 1, projectName: "โครงการ A", categoryId: 1, categoryNameTh: "Hardware", net: 1000 }),
    row({ projectId: 2, projectName: "โครงการ B", categoryId: 1, categoryNameTh: "Hardware", net: 2000 }),
  ]);
  const hw = r.byCategory.filter((x) => x.primaryName === "Hardware");
  assert.equal(hw.length, 2);
  assert.deepEqual(hw.map((x) => x.secondaryName), ["โครงการ B", "โครงการ A"], "เรียงยอดมาก→น้อยภายในหมวดเดียวกัน");
});

test("ยอดสุทธิเป็นลบ (เช่นใบลดหนี้) ยังถูกรวมเข้าแถวได้ แต่แถวที่รวมแล้วเป็น 0 พอดีถูกตัดทิ้ง", () => {
  const r = buildProjectExpenseCross([row({ net: 1000 }), row({ net: -1000 })]);
  assert.equal(r.byProject.length, 0, "ยอดสุทธิ 0 ไม่มีความหมายให้แสดงเป็นแถว");
});

test("ไม่มีข้อมูลเลย → ทุกอย่างว่าง ไม่พัง", () => {
  const r = buildProjectExpenseCross([]);
  assert.deepEqual(r.byProject, []);
  assert.deepEqual(r.byCategory, []);
  assert.deepEqual(r.unlinked, []);
  assert.deepEqual(r.totals, { linked: 0, unlinked: 0, grandTotal: 0 });
});

test("totals.grandTotal = linked + unlinked เสมอ", () => {
  const r = buildProjectExpenseCross([row({ net: 700 }), row({ projectId: null, projectName: null, categoryId: 2, categoryNameTh: "Software", net: 300 })]);
  assert.equal(r.totals.grandTotal, 1000);
});

test("projectTotals: รวมยอดข้ามหมวดของโครงการเดียวกัน เรียงมาก→น้อย", () => {
  const r = buildProjectExpenseCross([
    row({ projectId: 1, projectName: "โครงการ A", categoryId: 1, categoryNameTh: "Hardware", net: 100 }),
    row({ projectId: 1, projectName: "โครงการ A", categoryId: 2, categoryNameTh: "Software", net: 200 }),
    row({ projectId: 2, projectName: "โครงการ B", categoryId: 1, categoryNameTh: "Hardware", net: 1000 }),
  ]);
  const totals = projectTotals(r.byProject);
  assert.deepEqual(totals, [{ name: "โครงการ B", count: 1000 }, { name: "โครงการ A", count: 300 }]);
});
