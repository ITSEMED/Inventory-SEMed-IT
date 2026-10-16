import { test } from "node:test";
import assert from "node:assert/strict";
import { BANGCHAK, BANGCHAK_PIECES, bangchakSolids, pieceAt, pieceCenter, pieceSize } from "./bangchak-pieces.pure";
import { BANGCHAK_DOORS, BANGCHAK_PEOPLE } from "./scene/bangchak";
import { CAMPUS_PROP_BY_TYPE, normalizeCampusProp } from "./campus-props.pure";
import { walkObstacles } from "./campus-walk.pure";

const shops = BANGCHAK_PIECES.filter((p) => !p.empty && p.side !== 0);

test("ชิ้นร้านของปั๊ม: ช่วง z ต่อกันพอดีทั้งแถวชั้นเดียวและอาคารขาว ไม่มีช่องโหว่หรือทับกัน", () => {
  for (const side of [-1, 1] as const) {
    const list = shops.filter((p) => p.side === side).sort((a, b) => a.z0 - b.z0);
    for (let i = 1; i < list.length; i++) assert.equal(list[i].z0, list[i - 1].z1, `${list[i - 1].type} → ${list[i].type}`);
  }
  assert.equal(shops.filter((p) => p.side === -1)[0].z0, BANGCHAK.shops[0].z0);
  assert.equal(Math.max(...shops.filter((p) => p.side === 1).map((p) => p.z1)), BANGCHAK.annex.z1);
});

test("ชิ้นร้านวางกลับที่เดิมได้: กึ่งกลางอยู่บนตาราง 0.5 ม. และกรอบครอบช่วงร้าน", () => {
  for (const p of BANGCHAK_PIECES) {
    const [cx, cz] = pieceCenter(p), [w, d] = pieceSize(p);
    assert.ok(Number.isInteger(cx * 2) && Number.isInteger(cz * 2), p.type);
    assert.ok(cx - w / 2 <= p.x0 + 1e-6 && cx + w / 2 >= p.x1 - 1e-6, p.type);
    assert.ok(cz - d / 2 <= p.z0 + 1e-6 && cz + d / 2 >= p.z1 - 1e-6, p.type);
    const def = CAMPUS_PROP_BY_TYPE[p.type]; assert.ok(def, p.type);
    // ตำแหน่งเดิมเมื่อปั๊มอยู่ที่ x 1 z −413.5 (ตำแหน่งแนะนำ) ผ่านการปัดค่าโดยไม่เปลี่ยน
    const n = normalizeCampusProp({ type: p.type, x: 1 + cx, z: -413.5 + cz, rotation: 0, w: def.w, d: def.d });
    assert.deepEqual([n?.x, n?.z, n?.w, n?.d], [1 + cx, -413.5 + cz, def.w, def.d], p.type);
  }
});

test("ประตู ลูกค้า และพนักงานในร้านทุกคนอยู่ในชิ้นร้านชิ้นใดชิ้นหนึ่ง (ไม่หายไปตอนแยกชิ้น)", () => {
  for (const d of BANGCHAK_DOORS) assert.ok(pieceAt(d.x, d.z), `ประตู ${d.kind}`);
  for (const v of BANGCHAK_PEOPLE.visits) assert.ok(pieceAt(v.door[0], v.door[1]), `ลูกค้า ${v.door}`);
  for (const s of BANGCHAK_PEOPLE.staff) assert.ok(pieceAt(s.route[0][0], s.route[0][1]), `พนักงาน ${s.route[0]}`);
  // ประตูของร้านอยู่ในชิ้นของร้านนั้นจริง (ชนิดประตูตรงกับชนิดชิ้น)
  const kindOf: Record<string, string> = { lemon: "bc-lemon", kfc: "bc-kfc", loan: "bc-loan", jaedang: "bc-jaedang", gateaux: "bc-gateaux", inthanin: "bc-inthanin", siam: "bc-siam", laundry: "bc-laundry", barber: "bc-barber", yoguruto: "bc-yoguruto", coin: "bc-coin", amazon: "bc-amazon" };
  for (const d of BANGCHAK_DOORS) assert.equal(pieceAt(d.x, d.z)?.type, kindOf[d.kind], d.kind);
});

test("ของแข็งของชิ้นร้าน: ตัวร้านกันทาง ทางเดินและช่องจอดหน้าร้านเดินผ่านได้ · ห้องว่างตามขนาดที่ตั้ง", () => {
  const [cx, cz] = pieceCenter(BANGCHAK_PIECES.find((p) => p.type === "bc-kfc")!);
  const kfc = { type: "bc-kfc", x: 0, z: 0, rotation: 0, w: 19, d: 22 }, boxes = walkObstacles([kfc], 0);
  const blocked = (px: number, pz: number) => boxes.some((b) => Math.abs(px - cx - b.x) <= b.hw && Math.abs(pz - cz - b.z) <= b.hd);
  assert.ok(blocked(-14, -69), "ในร้าน"); assert.ok(!blocked(-7.5, -69), "ทางเดิน"); assert.ok(!blocked(-3.5, -69), "ช่องจอด");
  // ห้องว่าง: ตัวร้านแนวเดียวกับร้านจริง (แถว x −20…−9 · อาคารขาว 13…19.4 ในพิกัดปั๊ม) ยาวเท่าหน้ากว้างที่ตั้ง
  const near = (got: number[][] | null, want: number[][]) => { assert.equal(got?.length, want.length); got!.forEach((g, i) => g.forEach((v, j) => assert.ok(Math.abs(v - want[i][j]) < 1e-6, `${g} ≠ ${want[i]}`))); };
  near(bangchakSolids("bc-shop-empty", 19, 8), [[-4, 0, 11, 8]]);
  near(bangchakSolids("bc-annex-empty", 14.2, 12), [[3.7, 0, 6.4, 12]]);
  assert.equal(bangchakSolids("bc-sails", 23, 55)?.length, 0);
  assert.equal(bangchakSolids("lawn", 1, 1), null);
});
