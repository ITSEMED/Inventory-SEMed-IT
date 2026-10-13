import { test } from "node:test";
import assert from "node:assert/strict";
import { B111, campusPositions, campusSkin, outline111, to111Merged, coverage, duplicateAssetIds, registryFloor, roomFloorKindOf, roomNoVisitOf } from "./floor-view.pure";

const BUILDINGS = [
  { code: "111", floors: [{ floorNo: 1 }, { floorNo: 2 }] },
  { code: "115", floors: [{ floorNo: 1 }, { floorNo: 2 }, { floorNo: 3 }] },
  { code: "HOSPITAL", floors: [{ floorNo: 1 }] },
];

test("coverage: เครื่องที่ปักซ้ำนับครั้งเดียว และหมวดเรียงตามลำดับของหน้า", () => {
  const devices = [{ id: 1, categoryCode: "11" }, { id: 2, categoryCode: "11" }, { id: 3, categoryCode: "06" }, { id: 4, categoryCode: "13" }];
  const c = coverage(devices, [1, 3, 3]);
  assert.deepEqual(c.rows.map((r) => r.code), ["11", "12", "13", "10", "06"]);
  assert.deepEqual(c.rows.find((r) => r.code === "11"), { code: "11", placed: 1, total: 2 });
  assert.deepEqual(c.rows.find((r) => r.code === "06"), { code: "06", placed: 1, total: 1 });
  assert.equal(c.placed, 2);
  assert.equal(c.total, 4);
});

test("duplicateAssetIds: คืนเฉพาะเครื่องที่มีหมุดมากกว่าหนึ่งจุด", () => {
  assert.deepEqual([...duplicateAssetIds([{ assetId: 5 }, { assetId: 6 }, { assetId: 5 }])], [5]);
  assert.equal(duplicateAssetIds([{ assetId: 1 }]).size, 0);
});

test("registryFloor: อ่านอาคารและชั้นจากที่ตั้งของทะเบียน", () => {
  assert.deepEqual(registryFloor("อาคาร 115 ชั้น 3", BUILDINGS), { b: 1, f: 2 });
  assert.deepEqual(registryFloor("ห้องเซิร์ฟเวอร์ อาคาร 115", BUILDINGS), { b: 1, f: -1 });
  assert.deepEqual(registryFloor("อาคาร 115 ชั้น 5", BUILDINGS), { b: 1, f: -1 }, "ชั้นที่ยังไม่มีในระบบ");
  assert.equal(registryFloor("อาคาร 999 ชั้น 1", BUILDINGS), null);
  assert.equal(registryFloor("หน้างาน", BUILDINGS), null);
  assert.equal(registryFloor(null, BUILDINGS), null);
});

test("campusPositions: อาคารที่ไม่รู้จักไม่ซ้อนกับอาคารอื่น", () => {
  const pos = campusPositions(["111", "115", "X1", "X2"]);
  assert.equal(new Set(pos.map((p) => p.join())).size, 4);
  assert.ok(Math.abs(pos[2][0] - pos[3][0]) >= 26, "ห่างกันอย่างน้อยความกว้างแผ่นชั้น");
});

test("ประเภทการใช้งานที่ตั้งเองมาก่อนชื่อห้อง · ยังไม่ตั้ง = เดาจากชื่อ", () => {
  assert.equal(roomFloorKindOf("ห้องประชุมใหญ่", null), "meeting");
  assert.equal(roomFloorKindOf("ห้องประชุมใหญ่", "lab"), "lab");
  assert.equal(roomFloorKindOf("ห้อง Server", "office"), null, "ตั้งเป็นสำนักงาน = พื้นปกติ แม้ชื่อจะมีคำว่า Server");
  assert.equal(roomNoVisitOf("ห้อง A", "server"), true);
  assert.equal(roomNoVisitOf("ห้องเก็บของ", "meeting"), false);
  assert.equal(roomNoVisitOf("ห้องเก็บของ", null), true);
  assert.equal(roomNoVisitOf("ห้องพักผู้ป่วย", "ward"), true, "ห้องตรวจ/ผู้ป่วยยังดูจากชื่อ");
  assert.equal(roomNoVisitOf("ห้องตรวจ 1", "ward"), false);
});

test("อาคาร 111 รวมส่วนต่อเติม: แผ่นชั้นเดียวครอบสองก้อน ตัวเดิมอยู่ที่เดิมบนพื้นแคมปัส", () => {
  assert.deepEqual(B111.size, [46, 16.25]);
  assert.deepEqual(campusPositions(["111"], [B111.size])[0], [37.375, -30]);
  assert.equal(campusSkin("111", B111.size), "111");
  // ข้อมูลอาคารยังเป็นขนาดเดิม (ยังไม่รวมส่วนต่อเติม) = ตำแหน่งและผิวนอกแบบเดิม
  assert.deepEqual(campusPositions(["111"], [[31, 16]])[0], [37.25, -22.5]);
  assert.deepEqual(campusPositions(["111"])[0], [37.25, -22.5]);
  assert.equal(campusSkin("111", [31, 16]), "111s");
  // แผ่นหมุน -90°: สัดส่วน x → ใต้ (z เพิ่ม) · สัดส่วน y → ตะวันตก (x ลด) — จุดบนผังเดิมต้องตกที่เดิมบนพื้นแคมปัสหลังรวม
  const world = (pos: [number, number], size: readonly [number, number], x: number, y: number) => [pos[0] - (y - 0.5) * size[1], pos[1] + (x - 0.5) * size[0]];
  for (const [x, y] of [[0, 0], [1, 1], [0.31, 0.58], [0.95, 0.1]]) {
    const before = world([37.25, -22.5], [31, 16], x, y), after = world(B111.pos, B111.size, ...to111Merged(x, y));
    assert.ok(Math.abs(before[0] - after[0]) < 1e-9 && Math.abs(before[1] - after[1]) < 1e-9, `(${x}, ${y}) ย้ายจาก ${before} ไป ${after}`);
  }
  // ปลายด้านห้องโถง (x = 0 ของผังเดิม) ติดส่วนต่อเติม ซึ่งอยู่ทางเหนือ
  assert.equal(to111Merged(0, 0)[0], B111.split);
  assert.ok(world(B111.pos, B111.size, 0, 0.5)[1] < world(B111.pos, B111.size, 1, 0.5)[1]);
  const o = outline111();
  assert.equal(o.length, 8);
  assert.ok(o.every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1));
});
