import { test } from "node:test";
import assert from "node:assert/strict";
import { areaClear, dogWanderRoute, inBox, rerouteAvoiding, roundCorners, segmentBlocked, vehicleObstacles, walkObstacles, type Pt } from "./campus-walk.pure";

test("ของที่กันทาง: เฉพาะของที่ไม่ใช่พื้น และไม่ใช่ของที่ลอด/ผ่านได้", () => {
  const boxes = walkObstacles([
    { type: "guard", x: 0, z: 0, rotation: 0, w: 2.8, d: 2.8 },
    { type: "lawn", x: 10, z: 0, rotation: 0, w: 12, d: 10 },
    { type: "canopy", x: 20, z: 0, rotation: 0, w: 12, d: 5.5 },
    { type: "wicket", x: 30, z: 0, rotation: 0, w: 1.2, d: 1.2 },
  ]);
  assert.equal(boxes.length, 1);
  assert.equal(inBox(boxes[0], 1.55, 0), true);   // ขยายขอบ WALK_PAD 0.2 ม.
  assert.equal(inBox(boxes[0], 1.7, 0), false);
});

test("กล่องที่หมุน 90° สลับด้านกว้างกับลึก", () => {
  const [b] = walkObstacles([{ type: "wall", x: 0, z: 0, rotation: 90, w: 12, d: 0.3 }], 0);
  assert.equal(inBox(b, 0, 5.5), true);
  assert.equal(inBox(b, 5.5, 0), false);
});

test("เส้นทางที่ชนกำแพงอ้อมรอบปลายกำแพง และไม่มีช่วงไหนชนอีก", () => {
  const boxes = walkObstacles([{ type: "wall", x: 0, z: 0, rotation: 0, w: 10, d: 0.3 }]);
  const path: Pt[] = [[0, -5], [0, 5]];
  assert.equal(segmentBlocked(boxes, path[0], path[1]), true);
  const out = rerouteAvoiding(path, boxes);
  assert.ok(out.length > 2);
  assert.deepEqual(out[0], path[0]);
  assert.deepEqual(out[out.length - 1], path[1]);
  for (let i = 1; i < out.length; i++) assert.equal(segmentBlocked(boxes, out[i - 1], out[i]), false, `ช่วง ${i}`);
  // อ้อมไปทางปลายกำแพง (เลย x = ±5.35)
  assert.ok(out.some(([x]) => Math.abs(x) > 5.3));
});

test("ช่วงที่ไม่ชนคงเดิม · ของที่ครอบจุดเริ่มไม่นับ (คนลงจากรถในแถวจอด)", () => {
  const boxes = walkObstacles([{ type: "bikes", x: 0, z: 0, rotation: 0, w: 3.6, d: 2 }]);
  assert.deepEqual(rerouteAvoiding([[10, 10], [20, 10]], boxes), [[10, 10], [20, 10]]);
  assert.deepEqual(rerouteAvoiding([[0, 0], [0, 8]], boxes), [[0, 0], [0, 8]]);
});

test("ปิดล้อมจนหาทางไม่ได้ = เดินเส้นตรงเดิม", () => {
  const walls = [-1, 1].flatMap((s) => [
    { type: "wall", x: 0, z: s * 3, rotation: 0, w: 6.6, d: 0.3 },
    { type: "wall", x: s * 3, z: 0, rotation: 90, w: 6.6, d: 0.3 },
  ]);
  const boxes = walkObstacles(walls);
  assert.deepEqual(rerouteAvoiding([[0, 0], [0, 10]], boxes), [[0, 0], [0, 10]]);
});

test("จุดเลี้ยวกลางทางที่ตกอยู่ในของถูกข้าม แล้วอ้อมของแทน (รถจอดบนทางเท้า)", () => {
  const boxes = walkObstacles([{ type: "mustang", x: 0, z: 0, rotation: 0, w: 4.7, d: 1.95 }]);
  const out = rerouteAvoiding([[-6, 0], [0, 0], [6, 0]], boxes);
  assert.deepEqual(out[0], [-6, 0]);
  assert.deepEqual(out[out.length - 1], [6, 0]);
  assert.ok(!out.some(([x, z]) => x === 0 && z === 0));
  for (let i = 1; i < out.length; i++) assert.equal(segmentBlocked(boxes, out[i - 1], out[i]), false, `ช่วง ${i}`);
});

test("รถที่จอดในลานเป็นของกันทาง: ช่องที่เติมรถตาม fill · ลานว่าง (fill 0) ไม่มีกล่อง", async () => {
  const { parkedCarBoxes, inBox } = await import("./campus-walk.pure");
  const lot = { id: 7, type: "parking", x: 0, z: 0, rotation: 0, w: 13.6, d: 21, fill: 1 };
  const boxes = parkedCarBoxes([lot], 0);
  assert.equal(boxes.length, 10, "5 ช่อง × 2 แถว เติมครบ");
  // ช่องแรกของแถวบน: กลางช่องอยู่ x −5.2 z −7.8
  assert.ok(boxes.some((b) => inBox(b, -5.2, -7.8)));
  assert.equal(parkedCarBoxes([{ ...lot, fill: 0 }], 0).length, 0);
  assert.equal(parkedCarBoxes([{ ...lot, type: "lotempty" }], 0).length, 0);
});

test("เสาไฟฟ้าและต้นไม้นับเฉพาะโคน คนลอดแขนเสาและกิ่งได้", () => {
  const [pole] = walkObstacles([{ type: "pole", x: 0, z: 0, rotation: 0, w: 2.4, d: 0.6 }], 0);
  assert.equal(inBox(pole, 1.0, 0), false); assert.equal(inBox(pole, 0.1, 0), true);
});

test("ทางอ้อมเลี่ยงพื้นที่ถนน (costly) เมื่อมีทางอื่น", () => {
  // ของขวางกลางทาง x −1…1 z −1…1 · ฝั่ง z > 0 เป็นถนน — ทางอ้อมต้องไปฝั่ง z < 0
  const box = walkObstacles([{ type: "guard", x: 0, z: 0, rotation: 0, w: 2, d: 2 }], 0);
  const p = rerouteAvoiding([[-4, 0], [4, 0]], box, [{ x0: -10, x1: 10, z0: 0.2, z1: 10 }]);
  assert.ok(p.every(([, z]) => z <= 0.2), JSON.stringify(p));
});

test("จุดเลี้ยวที่ตกในของถูกเลื่อนออกไปขอบที่ใกล้ที่สุด ไม่ตัดทิ้ง", async () => {
  const { nudgeOut } = await import("./campus-walk.pure");
  const box = walkObstacles([{ type: "mustang", x: 20, z: -7.5, rotation: 0, w: 4.7, d: 1.95 }], 0);
  const [x, z] = nudgeOut(box, [21.55, -8.3]);
  assert.ok(Math.abs(x - 21.55) < 1e-6 && z < -8.47, `${x},${z}`);
  const p = rerouteAvoiding([[21.55, 15], [21.55, -8.3], [26.4, -8.5]], box);
  assert.ok(p.some(([px, pz]) => Math.abs(px - 21.55) < 0.6 && pz < -8.4), JSON.stringify(p));
});

test("ของกันทางรถยนต์รวมหลังคาจอดรถทั้งผืน (คนลอดได้ รถยนต์ไม่เข้า — ใต้หลังคาคือที่จอดมอเตอร์ไซค์)", () => {
  const props = [{ type: "canopy", x: 20, z: 0, rotation: 0, w: 12, d: 5.5 }, { type: "lawn", x: 0, z: 0, rotation: 0, w: 5, d: 5 }];
  assert.equal(walkObstacles(props).length, 0);
  const v = vehicleObstacles(props, 0);
  assert.equal(v.length, 1);
  assert.equal(inBox(v[0], 25.9, 2.7), true);
  assert.equal(inBox(v[0], 26.1, 0), false);
});

test("ช่องจอดว่างต้องว่างทั้งผืน ไม่ใช่แค่จุดกลาง", () => {
  const boxes = walkObstacles([{ type: "wall", x: 0, z: 2.3, rotation: 0, w: 4, d: 0.3 }], 0);
  const bay = { x: 0, z: 0, hw: 1.2, hd: 2.4, c: 1, s: 0 };
  assert.equal(inBox(boxes[0], 0, 0), false);   // จุดกลางว่าง
  assert.equal(areaClear(bay, boxes), false);   // แต่ปลายช่องทับกำแพง
  assert.equal(areaClear({ ...bay, z: -1 }, boxes), true);
});

test("มนมุมเส้นทางรถ: มุมฉากกลายเป็นโค้งที่อยู่ห่างจากจุดมุม ต้นและปลายเท่าเดิม", () => {
  const p: Pt[] = [[0, 0], [0, 10], [10, 10]];
  const r = roundCorners(p, 3);
  assert.deepEqual(r[0], [0, 0]); assert.deepEqual(r[r.length - 1], [10, 10]);
  assert.ok(r.length > 4);
  // ไม่มีจุดไหนตรงมุมเดิม · จุดกลางของโค้งห่างมุม r(√2 − 1) ≈ 1.24
  const near = Math.min(...r.map(([x, z]) => Math.hypot(x, z - 10)));
  assert.ok(near > 1.1 && near < 1.4, String(near));
  // ทุกช่วงสั้นพอ ไม่มีช่วงไหนกระโดดข้ามโค้ง
  for (let i = 1; i < r.length; i++) assert.ok(Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]) <= 10);
});

test("มนมุม: โค้งที่ชนของถูกลดรัศมี จนชนไม่ได้ก็คงมุมเดิม", () => {
  const p: Pt[] = [[0, 0], [0, 10], [10, 10]];
  const inner = walkObstacles([{ type: "block", x: 1.2, z: 8.8, rotation: 0, w: 1, d: 1 }], 0);
  const r = roundCorners(p, 6, inner);
  for (let i = 1; i < r.length; i++) assert.equal(segmentBlocked(inner, r[i - 1], r[i]), false);
  const wall = walkObstacles([{ type: "block", x: 0.825, z: 9.175, rotation: 0, w: 1.35, d: 1.35 }], 0);   // กินด้านในมุมทั้งหมด แต่ไม่แตะเส้นทางเดิม
  assert.deepEqual(roundCorners(p, 3, wall), p);
});

test("ทางเดินเล่นของสุนัข: เริ่มและจบที่บ้าน ไม่ชนของ และได้ทางเดิมเมื่อ seed เดิม", () => {
  const boxes = walkObstacles([{ type: "guard", x: 3, z: 0, rotation: 0, w: 2.8, d: 2.8 }]);
  const a = dogWanderRoute([0, 0], 7, boxes), b = dogWanderRoute([0, 0], 7, boxes);
  assert.ok(a);
  assert.deepEqual(a, b);
  assert.deepEqual(a![0], [0, 0]);
  assert.deepEqual(a![a!.length - 1], [0, 0]);
  assert.ok(a!.length >= 4);
  for (let k = 1; k < a!.length; k++) assert.equal(segmentBlocked(boxes, a![k - 1], a![k]), false);
  for (const p of a!) assert.ok(Math.hypot(p[0], p[1]) <= 5.0001);
});

test("ทางเดินเล่นของสุนัข: ถูกล้อมรอบจนไม่มีที่เดิน = null", () => {
  const ring = walkObstacles([
    { type: "wall", x: 0, z: 1, rotation: 0, w: 3, d: 0.3 }, { type: "wall", x: 0, z: -1, rotation: 0, w: 3, d: 0.3 },
    { type: "wall", x: 1, z: 0, rotation: 90, w: 3, d: 0.3 }, { type: "wall", x: -1, z: 0, rotation: 90, w: 3, d: 0.3 },
  ]);
  assert.equal(dogWanderRoute([0, 0], 3, ring), null);
});
