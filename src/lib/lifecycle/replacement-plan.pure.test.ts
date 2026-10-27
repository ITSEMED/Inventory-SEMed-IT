import { test } from "node:test";
import assert from "node:assert/strict";
import { planReplacementLines, monthKey, selectedSendable, resolveBudgetYear } from "./replacement-plan.pure";

const PC = (assetId: number, price: number) => ({ assetId, categoryCode: "01", categoryNameTh: "เครื่องคอมพิวเตอร์", price });
const MON = (assetId: number, price: number) => ({ assetId, categoryCode: "02", categoryNameTh: "จอมอนิเตอร์", price });

test("3 คอม + 2 จอ → 2 แถว ยอดรวมต่อหมวด เรียงตามรหัสหมวด", () => {
  const r = planReplacementLines({ items: [MON(9, 4500), PC(1, 23900), PC(2, 15990), MON(8, 4500), PC(3, 19900)], existingLines: [], budgetCategoryId: 1 });
  assert.deepEqual(r, [
    { lineName: "เปลี่ยนเครื่องคอมพิวเตอร์", existingLineId: null, addAmount: 59790, assetIds: [1, 2, 3] },
    { lineName: "เปลี่ยนจอมอนิเตอร์", existingLineId: null, addAmount: 9000, assetIds: [9, 8] },
  ]);
});

test("มีแถว 'เปลี่ยน…' หมวดงบเดียวกันอยู่แล้ว → บวกเข้าแถวเดิม", () => {
  const r = planReplacementLines({ items: [PC(1, 20000)], existingLines: [{ id: 77, name: "เปลี่ยนเครื่องคอมพิวเตอร์", categoryId: 1 }], budgetCategoryId: 1 });
  assert.equal(r[0].existingLineId, 77);
});

test("ชื่อตรงแต่คนละหมวดงบ → สร้างแถวใหม่", () => {
  const r = planReplacementLines({ items: [PC(1, 20000)], existingLines: [{ id: 77, name: "เปลี่ยนเครื่องคอมพิวเตอร์", categoryId: 5 }], budgetCategoryId: 1 });
  assert.equal(r[0].existingLineId, null);
});

test("ทศนิยมสตางค์รวมไม่เพี้ยน", () => {
  const r = planReplacementLines({ items: [PC(1, 0.1), PC(2, 0.2)], existingLines: [], budgetCategoryId: 1 });
  assert.equal(r[0].addAmount, 0.3);
});

test("monthKey: 1 → m01 · 12 → m12 · นอกช่วงโยน", () => {
  assert.equal(monthKey(1), "m01");
  assert.equal(monthKey(12), "m12");
  assert.throws(() => monthKey(0));
  assert.throws(() => monthKey(13));
  assert.throws(() => monthKey(1.5));
});

test("selectedSendable: ตัดเครื่องที่อยู่ในแผนแล้วออกจากที่เลือก (เปลี่ยนปี/ส่งชนกัน ไม่ติดค้าง)", () => {
  const rows = [{ id: 1, inPlanYear: null }, { id: 2, inPlanYear: 2570 }, { id: 3, inPlanYear: null }];
  assert.deepEqual(selectedSendable(new Set([1, 2, 99]), rows).map((r) => r.id), [1]);
});

test("resolveBudgetYear: ไม่ระบุ/ไม่ใช่จำนวนเต็ม/ไกลเกิน → ปีถัดไป", () => {
  assert.equal(resolveBudgetYear(undefined, 2569), 2570);
  assert.equal(resolveBudgetYear("2570.5", 2569), 2570);
  assert.equal(resolveBudgetYear("abc", 2569), 2570);
  assert.equal(resolveBudgetYear("99999", 2569), 2570);
  assert.equal(resolveBudgetYear("2566", 2569), 2566);
  assert.equal(resolveBudgetYear("2571", 2569), 2571);
});
