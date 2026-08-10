import { test } from "node:test";
import assert from "node:assert/strict";
import { topNWithOther, percentOf, computeDonutSegments, niceTicks, scaleLinear } from "./pdf-chart-math";

test("topNWithOther: จำนวนรายการ <= topN ไม่ต้องรวม 'อื่น ๆ'", () => {
  const items = [{ name: "a", count: 3 }, { name: "b", count: 2 }];
  assert.deepEqual(topNWithOther(items, 5), items);
});

test("topNWithOther: เกิน topN รวมส่วนเกินเป็น 'อื่น ๆ'", () => {
  const items = [{ name: "a", count: 5 }, { name: "b", count: 3 }, { name: "c", count: 2 }, { name: "d", count: 1 }];
  const out = topNWithOther(items, 2);
  assert.deepEqual(out, [{ name: "a", count: 5 }, { name: "b", count: 3 }, { name: "อื่น ๆ", count: 3 }]);
});

test("topNWithOther: ส่วนเกินรวมกันได้ 0 ไม่ต้องมี 'อื่น ๆ' โผล่มาเปล่า ๆ", () => {
  const items = [{ name: "a", count: 5 }, { name: "b", count: 0 }, { name: "c", count: 0 }];
  assert.deepEqual(topNWithOther(items, 1), [{ name: "a", count: 5 }]);
});

test("percentOf: ผลรวม 0 ต้องคืน 0 ไม่ throw หารด้วยศูนย์", () => {
  assert.equal(percentOf(5, 0), 0);
});

test("percentOf: ปัดเป็นจำนวนเต็ม", () => {
  assert.equal(percentOf(1, 3), 33);
});

test("computeDonutSegments: ผลรวม 0 คืน array ว่าง (empty state ให้ component ตัดสินใจเอง)", () => {
  assert.deepEqual(computeDonutSegments([{ name: "a", count: 0 }], 50, 50, 40, 20), []);
});

test("computeDonutSegments: มุมรวมของทุกชิ้น (ก่อนหักช่องว่าง) ครบ 2π", () => {
  const items = [{ name: "a", count: 1 }, { name: "b", count: 1 }, { name: "c", count: 2 }];
  const segs = computeDonutSegments(items, 50, 50, 40, 20);
  const totalSweep = segs.reduce((s, seg) => s + (seg.endAngle - seg.startAngle), 0);
  // แต่ละชิ้นหัก 0.6% ไว้เป็นช่องว่าง — ผลรวมต้องใกล้ 2π แต่ไม่เกิน
  assert.ok(totalSweep < Math.PI * 2);
  assert.ok(totalSweep > Math.PI * 2 * 0.99);
});

test("computeDonutSegments: pct ของแต่ละชิ้นตรงกับสัดส่วนค่า", () => {
  const segs = computeDonutSegments([{ name: "a", count: 3 }, { name: "b", count: 1 }], 50, 50, 40, 20);
  assert.equal(segs[0].pct, 75);
  assert.equal(segs[1].pct, 25);
});

test("computeDonutSegments: item.count เป็น 0 ถูกข้าม ไม่สร้าง segment มุม 0", () => {
  const segs = computeDonutSegments([{ name: "a", count: 5 }, { name: "b", count: 0 }], 50, 50, 40, 20);
  assert.equal(segs.length, 1);
});

test("niceTicks: max <= 0 คืน [0] (ข้อมูลว่าง ไม่มีแกนให้ไล่)", () => {
  assert.deepEqual(niceTicks(0), [0]);
});

test("niceTicks: ขีดสุดท้ายต้อง >= max เสมอ", () => {
  const ticks = niceTicks(87, 4);
  assert.ok(ticks[ticks.length - 1] >= 87);
  assert.equal(ticks[0], 0);
});

test("scaleLinear: ค่ากลางโดเมนได้ตำแหน่งกลางเรนจ์", () => {
  assert.equal(scaleLinear(50, 100, 200), 100);
});

test("scaleLinear: domainMax <= 0 คืน 0 ไม่ throw หารด้วยศูนย์", () => {
  assert.equal(scaleLinear(10, 0, 200), 0);
});

test("scaleLinear: ค่าเกินโดเมน (ข้อมูลผิด) ถูก clamp ไม่ทะลุ range", () => {
  assert.equal(scaleLinear(150, 100, 200), 200);
});
