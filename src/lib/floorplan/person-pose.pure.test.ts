import { test } from "node:test";
import assert from "node:assert/strict";
import { HIP_SEAT, HIP_STAND, poseAt, stepAt, WALK_SPEED, type Cycle } from "./person-pose.pure";

const c: Cycle = { len: [0, 3.4, 8.5], sit: 10, stay: 5 };
const walk = 8.5 / WALK_SPEED;
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test("stepAt: กลางช่วงนั่ง = นั่งเต็มที่ อยู่ที่จุดเริ่ม", () => {
  assert.deepEqual(stepAt(5, c), { s: 0, dir: 0, seated: 1, away: false });
});

test("stepAt: ต้นและปลายช่วงนั่ง = ยืน (เพิ่งกลับมาถึง / ลุกแล้ว)", () => {
  assert.equal(stepAt(0, c).seated, 0);
  assert.ok(stepAt(9.9999, c).seated < 0.01);
});

test("stepAt: เดินออก ระยะเพิ่มตามเวลาและไม่เกินความยาวเส้นทาง", () => {
  const a = stepAt(10 + walk * 0.25, c), b = stepAt(10 + walk * 0.75, c);
  assert.equal(a.dir, 1); assert.ok(b.s > a.s && b.s < 8.5);
});

test("stepAt: ยืนพักที่ปลายทาง แล้วเดินกลับด้วยระยะที่ลดลง", () => {
  assert.deepEqual(stepAt(10 + walk + 2, c), { s: 8.5, dir: 0, seated: 0, away: true });
  const back = stepAt(10 + walk + 5 + walk * 0.5, c);
  assert.equal(back.dir, -1); near(back.s, 4.25);
});

test("stepAt: เวลาที่เกินหนึ่งรอบให้ผลเท่ารอบแรก", () => {
  near(stepAt(10 + walk + 5 + walk + 12, c).s, stepAt(12, c).s);
});

test("stepAt: ไม่มีเส้นทาง = นั่งอยู่กับที่", () => {
  assert.deepEqual(stepAt(42, { len: [0], sit: 10, stay: 5 }), { s: 0, dir: 0, seated: 1, away: false });
});

test("poseAt: นั่ง — ต้นขาขนานพื้น เข่างอฉาก สะโพกอยู่ที่ระดับเบาะ", () => {
  const p = poseAt({ s: 0, dir: 0, seated: 1, away: false }, 8.5, 0);
  near(p.thigh[0], Math.PI / 2); near(p.knee[1], Math.PI / 2); near(p.hipY, HIP_SEAT);
});

test("poseAt: ยืนพัก — ขาตรง สะโพกอยู่ที่ระดับยืน", () => {
  const p = poseAt({ s: 8.5, dir: 0, seated: 0, away: true }, 8.5, 0);
  for (const v of [...p.thigh, ...p.knee]) near(v, 0);
  near(p.hipY, HIP_STAND);
});

test("poseAt: เดิน — ขาสองข้างเหวี่ยงสวนกัน แขนสวนกับขาข้างเดียวกัน", () => {
  const p = poseAt({ s: 4.1, dir: 1, seated: 0, away: false }, 8.5, 0);
  near(p.thigh[0], -p.thigh[1]);
  assert.equal(Math.sign(p.arm[0]), -Math.sign(p.thigh[0]));
  assert.ok(Math.abs(p.thigh[0]) <= 0.55);
});

test("poseAt: ออกเดิน — ท่าต่อเนื่องกับท่ายืน ไม่กระตุก", () => {
  const p = poseAt({ s: 0.001, dir: 1, seated: 0, away: false }, 8.5, 0);
  assert.ok(Math.abs(p.thigh[0]) < 0.01 && p.knee[0] < 0.01);
});
