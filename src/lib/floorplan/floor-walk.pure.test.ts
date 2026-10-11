import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWalkGrid, corridorY, deskSeat, deskWalk, findPath, roomAt, roomDoors, CELL, PLATE_D, PLATE_W, type WalkRoom } from "./floor-walk.pure";

// สองห้องแถวบน หนึ่งห้องแถวล่าง ทางเดินอยู่ตรงกลาง
const ROOMS: WalkRoom[] = [
  { x: 0.05, y: 0.05, w: 0.35, h: 0.3, kind: "room" },
  { x: 0.5, y: 0.05, w: 0.35, h: 0.3, kind: "room" },
  { x: 0.2, y: 0.65, w: 0.4, h: 0.3, kind: "room" },
  { x: 0.7, y: 0.45, w: 0.2, h: 0.15, kind: "open" },
];

test("corridorY อยู่ในช่องว่างระหว่างแถวห้อง และประตูหันเข้าหาทางเดิน", () => {
  const cy = corridorY(ROOMS);
  assert.ok(cy > 0.35 && cy < 0.65, `ทางเดินอยู่ที่ ${cy}`);
  const doors = roomDoors(ROOMS);
  assert.deepEqual(doors[0], [0.05 + 0.35 / 2, 0.35], "ห้องแถวบนเปิดประตูที่ขอบล่าง");
  assert.equal(doors[2]![1], 0.65, "ห้องแถวล่างเปิดประตูที่ขอบบน");
  assert.equal(doors[3], null, "พื้นที่เปิดไม่มีประตู");
});

test("findPath: ข้ามห้องได้โดยไม่เหยียบช่องที่เป็นผนัง", () => {
  const grid = buildWalkGrid(ROOMS), from: [number, number] = [0.2, 0.2], to: [number, number] = [0.4, 0.8];
  const path = findPath(grid, from, to) ?? [];
  assert.ok(path.length >= 3, "ต้องมีเส้นทางและต้องเลี้ยวอย่างน้อยหนึ่งครั้ง");
  // ไล่ทุกช่องตามเส้นทาง (จุดที่ติดกันอยู่แนวเดียวกันเสมอ) แล้วเช็กว่าไม่มีช่องไหนถูกปิด
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i];
    assert.ok(Math.abs(ax - bx) < 1e-9 || Math.abs(ay - by) < 1e-9, "แต่ละช่วงต้องเป็นแนวนอนหรือแนวตั้ง");
    const steps = Math.round(Math.max(Math.abs(bx - ax) * PLATE_W, Math.abs(by - ay) * PLATE_D) / CELL);
    for (let k = 0; k <= steps; k++) {
      const x = ax + ((bx - ax) * k) / Math.max(1, steps), y = ay + ((by - ay) * k) / Math.max(1, steps);
      const c = Math.floor(x * grid.cols), r = Math.floor(y * grid.rows);
      assert.equal(grid.blocked[r * grid.cols + c], 0, `เหยียบผนังที่ (${x.toFixed(3)}, ${y.toFixed(3)})`);
    }
  }
  assert.equal(roomAt(ROOMS, path[0]), 0);
  assert.equal(roomAt(ROOMS, path[path.length - 1]), 2);
});

test("findPath: ห้องปิดตายไปไม่ถึง คืน null", () => {
  const grid = buildWalkGrid([{ x: 0.3, y: 0.3, w: 0.2, h: 0.2, kind: "stair" }, ...ROOMS.slice(0, 1)]);
  // ปิดประตูห้องแรกด้วยของตั้งขวางทุกช่องของช่วงประตู
  const d = roomDoors(ROOMS.slice(0, 1))[0]!, sealed = buildWalkGrid(ROOMS.slice(0, 1), [-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((o) => [d[0] + (o * CELL) / PLATE_W, d[1]] as [number, number]));
  assert.ok(findPath(grid, [0.2, 0.2], [0.8, 0.8]), "ประตูเปิดอยู่ต้องไปถึง");
  assert.equal(findPath(sealed, [0.2, 0.2], [0.8, 0.8]), null);
});

test("deskSeat หมุนตามมุมของโต๊ะ และ deskWalk เริ่มที่ที่นั่ง", () => {
  const [x0, y0] = deskSeat(0.5, 0.5, 0), [x90] = deskSeat(0.5, 0.5, 90), [, y180] = deskSeat(0.5, 0.5, 180);
  assert.ok(Math.abs(x0 - 0.5) < 1e-9 && y0 > 0.5, "0° เก้าอี้อยู่ด้านล่างของผัง");
  assert.ok(x90 < 0.5, "90° เก้าอี้อยู่ด้านซ้าย");
  assert.ok(y180 < 0.5, "180° เก้าอี้อยู่ด้านบน");
  const seat = deskSeat(0.2, 0.15, 0), walk = deskWalk(ROOMS, buildWalkGrid(ROOMS, [[0.2, 0.15]]), seat, 3) ?? [];
  assert.ok(walk.length > 1);
  assert.equal(roomAt(ROOMS, walk[0]), 0, "ออกเดินจากห้องของตัวเอง");
  assert.notEqual(roomAt(ROOMS, walk[walk.length - 1]), 0, "ปลายทางอยู่นอกห้องของตัวเอง");
  assert.equal(deskWalk(ROOMS.slice(0, 1), buildWalkGrid(ROOMS.slice(0, 1)), seat, 0), null, "ไม่มีห้องอื่นให้ไป");
});
