import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWalkGrid, corridorY, deskSeat, deskWalk, doorFront, findPath, nearestWallRun, roomAt, roomDoors, roomOpenings, roomRects, roomWallRuns, CELL, DOOR_W, PLATE_D, PLATE_W, type WalkRoom } from "./floor-walk.pure";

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

// ห้องเดียวกลางแผ่นชั้น 13 × 7.5 หน่วย (x 6.5–19.5, y 3.75–11.25)
const BOX: WalkRoom = { x: 0.25, y: 0.25, w: 0.5, h: 0.5, kind: "room" };

test("roomWallRuns: ห้องที่ยังไม่ตั้งประตูได้ประตูกลางผนังกว้าง DOOR_W บานเดียว และทิศออกนอกห้องถูกทั้งสี่ด้าน", () => {
  const runs = roomWallRuns(BOX, roomOpenings([BOX])[0]);
  assert.equal(runs.length, 4);
  assert.deepEqual(runs.map((r) => [r.horiz, r.at, r.out]), [[true, 3.75, -1], [false, 19.5, 1], [true, 11.25, 1], [false, 6.5, -1]]);
  const gaps = runs.flatMap((r) => r.gaps);
  assert.equal(gaps.length, 1);
  assert.ok(gaps[0].pass && Math.abs(gaps[0].to - gaps[0].from - DOOR_W) < 1e-9 && Math.abs((gaps[0].from + gaps[0].to) / 2 - 13) < 1e-9);
});

test("ประตูที่ตั้งเองบนผนังข้าง: คนออกทางนั้นได้ · หน้าต่างและกระจกไม่ใช่ทางเดิน", () => {
  const side: WalkRoom = { ...BOX, openings: [{ side: "e", pos: 0.5, width: 1, type: "door" }, { side: "n", pos: 0.5, width: 3, type: "glass" }] };
  assert.deepEqual(roomDoors([side])[0], [0.75, 0.5], "ประตูบานแรก = ช่องที่เดินผ่านได้ ไม่ใช่กระจก");
  assert.deepEqual(doorFront([side], 0, 1.3), [0.75 + 1.3 / PLATE_W, 0.5]);
  assert.ok(findPath(buildWalkGrid([side]), [0.5, 0.5], [0.9, 0.5]), "ออกทางประตูผนังขวาได้");
  const sealed: WalkRoom = { ...BOX, openings: [{ side: "n", pos: 0.5, width: 1.8, type: "window_l" }] };
  assert.equal(roomDoors([sealed])[0], null);
  assert.equal(findPath(buildWalkGrid([sealed]), [0.5, 0.5], [0.5, 0.1]), null, "ห้องที่มีแต่หน้าต่างออกไม่ได้");
  assert.equal(roomWallRuns(sealed, sealed.openings!)[0].gaps[0].pass, false);
});

test("ช่องเปิดที่ซ้อนกันหรือเลยปลายผนังถูกตัดให้อยู่ในผนังและไม่ทับกัน", () => {
  const ops = [{ side: "s" as const, pos: 0.02, width: 2, type: "door" }, { side: "s" as const, pos: 0.1, width: 2, type: "door" }];
  const g = roomWallRuns(BOX, ops).find((r) => r.horiz && r.at === 11.25)!.gaps;
  assert.ok(g[0].from >= 6.5, "ไม่เลยมุมห้อง");
  assert.ok(g.length === 1 || g[1].from >= g[0].to, "ไม่ทับกัน");
});

test("ห้องตัดมุม: แนวผนัง 6 ด้าน พื้นสองแผ่นรวมแล้วเท่าพื้นที่ตัวแอล และช่องเปิดบนส่วนที่ถูกตัดไม่ถูกวาด", () => {
  const cut: WalkRoom = { ...BOX, cut: { c: "ne", cw: 0.4, ch: 0.5 }, openings: [{ side: "n", pos: 0.9, width: 1, type: "door" }, { side: "s", pos: 0.5, width: 1, type: "door" }] };
  const runs = roomWallRuns(cut, cut.openings!);
  assert.equal(runs.length, 6);
  assert.equal(runs.flatMap((r) => r.gaps).length, 1, "ประตูบนผนังบนส่วนที่ถูกตัดหายไป เหลือบานล่าง");
  const area = roomRects(cut).reduce((n, q) => n + q.w * q.h, 0);
  assert.ok(Math.abs(area - 0.5 * 0.5 * (1 - 0.4 * 0.5)) < 1e-9);
  assert.equal(roomRects(BOX).length, 1);
});

test("ผนังกั้นอิสระกันทางเดินตลอดแนว", () => {
  const wall = [{ x1: 0.5, y1: 0, x2: 0.5, y2: 1 }];
  assert.ok(findPath(buildWalkGrid([]), [0.2, 0.5], [0.8, 0.5]));
  assert.equal(findPath(buildWalkGrid([], [], [], wall), [0.2, 0.5], [0.8, 0.5]), null);
});

test("nearestWallRun: ดูดเข้าผนังที่ใกล้จุดที่สุด ปัดลงตาราง ไม่เลยปลายผนัง และข้ามผนังที่สั้นกว่าช่อง", () => {
  const runs = [roomWallRuns(BOX, [])];
  const near = nearestWallRun(runs, 12.1, 11.6, 1.8)!;
  assert.equal(near.run.side, "s");
  assert.equal(near.along, 12);
  assert.equal(nearestWallRun(runs, 6.6, 11.2, 2)!.along, 7.5, "ชิดมุมได้ไม่เกินครึ่งความกว้างของช่อง");
  assert.equal(nearestWallRun(runs, 13, 7.5, 1), null, "กลางห้องห่างผนังเกินระยะ");
  assert.equal(nearestWallRun([roomWallRuns({ x: 0.1, y: 0.1, w: 0.04, h: 0.5, kind: "room" }, [])], 3.1, 1.4, 2)!.run.side, "w", "ผนังบนยาว 1.04 วางช่อง 2 ไม่ได้ จึงไปผนังข้างที่ยาวพอ");
});

test("ขนาดจริงของอาคาร: ความกว้างช่องเปิดเป็นเมตรจริง จึงแคบลงบนแผ่นชั้นตามสัดส่วนของแกนที่ผนังวางอยู่", () => {
  const ops = [{ side: "s" as const, pos: 0.5, width: 2, type: "door" }, { side: "e" as const, pos: 0.5, width: 2, type: "door" }];
  const gap = (size?: [number, number]) => roomWallRuns(BOX, ops, size).flatMap((r) => r.gaps.map((g) => [r.horiz, +(g.to - g.from).toFixed(6)]));
  assert.deepEqual(gap(), [[false, 2], [true, 2]]);
  assert.deepEqual(gap([26, 15]), [[false, 2], [true, 2]], "ขนาดเท่าแผ่นชั้น = ไม่เปลี่ยน");
  assert.deepEqual(gap([52, 30]), [[false, 1], [true, 1]], "อาคารใหญ่สองเท่า ช่องเปิดกินผนังครึ่งเดียว");
  assert.deepEqual(gap([52, 15]), [[false, 2], [true, 1]], "ยืดเฉพาะแกน x กระทบเฉพาะผนังแนวนอน");
  assert.equal(nearestWallRun([roomWallRuns(BOX, [])], 6.6, 11.2, 2, 3, [52, 15])!.along, 7, "เงาตัวอย่างชิดมุมได้มากขึ้นเมื่อช่องเปิดแคบลงบนแผ่นชั้น");
});
