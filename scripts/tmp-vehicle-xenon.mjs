// ชั่วคราว (ไม่เข้า git): ปั้นกระบะตู้ทึบ TATA Xenon → public/models/floorplan/tata-xenon-box.glb · รันแบบเดียวกับ tmp-vehicle-convert.mjs (โฟลเดอร์ที่ติดตั้ง @gltf-transform/cli@4) · ลบเมื่อทำรถบริษัทครบ
// ปั้นกระบะตู้ทึบ TATA Xenon Single Cab (รถบริษัท) จากรูปถ่าย → .glb ชิ้นสีเดียวตามชื่อวัสดุ
// แกน: ยาวตาม z หน้ารถ +z · กลางรถที่ x = 0 · พื้น y = 0 (ธรรมเนียมเดียวกับไฟล์รถที่ campus-models.ts หมุนเอง)
import { Document, NodeIO } from "@gltf-transform/core";
import { pathToFileURL } from "node:url";
const R = "c:/Users/IT/Documents/GitHub/Inventory-SEMed-IT/node_modules/three/";
const THREE = await import(pathToFileURL(R + "build/three.module.js").href);
const { RoundedBoxGeometry } = await import(pathToFileURL(R + "examples/jsm/geometries/RoundedBoxGeometry.js").href);
const { mergeGeometries } = await import(pathToFileURL(R + "examples/jsm/utils/BufferGeometryUtils.js").href);

const parts = new Map();
const add = (mat, g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute("uv"); if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(g); };
/** กล่อง: กว้าง x สูง y ยาว z · ตำแหน่ง = กลางกล่อง · r = รัศมีมุมมน */
const box = (mat, w, h, l, x, y, z, r = 0) => add(mat, (r ? new RoundedBoxGeometry(w, h, l, 2, r) : new THREE.BoxGeometry(w, h, l)).translate(x, y, z));
/** รูปทรงด้านข้าง (จุด [z, y]) ยื่นตามแกน x กว้าง w กลางที่ x0 */
function profile(mat, pts, w, x0 = 0, bevel = 0.03, holes = []) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  for (const h of holes) s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  // Shape อยู่บนระนาบ xy (x = z ของรถ) ยื่นตาม z → หมุนให้ยื่นตาม x
  g.translate(0, 0, -(w - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.translate(x0, 0, 0);
  // rotateY(−90°): x เดิม (z ของรถ) → z · แกนยื่น → −x (สมมาตรรอบกลางอยู่แล้ว) — ไม่กลับด้าน ทิศของหน้าเลยไม่พลิก
  g.computeVertexNormals();
  add(mat, g);
}
/** แผ่นบางตามรูปด้านข้าง (กระจกข้าง แถบ) ที่ตำแหน่ง x */
const panel = (mat, pts, x, t = 0.012) => profile(mat, pts, t, x, 0);

// ── ขนาดหลัก (TATA Xenon Single Cab + ตู้ทึบ CarryBoy) ──
const TW = 0.79, WR = 0.365, WW = 0.24, FA = 1.72, RA = -1.43; // ล้อ: ระยะครึ่งฐานล้อ รัศมี ความกว้าง เพลาหน้า เพลาหลัง
const CW = 1.78; // ความกว้างแค็บ
// ── ล้อ: ยาง ล้อกระทะเหล็ก ดุม ──
for (const z of [FA, RA]) for (const s of [-1, 1]) {
  add("tire", new THREE.CylinderGeometry(WR, WR, WW, 22).rotateZ(Math.PI / 2).translate(s * TW, WR, z));
  add("rim", new THREE.CylinderGeometry(WR * 0.62, WR * 0.62, WW + 0.012, 18).rotateZ(Math.PI / 2).translate(s * TW, WR, z));
  add("silver", new THREE.CylinderGeometry(WR * 0.2, WR * 0.2, WW + 0.03, 10).rotateZ(Math.PI / 2).translate(s * TW, WR, z));
}
// ── แชสซี / ใต้ท้อง ──
box("trim", 0.9, 0.18, 4.6, 0, 0.5, -0.2);
box("trim", 1.5, 0.12, 0.25, 0, 0.55, RA); box("trim", 1.4, 0.12, 0.25, 0, 0.55, FA);

// ── แค็บ: รูปทรงด้านข้าง (z, y) — ฝากระโปรงยาว กระจกหน้าลาด หลังคาเรียบ ตอนเดียว ── ซุ้มล้อหน้าตัดเป็นโค้ง
const arch = (cz, r, n = 10) => { const a = []; for (let i = 0; i <= n; i++) { const t = Math.PI - (i / n) * Math.PI; a.push([cz + Math.cos(t) * r, WR + Math.sin(t) * r]); } return a; };
const CAB = [
  [-0.02, 0.62], [FA - 0.47, 0.62], ...arch(FA, 0.47), [2.5, 0.62], [2.56, 0.78], [2.56, 0.98], [2.47, 1.08],
  [1.42, 1.2], [0.86, 1.8], [0.78, 1.83], [-0.02, 1.84],
];
profile("paint", CAB, CW, 0, 0.04);
// กระจกหน้า: แผ่นบางวางทับแนวลาดของแค็บ ยื่นออกตามทิศตั้งฉากของแนวลาด
{
  const n = [0.6 / 0.82, 0.56 / 0.82], o = 0.062; // ผิวแค็บนูนออกจากเส้นรูปทรงเท่าขอบมน (0.04)
  profile("glass", [[1.38 + n[0] * 0.03, 1.24 + n[1] * 0.03], [0.9 + n[0] * 0.03, 1.76 + n[1] * 0.03], [0.9 + n[0] * o, 1.76 + n[1] * o], [1.38 + n[0] * o, 1.24 + n[1] * o]], CW - 0.18, 0, 0);
}
for (const s of [-1, 1]) {
  panel("glass", [[0.12, 1.24], [1.3, 1.24], [0.84, 1.74], [0.12, 1.74]], s * (CW / 2 + 0.043));
  panel("trim", [[0.1, 1.2], [1.34, 1.2], [1.34, 1.24], [0.1, 1.24]], s * (CW / 2 + 0.044)); // ขอบล่างกระจกสีดำ
  box("trim", 0.06, 0.16, 0.2, s * (CW / 2 + 0.07), 1.3, 1.25, 0.02); // กระจกมองข้าง
  box("trim", 0.1, 0.03, 0.03, s * (CW / 2 + 0.03), 1.3, 1.2);
  box("silver", 0.01, 0.025, 0.14, s * (CW / 2 + 0.046), 1.08, 0.55); // มือจับประตู
  panel("trim", [[0.06, 0.66], [1.18, 0.66], [1.18, 1.18], [1.16, 1.18], [1.16, 0.68], [0.06, 0.68]], s * (CW / 2 + 0.042), 0.004); // ร่องประตู (ล่าง+หน้า)
}
// หน้ารถ: กันชนดำ กระจังดำกรอบโครเมียม ไฟหน้า ไฟตัดหมอก
box("trim", 1.84, 0.34, 0.2, 0, 0.6, 2.53, 0.05);
box("trim", 0.98, 0.2, 0.04, 0, 0.88, 2.615, 0.015); box("chrome", 1.02, 0.03, 0.05, 0, 0.99, 2.62); box("chrome", 0.16, 0.12, 0.05, 0, 0.88, 2.635, 0.015);
for (const s of [-1, 1]) { box("lamp", 0.32, 0.13, 0.06, s * 0.66, 0.9, 2.6, 0.02); box("lamp", 0.1, 0.06, 0.02, s * 0.7, 0.56, 2.63); box("amber", 0.04, 0.05, 0.12, s * 0.915, 0.9, 2.42); }
box("paint", 0.6, 0.12, 0.04, 0, 0.42, 2.6); // ป้ายทะเบียนหน้า (ขาว)

// ── สปอยเลอร์บนหลังคาแค็บ (ทรงโค้งขึ้นไปชนหน้าตู้) ──
{
  const pts = [[0.72, 1.84]]; for (let i = 1; i <= 8; i++) { const t = i / 8; pts.push([0.72 - 0.76 * t, 1.84 + 0.8 * Math.sin((t * Math.PI) / 2)]); }
  pts.push([-0.04, 1.84]);
  profile("paint", pts, CW - 0.12, 0, 0.05);
}

// ── ตู้ทึบ: ตัวตู้ขาว โครงอะลูมิเนียมตามขอบ บานยกด้านข้าง ประตูหลังสองบาน แถบสะท้อนแสงส้มที่มุม ──
const BX0 = -0.06, BX1 = -2.66, BL = BX0 - BX1, BZ = (BX0 + BX1) / 2, BW = 1.98, BY0 = 0.66, BY1 = 2.66, BH = BY1 - BY0, BY = (BY0 + BY1) / 2;
box("paint", BW, BH, BL, 0, BY, BZ, 0.03);
const fr = 0.05;
for (const sx of [-1, 1]) for (const sy of [BY0, BY1]) box("silver", fr, fr, BL + 0.02, sx * BW / 2, sy, BZ);                 // ขอบยาว
for (const sx of [-1, 1]) for (const z of [BX0, BX1]) box("silver", fr, BH + 0.02, fr, sx * BW / 2, BY, z);                    // เสามุม
for (const sy of [BY0, BY1]) for (const z of [BX0, BX1]) box("silver", BW + 0.02, fr, fr, 0, sy, z);                           // ขอบขวาง
for (const sx of [-1, 1]) {
  const x = sx * (BW / 2 + 0.006);
  box("silver", 0.02, 0.04, BL - 0.2, x, BY0 + 0.62, BZ);                                                                      // แนวบานยก
  box("silver", 0.02, BH - 0.7, 0.04, x, BY0 + 0.62 + (BH - 0.7) / 2, BX1 + 0.12); box("silver", 0.02, BH - 0.7, 0.04, x, BY0 + 0.62 + (BH - 0.7) / 2, BX0 - 0.12);
  box("silver", 0.03, 0.05, 0.3, x, BY0 + 1.0, BZ);                                                                            // มือจับบานยก
  // แถบสะท้อนแสงส้มรูปตัว L ที่สี่มุมด้านข้าง
  for (const [z, zs] of [[BX0 - 0.12, -1], [BX1 + 0.12, 1]]) for (const [y, ys] of [[BY1 - 0.1, -1], [BY0 + 0.75, 1]]) {
    box("amber", 0.012, 0.05, 0.32, x, y, z + zs * 0.16); box("amber", 0.012, 0.3, 0.05, x, y + ys * 0.15, z);
  }
  box("trim", 0.05, 0.08, 1.9, sx * 0.9, 0.62, -1.55);                                                                         // คานใต้ตู้ด้านข้าง
}
// ท้ายตู้: ประตูสองบาน บานพับ มือจับ ไฟท้ายใต้ตู้ กันชนหลัง บันไดเหยียบ
box("silver", 0.04, BH - 0.1, 0.02, 0, BY, BX1 - 0.006);
for (const s of [-1, 1]) { box("silver", 0.04, 0.24, 0.02, s * 0.25, BY - 0.1, BX1 - 0.012); for (const y of [BY0 + 0.4, BY1 - 0.4]) box("silver", 0.08, 0.04, 0.02, s * 0.93, y, BX1 - 0.012); }
for (const s of [-1, 1]) { box("tail", 0.26, 0.12, 0.06, s * 0.72, 0.58, BX1 + 0.02, 0.02); box("amber", 0.08, 0.12, 0.062, s * 0.54, 0.58, BX1 + 0.02); }
box("silver", 1.7, 0.05, 0.36, 0, 0.42, BX1 - 0.1); box("trim", 1.8, 0.12, 0.08, 0, 0.5, BX1 + 0.08);
box("trim", 0.32, 0.36, 0.02, 0.62, 0.42, RA - 0.45); box("trim", 0.32, 0.36, 0.02, -0.62, 0.42, RA - 0.45);                  // บังโคลน

// ── เขียนไฟล์ ──
const COLORS = { paint: [0.95, 0.95, 0.94], glass: [0.06, 0.08, 0.1], lamp: [0.85, 0.87, 0.9], tail: [0.7, 0.08, 0.06], amber: [0.95, 0.6, 0.1], trim: [0.07, 0.07, 0.08], tire: [0.05, 0.05, 0.05], rim: [0.7, 0.71, 0.73], chrome: [0.85, 0.85, 0.85], silver: [0.72, 0.73, 0.75] };
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene("Scene"), root = doc.createNode("xenon"); scene.addChild(root);
let tris = 0;
for (const [mat, list] of parts) {
  const g = mergeGeometries(list.map((x) => { const c = x.clone(); for (const k of Object.keys(c.attributes)) if (k !== "position" && k !== "normal") c.deleteAttribute(k); return c; }));
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.attributes.position.array)).setBuffer(buf))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.attributes.normal.array)).setBuffer(buf))
    .setMaterial(doc.createMaterial(mat).setBaseColorFactor([...COLORS[mat], 1]).setRoughnessFactor(0.6).setMetallicFactor(0));
  root.addChild(doc.createNode(mat).setMesh(doc.createMesh(mat).addPrimitive(prim)));
  tris += g.attributes.position.count / 3;
}
await new NodeIO().write(process.argv[2] ?? "xenon.glb", doc);
console.log("tris", tris);
