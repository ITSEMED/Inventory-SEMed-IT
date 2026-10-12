import { test } from "node:test";
import assert from "node:assert/strict";
import { alignRooms, clampOpeningPos, fromLayout, nearestEdge, nearestWall, openingPoint, roomPolygon, snapValue, toLayout, type EdRoom, type LayoutRows } from "./editor.pure";

const room = (id: number, x: number, y: number, w: number, h: number): EdRoom => ({ id, x, y, w, h, label: `r${id}`, kind: "room", accent: "", usage: "", assignable: true, cut: null, openings: [] });

test("snapValue: ดูดเข้าตาราง 0.25 เมื่อไม่มีขอบห้องใกล้ และไม่มีเส้นนำ", () => {
  assert.deepEqual(snapValue(3.1, "x", [], []), { v: 3, guide: null });
  assert.deepEqual(snapValue(3.2, "x", [], []), { v: 3.25, guide: null });
});

test("snapValue: ขอบห้องอื่นในระยะ 0.3 ชนะตาราง และข้ามห้องที่กำลังลาก", () => {
  const rooms = [room(1, 0, 0, 4.1, 3), room(2, 10, 0, 2, 2)];
  assert.deepEqual(snapValue(4.2, "x", rooms, []), { v: 4.1, guide: 4.1 });
  assert.deepEqual(snapValue(4.2, "x", rooms, [1]), { v: 4.25, guide: null });
  assert.deepEqual(snapValue(3.05, "y", rooms, []), { v: 3, guide: 3 });
});

test("alignRooms: ชิดซ้าย/ขวา/บน/ล่างใช้กรอบรวมของห้องที่เลือก", () => {
  const rs = [room(1, 1, 1, 2, 2), room(2, 5, 4, 3, 1)];
  assert.deepEqual([...alignRooms(rs, "l").values()].map((p) => p.x), [1, 1]);
  assert.deepEqual([...alignRooms(rs, "r").values()].map((p) => p.x), [6, 5]);
  assert.deepEqual([...alignRooms(rs, "t").values()].map((p) => p.y), [1, 1]);
  assert.deepEqual([...alignRooms(rs, "b").values()].map((p) => p.y), [3, 4]);
});

test("alignRooms: กระจายแนวนอนให้ช่องว่างเท่ากัน และห้องเดียวไม่ขยับ", () => {
  const out = alignRooms([room(1, 0, 0, 2, 1), room(2, 3, 0, 2, 1), room(3, 10, 0, 2, 1)], "h");
  assert.deepEqual([out.get(1)!.x, out.get(2)!.x, out.get(3)!.x], [0, 5, 10]);
  assert.deepEqual(alignRooms([room(1, 2, 2, 1, 1)], "h").get(1), { x: 2, y: 2 });
});

test("roomPolygon: ไม่ตัด = 4 จุด · ตัดมุม = ตัวแอล 6 จุด และไม่มีจุดที่มุมที่ถูกตัด", () => {
  assert.equal(roomPolygon(null).length, 4);
  for (const [c, corner] of [["ne", [1, 0]], ["nw", [0, 0]], ["se", [1, 1]], ["sw", [0, 1]]] as const) {
    const p = roomPolygon({ c, cw: 0.4, ch: 0.3 });
    assert.equal(p.length, 6);
    assert.ok(!p.some(([x, y]) => x === corner[0] && y === corner[1]), `มุม ${c} ต้องหายไป`);
  }
});

test("openingPoint / nearestWall: ตำแหน่งตามผนัง และช่องเปิดไม่เลยมุมห้อง", () => {
  const r = room(1, 2, 2, 4, 2);
  assert.deepEqual(openingPoint(r, { side: "s", pos: 0.25 }), { x: 3, y: 4, dx: 1, dy: 0 });
  assert.deepEqual(openingPoint(r, { side: "e", pos: 0.5 }), { x: 6, y: 3, dx: 0, dy: 1 });
  assert.deepEqual(nearestWall(r, 4, 2.1, 1), { side: "n", pos: 0.5 });
  assert.deepEqual(nearestWall(r, 2.05, 3.9, 1), { side: "w", pos: 0.75 });
  assert.equal(clampOpeningPos(0, 1, 4), 0.125);
  assert.equal(clampOpeningPos(0.2, 3, 2), 0.5);
});

test("nearestEdge: คืนด้านที่ใกล้จุดที่สุด", () => {
  const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.equal(nearestEdge(sq, 5, 0.2), 0);
  assert.equal(nearestEdge(sq, 9.8, 5), 1);
  assert.equal(nearestEdge(sq, 0.1, 7), 3);
});

test("toLayout → fromLayout: ไปกลับได้ค่าเดิม และขอบอาคารเต็มแผ่นเก็บเป็น null", () => {
  const rows: LayoutRows = {
    rooms: [{ id: 7, x: 0.25, y: 0.2, w: 0.5, h: 0.4, label: "ห้อง Server", kind: "room", accent: "server", assignable: false, usage: "server", cutCorner: "ne", cutW: 0.3, cutH: 0.5, openings: [{ side: "s", pos: 0.5, type: "glass", width: 3 }] }],
    partitions: [{ x1: 0.5, y1: 0, x2: 0.5, y2: 0.5 }], outline: [[0, 0], [1, 0], [1, 0.5], [0, 1]], bgOpacity: 0.4,
  };
  assert.deepEqual(fromLayout(toLayout(rows, 26, 15), 26, 15), rows);
  const full = toLayout({ ...rows, outline: null }, 26, 15);
  assert.equal(fromLayout({ ...full, outline: [[0, 0], [26, 0], [26, 15], [0, 15]] }, 26, 15).outline, null);
  assert.equal(toLayout({ ...rows, rooms: [{ ...rows.rooms[0], cutCorner: "xx" }] }, 26, 15).rooms[0].cut, null);
});
