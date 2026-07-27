import { test } from "node:test";
import assert from "node:assert/strict";
import { buildShowback } from "./showback";

test("buildShowback: รวมมูลค่าเครื่อง+ค่าซ่อมของแต่ละแผนก", () => {
  const rows = buildShowback(
    [
      { departmentId: 1, departmentName: "แผนก A", assetValue: 10000, repairCost: 500, consumableCost: 100 },
      { departmentId: 1, departmentName: "แผนก A", assetValue: 20000, repairCost: 0, consumableCost: 0 },
      { departmentId: 2, departmentName: "แผนก B", assetValue: 5000, repairCost: 200, consumableCost: 0 },
    ],
    [],
  );
  const a = rows.find((r) => r.departmentId === 1)!;
  assert.equal(a.assetValue, 30000);
  assert.equal(a.repairCost, 500);
  assert.equal(a.consumableCost, 100);
  assert.equal(a.totalCost, 30600);
});

test("buildShowback: เครื่องไม่มีแผนก → รวมเป็น 'ไม่ระบุแผนก' (departmentId null)", () => {
  const rows = buildShowback(
    [{ departmentId: null, departmentName: "ไม่ระบุแผนก", assetValue: 1000, repairCost: 0, consumableCost: 0 }],
    [],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].departmentId, null);
  assert.equal(rows[0].totalCost, 1000);
});

test("buildShowback: วัสดุสิ้นเปลืองที่เบิกตรงถึงแผนก (ไม่ผูกเครื่อง) รวมเข้า consumableCost ของแผนกเดียวกัน", () => {
  const rows = buildShowback(
    [{ departmentId: 3, departmentName: "แผนก C", assetValue: 0, repairCost: 0, consumableCost: 0 }],
    [{ departmentId: 3, departmentName: "แผนก C", issuedCost: 750 }],
  );
  assert.equal(rows[0].consumableCost, 750);
  assert.equal(rows[0].totalCost, 750);
});

test("buildShowback: แผนกที่มีแต่เบิกวัสดุ ไม่มี asset เลย ก็ต้องปรากฏเป็นแถวของตัวเอง", () => {
  const rows = buildShowback([], [{ departmentId: 9, departmentName: "แผนก D", issuedCost: 300 }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].departmentId, 9);
  assert.equal(rows[0].totalCost, 300);
});

test("buildShowback: เรียงจาก totalCost มากไปน้อย", () => {
  const rows = buildShowback(
    [
      { departmentId: 1, departmentName: "A", assetValue: 100, repairCost: 0, consumableCost: 0 },
      { departmentId: 2, departmentName: "B", assetValue: 900, repairCost: 0, consumableCost: 0 },
    ],
    [],
  );
  assert.equal(rows[0].departmentId, 2);
  assert.equal(rows[1].departmentId, 1);
});
