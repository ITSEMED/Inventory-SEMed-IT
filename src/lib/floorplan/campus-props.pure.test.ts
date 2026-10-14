import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMPUS_PROP_CATALOG, fillDefault, latLngToCampus, newCampusProp, normalizeCampusProp, parkingBayFilled, parkingBays, pickCampusProp, campusDragsDirect } from "./campus-props.pure";

test("คลังของวางระดับแคมปัส: ชนิดไม่ซ้ำ และขนาดตั้งต้นผ่านการปัดค่าโดยไม่เปลี่ยน", () => {
  const types = CAMPUS_PROP_CATALOG.map((p) => p.type);
  assert.equal(new Set(types).size, types.length);
  for (const def of CAMPUS_PROP_CATALOG) {
    const p = newCampusProp(def.type, 3.2, -7.74)!;
    assert.deepEqual([p.x, p.z, p.rotation, p.w, p.d], [3, -7.5, 0, def.w, def.d], def.type);
  }
  assert.equal(newCampusProp("ไม่มี", 0, 0), null);
});

test("normalizeCampusProp: ปัดตำแหน่ง 0.5 ม. มุมทีละ 15° และขนาดตามชนิด", () => {
  const wall = normalizeCampusProp({ type: "wall", x: 10.26, z: -3.1, rotation: 100, w: 500, d: 9 })!;
  assert.deepEqual(wall, { type: "wall", x: 10.5, z: -3, rotation: 105, w: 160, d: 0.3, h: null }, "กำแพงปรับได้แต่ความยาว ความหนาคงที่");
  assert.equal(normalizeCampusProp({ type: "parking", x: 0, z: 0, rotation: -15, w: 0.2, d: 12.3 })!.rotation, 345);
  assert.deepEqual([normalizeCampusProp({ type: "parking", x: 0, z: 0, rotation: 0, w: 0.2, d: 12.3 })!.w, normalizeCampusProp({ type: "parking", x: 0, z: 0, rotation: 0, w: 0.2, d: 12.3 })!.d], [1, 12.5]);
  assert.deepEqual([normalizeCampusProp({ type: "tree", x: 9999, z: 0, rotation: 0, w: 99, d: 99 })!.x, normalizeCampusProp({ type: "tree", x: 0, z: 0, rotation: 0, w: 99, d: 99 })!.w], [260, 4.6], "ต้นไม้ขนาดตายตัว และตำแหน่งไม่หลุดระยะแคมปัส");
  assert.equal(normalizeCampusProp({ type: "wall", x: Number.NaN, z: 0, rotation: 0, w: 1, d: 1 }), null);
});

test("parkingBays: ช่องละ 2.6 ม. · ลานที่ลึกไม่ถึง 10 ม. จอดฝั่งเดียว", () => {
  assert.deepEqual(parkingBays(26, 18), { perRow: 9, rows: 2 });
  assert.deepEqual(parkingBays(26, 8), { perRow: 9, rows: 1 });
  assert.deepEqual(parkingBays(2, 18), { perRow: 0, rows: 2 });
});

test("latLngToCampus: อาคาร 115 อยู่ที่จุดกำเนิด · อาคาร 111 ตรงกับตำแหน่งที่ฉากใช้ · อาคารต่อเติมอยู่เหนือ 111", () => {
  assert.ok(latLngToCampus(13.981168, 100.639696).every((v) => Math.abs(v) < 1e-6));
  const b111 = latLngToCampus(13.98137, 100.640032), annex = latLngToCampus(13.981579797025635, 100.64004395933112);
  assert.ok(Math.abs(b111[0] - 36) < 1 && Math.abs(b111[1] + 22) < 1, `111 ได้ ${b111}`);
  assert.ok(Math.abs(annex[0] - 37.6) < 1 && Math.abs(annex[1] + 45.5) < 1, `อาคารต่อเติมได้ ${annex}`);
});

test("pickCampusProp: ของที่ตั้งบนพื้นชนะพื้นราบ · พื้นผืนเล็กชนะผืนใหญ่ · กดซ้ำเลื่อนไปชิ้นถัดไป", () => {
  const paved = { id: 1, type: "paved", w: 7, d: 24 }, lawn = { id: 2, type: "lawn", w: 40, d: 40 }, car = { id: 3, type: "mustang", w: 4.7, d: 1.95 }, lamp = { id: 4, type: "lamp", w: 2.4, d: 0.6 };
  assert.equal(pickCampusProp([], null, false), null);
  // แนวเล็งเจอกล่องของลานก่อนตัวรถ — ต้องได้รถ
  assert.equal(pickCampusProp([paved, car], null, false), 3);
  assert.equal(pickCampusProp([lawn, paved], null, false), 1);
  // ของที่ตั้งบนพื้นด้วยกัน: ชิ้นที่ใกล้กล้องชนะ
  assert.equal(pickCampusProp([lamp, paved, car, lawn], null, false), 4);
  // กดซ้ำที่จุดเดิม: เสาไฟ → รถ → ลาน → สนาม → วนกลับเสาไฟ
  assert.equal(pickCampusProp([lamp, paved, car, lawn], 4, true), 3);
  assert.equal(pickCampusProp([lamp, paved, car, lawn], 3, true), 1);
  assert.equal(pickCampusProp([lamp, paved, car, lawn], 1, true), 2);
  assert.equal(pickCampusProp([lamp, paved, car, lawn], 2, true), 4);
  // กดที่จุดใหม่ ไม่เลื่อน แม้ชิ้นที่เลือกอยู่จะอยู่ใต้เคอร์เซอร์
  assert.equal(pickCampusProp([paved, car], 3, false), 3);
  // ชิ้นที่เลือกอยู่ไม่ได้อยู่ใต้เคอร์เซอร์ = เริ่มจากชิ้นแรก
  assert.equal(pickCampusProp([paved, car], 99, true), 3);
});

test("campusDragsDirect: ลากได้เลยเฉพาะของที่ตั้งบนพื้นและยาวไม่เกิน 8 ม.", () => {
  assert.equal(campusDragsDirect({ type: "mustang", w: 4.7, d: 1.95 }), true);
  assert.equal(campusDragsDirect({ type: "lamp", w: 2.4, d: 0.6 }), true);
  assert.equal(campusDragsDirect({ type: "paved", w: 7, d: 24 }), false);
  assert.equal(campusDragsDirect({ type: "walkway", w: 2, d: 4 }), false);
  assert.equal(campusDragsDirect({ type: "wall", w: 12, d: 0.3 }), false);
  assert.equal(campusDragsDirect({ type: "wall", w: 6, d: 0.3 }), true);
});

test("ลานจอดรถ: จำนวนรถตามสัดส่วนที่ตั้ง · เพิ่มสัดส่วนแล้วช่องเดิมยังมีรถ · ค่าปัดทีละ 5% และใช้กับลานจอดเท่านั้น", () => {
  const count = (f: number | null) => { let n = 0; for (let r = 0; r < 2; r++) for (let i = 0; i < 40; i++) if (parkingBayFilled(12, i, r, f)) n++; return n; };
  assert.equal(count(0), 0);
  assert.equal(count(1), 80);
  assert.ok(Math.abs(count(0.5) - 40) <= 10);
  assert.ok(Math.abs(count(null) - 60) <= 10);   // ค่าตั้งต้น 75%
  for (let i = 0; i < 40; i++) if (parkingBayFilled(12, i, 0, 0.3)) assert.equal(parkingBayFilled(12, i, 0, 0.6), true);
  const p = normalizeCampusProp({ type: "parking", x: 0, z: 0, rotation: 0, w: 26, d: 18, fill: 0.43 })!;
  assert.equal(p.fill, 0.45);
  assert.equal(normalizeCampusProp({ type: "parking", x: 0, z: 0, rotation: 0, w: 26, d: 18, fill: 3 })!.fill, 1);
  assert.equal(normalizeCampusProp({ type: "lotempty", x: 0, z: 0, rotation: 0, w: 26, d: 18, fill: 0.5 })!.fill, null);
  // ป่า: ความหนาแน่นปัดทีละ 5% เหมือนลานจอด · ไม่ใส่ = null (ค่าตั้งต้น 100%)
  assert.equal(normalizeCampusProp({ type: "forest", x: 0, z: 0, rotation: 0, w: 30, d: 20, fill: 0.62 })!.fill, 0.6);
  assert.equal((normalizeCampusProp({ type: "forest", x: 0, z: 0, rotation: 0, w: 30, d: 20 }) as { fill?: number | null }).fill, null);
  assert.equal(fillDefault("forest"), 1); assert.equal(fillDefault("parking"), 0.75);
});
