import { test } from "node:test";
import assert from "node:assert/strict";
import { clampPropScale, PROP_BUILDERS, PROP_CATALOG, PROP_GROUPS, propFootprint, snapPropPos, type PropKit } from "./props.pure";
import { PLATE_D, PLATE_W } from "./floor-walk.pure";

/** กรอบของชิ้นงานที่ builder วาดจริง */
function bounds(type: string) {
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity, parts: 0 };
  const grow = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    b.x0 = Math.min(b.x0, x0); b.x1 = Math.max(b.x1, x1); b.y0 = Math.min(b.y0, y0); b.y1 = Math.max(b.y1, y1); b.z0 = Math.min(b.z0, z0); b.z1 = Math.max(b.z1, z1); b.parts += 1;
  };
  const kit: PropKit = {
    box: (w, h, d, x, y0, z) => grow(x - w / 2, x + w / 2, y0, y0 + h, z - d / 2, z + d / 2),
    cyl: (r, h, x, y0, z, _m, rTop = r, axis = "y") => {
      const R = Math.max(r, rTop);
      if (axis === "y") grow(x - R, x + R, y0, y0 + h, z - R, z + R);
      else if (axis === "x") grow(x - h / 2, x + h / 2, y0 - R, y0 + R, z - R, z + R);
      else grow(x - R, x + R, y0 - R, y0 + R, z - h / 2, z + h / 2);
    },
  };
  PROP_BUILDERS[type](kit);
  return b;
}

test("คลังของวาง: ทุกชนิดมีตัวปั้น ชนิดไม่ซ้ำ และอยู่ในหมวดที่มีจริง", () => {
  const types = PROP_CATALOG.map((p) => p.type);
  assert.equal(new Set(types).size, types.length);
  assert.deepEqual(Object.keys(PROP_BUILDERS).sort(), [...types].sort());
  for (const p of PROP_CATALOG) assert.ok(PROP_GROUPS.some((g) => g.key === p.group), p.type);
});

test("คลังของวาง: ชิ้นงานที่ปั้นไม่ล้นกรอบ w × d × h และไม่จมพื้น", () => {
  const tol = 0.04;
  for (const p of PROP_CATALOG) {
    const b = bounds(p.type);
    assert.ok(b.parts > 0, p.type);
    assert.ok(b.y0 >= -0.001, `${p.type} จมพื้น ${b.y0}`);
    assert.ok(b.x0 >= -p.w / 2 - tol && b.x1 <= p.w / 2 + tol, `${p.type} กว้าง ${b.x0}..${b.x1} เกิน ${p.w}`);
    assert.ok(b.z0 >= -p.d / 2 - tol && b.z1 <= p.d / 2 + tol, `${p.type} ลึก ${b.z0}..${b.z1} เกิน ${p.d}`);
    assert.ok(b.y1 <= p.h + tol, `${p.type} สูง ${b.y1} เกิน ${p.h}`);
    assert.ok(b.y1 >= p.h * 0.7, `${p.type} เตี้ยกว่ากรอบมาก ${b.y1} / ${p.h}`);
  }
});

test("propFootprint: หมุน 90 องศาสลับกว้างกับลึก และขยายตาม scale", () => {
  const a = propFootprint({ x: 0.5, y: 0.5, type: "bed", rotation: 0, scale: 1 })!, b = propFootprint({ x: 0.5, y: 0.5, type: "bed", rotation: 90, scale: 2 })!;
  assert.ok(Math.abs(a.w * PLATE_W - 0.9) < 1e-9 && Math.abs(a.h * PLATE_D - 1.9) < 1e-9);
  assert.ok(Math.abs(b.w * PLATE_W - 3.8) < 1e-9 && Math.abs(b.h * PLATE_D - 1.8) < 1e-9);
  assert.ok(Math.abs(a.x + a.w / 2 - 0.5) < 1e-9);
  assert.equal(propFootprint({ x: 0, y: 0, type: "ไม่มี", rotation: 0, scale: 1 }), null);
});

test("clampPropScale / snapPropPos", () => {
  assert.equal(clampPropScale(0.1), 0.5); assert.equal(clampPropScale(9), 2); assert.equal(clampPropScale(1.234), 1.25);
  const [x, y] = snapPropPos(0.5031, 0.5031);
  assert.ok(Math.abs((x * PLATE_W) / 0.25 - Math.round((x * PLATE_W) / 0.25)) < 1e-9 && Math.abs((y * PLATE_D) / 0.25 - Math.round((y * PLATE_D) / 0.25)) < 1e-9);
});
