import { test } from "node:test";
import assert from "node:assert/strict";
import { inBox, rerouteAvoiding, segmentBlocked, walkObstacles, type Pt } from "./campus-walk.pure";

test("ของที่กันทาง: เฉพาะของที่ไม่ใช่พื้น และไม่ใช่ของที่ลอด/ผ่านได้", () => {
  const boxes = walkObstacles([
    { type: "guard", x: 0, z: 0, rotation: 0, w: 2.8, d: 2.8 },
    { type: "lawn", x: 10, z: 0, rotation: 0, w: 12, d: 10 },
    { type: "canopy", x: 20, z: 0, rotation: 0, w: 12, d: 5.5 },
    { type: "wicket", x: 30, z: 0, rotation: 0, w: 1.2, d: 1.2 },
  ]);
  assert.equal(boxes.length, 1);
  assert.equal(inBox(boxes[0], 1.6, 0), true);   // ขยายขอบ 0.35 ม.
  assert.equal(inBox(boxes[0], 1.9, 0), false);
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
