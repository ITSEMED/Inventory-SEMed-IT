import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMPUS_PROP_CATALOG, latLngToCampus, newCampusProp, normalizeCampusProp, parkingBays } from "./campus-props.pure";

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
