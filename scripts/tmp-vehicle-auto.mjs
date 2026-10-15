// ชั่วคราว (ไม่เข้า git): ตัวแปลงอัตโนมัติของรถทั่วไป → public/models/floorplan/general/*.glb · รันในโฟลเดอร์ที่ติดตั้ง @gltf-transform/cli@4 · ERR=0.05 node tmp-vehicle-auto.mjs <in> <out> <เป้าสามเหลี่ยม> auto [regex ชื่อวัสดุสีตัวถัง]
// ตัวแปลงอัตโนมัติสำหรับรถ/มอเตอร์ไซค์/จักรยานทั่วไป (ไม่ต้องเขียนตารางชื่อวัสดุทีละคัน)
// node auto.mjs <in.glb> <out.glb> <target tris> [rot องศา | auto] [paintRegex]
//  - สีต่อสามเหลี่ยม = ลายผิว × baseColorFactor
//  - ตัดภายในห้องโดยสาร/เครื่องยนต์ตามชื่อวัสดุ
//  - กระจก (โปร่งใส) → glass / tail (แดง) / amber (ส้ม) / lamp (สว่าง) · ยาง → tire · ชื่อสีตัวถัง → paint (ผู้เรียกเปลี่ยนสีต่อคันได้)
//  - ที่เหลือจัดกลุ่มสีด้วย k-means เป็น k0..k5 (ใช้สีเดิมของไฟล์)
//  - หมุนให้ยาวตามแกน z หน้ารถหัน +z (หาจากตำแหน่งไฟหน้า/ไฟท้าย) · ลดจำนวนสามเหลี่ยม · normal เรียบ
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { weld, simplify, dedup, prune } from "@gltf-transform/functions";
import { MeshoptSimplifier, MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";
import { writeFileSync } from "node:fs";

const [inp, out, targetArg, rotArg, paintArg] = process.argv.slice(2);
const target = Number(targetArg ?? 3500);
// คำว่า int ต้องไม่ติดตัวอักษรข้างหน้า (ไม่งั้นตรงกับ paint แล้วตัวถังหายทั้งคัน)
const DROP = /(^|[^a-z])int(erior)?([^a-z]|$)|cabin|seat|dash|leather|cuero|tela|silla|tapete|speaker|stitch|costur|engine|floor|steer|speedometer|neishi|carpet|headliner|gauge|cockpit|dial|chass(is)?$|license|plate|placa|nomer|dummy|shadow/i;
const TIRE = /tyre|tire|rubber|luntai|borracha|backtyre|fronttyre/i;
const PAINT = paintArg ? new RegExp(paintArg, "i") : /(^|_|\b)(car)?_?paint|body|primary|livery|silver_altima|^main$|coloured/i;
const GLASS = /glass|window|glss|tianchuang|bolha|transparent|tranparente/i;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const src = await io.read(inp);
const imgs = new Map();
async function img(tex) {
  if (!tex) return null; if (imgs.has(tex)) return imgs.get(tex);
  let r = null;
  try { const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().resize({ width: 512, height: 512, fit: "fill" }).raw().toBuffer({ resolveWithObject: true }); r = { data, w: info.width, h: info.height }; } catch { r = null; }
  imgs.set(tex, r); return r;
}
const sample = (im, u, v) => { u -= Math.floor(u); v -= Math.floor(v); const x = Math.min(im.w - 1, Math.floor(u * im.w)), y = Math.min(im.h - 1, Math.floor(v * im.h)), k = (y * im.w + x) * 4; return [im.data[k], im.data[k + 1], im.data[k + 2], im.data[k + 3]]; };

const tris = []; let minY = Infinity;
for (const node of src.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue; const M = node.getWorldMatrix();
  const tf = (v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];
  for (const prim of mesh.listPrimitives()) {
    if (prim.getMode() !== 4) continue;
    const mat = prim.getMaterial(), name = mat?.getName() ?? "", f = mat?.getBaseColorFactor() ?? [1, 1, 1, 1];
    const blend = mat && mat.getAlphaMode() === "BLEND" && f[3] < 0.85;
    const im = await img(mat?.getBaseColorTexture());
    const nor = prim.getAttribute("NORMAL"), tn = (v) => { const r = [M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]], l = Math.hypot(...r) || 1; return r.map((x) => x / l); };
    const pos = prim.getAttribute("POSITION"), uv = prim.getAttribute("TEXCOORD_0"), idx = prim.getIndices(), n = idx ? idx.getCount() : pos.getCount(), ua = [], ub = [], uc = [];
    for (let t = 0; t + 2 < n; t += 3) {
      const ii = [0, 1, 2].map((k) => (idx ? idx.getScalar(t + k) : t + k)), P = ii.map((i) => tf(pos.getElement(i, [])));
      let col = [255 * f[0], 255 * f[1], 255 * f[2]], a = f[3];
      if (im && uv) { uv.getElement(ii[0], ua); uv.getElement(ii[1], ub); uv.getElement(ii[2], uc); const s = sample(im, (ua[0] + ub[0] + uc[0]) / 3, (ua[1] + ub[1] + uc[1]) / 3); col = [s[0] * f[0], s[1] * f[1], s[2] * f[2]]; a *= s[3] / 255; }
      for (const q of P) minY = Math.min(minY, q[1]);
      const Nn = nor ? ii.map((i) => tn(nor.getElement(i, []))) : null;
      tris.push({ name, col, P, Nn, blend: blend || a < 0.5 });
    }
  }
}
// จัดชิ้น
const fixed = new Map(), rest = [];
const put = (cls, t) => { let a = fixed.get(cls); if (!a) fixed.set(cls, (a = [])); a.push(t); };
for (const t of tris) {
  const c = t.col, red = c[0] > 110 && c[0] > c[1] * 2 && c[0] > c[2] * 2, orange = c[0] > 150 && c[1] > 60 && c[1] < c[0] * 0.75 && c[2] < c[1] * 0.6;
  if (DROP.test(t.name)) continue;
  // DROPMAT = ชื่อวัสดุที่ตัดทิ้งเพิ่ม (แท่นวาง พื้นหญ้า) · CLIPBOX = กรอบพิกัดเดิมของไฟล์ (x0,x1,y0,y1,z0,z1) จุดกลางสามเหลี่ยมนอกกรอบตัดทิ้ง (ชิ้นแปลกที่ยื่นออกมา)
  if (process.env.DROPMAT && new RegExp(process.env.DROPMAT).test(t.name)) continue;
  if (process.env.CLIPBOX) { const b = process.env.CLIPBOX.split(",").map(Number), c3 = [0, 1, 2].map((k) => (t.P[0][k] + t.P[1][k] + t.P[2][k]) / 3); if (c3[0] < b[0] || c3[0] > b[1] || c3[1] < b[2] || c3[1] > b[3] || c3[2] < b[4] || c3[2] > b[5]) continue; }
  if (TIRE.test(t.name)) { put("tire", t); continue; }
  if (t.blend || GLASS.test(t.name)) { put(red || /red|tail|rear_light|weideng|lanterna/i.test(t.name) ? "tail" : orange || /orange|indicat|pisca/i.test(t.name) ? "amber" : /light|lamp|farol|qiandadeng/i.test(t.name) || (lum(c) > 170 && !GLASS.test(t.name)) ? "lamp" : "glass", t); continue; }
  if (/rear_light|taillight|tail_light|weideng|lanterna|brake_light/i.test(t.name) || (red && /light|lamp/i.test(t.name))) { put("tail", t); continue; }
  if (/indicat|pisca|orange/i.test(t.name)) { put("amber", t); continue; }
  if (/head_?light|farol|qiandadeng|light_frost|lights_f|^light$/i.test(t.name)) { put("lamp", t); continue; }
  if (PAINT.test(t.name)) { put("paint", t); continue; }
  rest.push(t);
}
// k-means สีของที่เหลือ (ถ่วงตามจำนวนสามเหลี่ยม) — 6 กลุ่ม
const K = Math.min(6, rest.length);
let cents = []; { const sorted = [...rest].sort((a, b) => lum(a.col) - lum(b.col)); for (let i = 0; i < K; i++) cents.push([...sorted[Math.floor(((i + 0.5) / K) * sorted.length)].col]); }
const asg = new Int32Array(rest.length);
for (let it = 0; it < 12; it++) {
  const sum = cents.map(() => [0, 0, 0, 0]);
  rest.forEach((t, i) => { let b = 0, bd = Infinity; cents.forEach((c, k) => { const d = (t.col[0] - c[0]) ** 2 + (t.col[1] - c[1]) ** 2 + (t.col[2] - c[2]) ** 2; if (d < bd) { bd = d; b = k; } }); asg[i] = b; const s = sum[b]; s[0] += t.col[0]; s[1] += t.col[1]; s[2] += t.col[2]; s[3]++; });
  cents = cents.map((c, k) => (sum[k][3] ? [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]] : c));
}
rest.forEach((t, i) => put(`k${asg[i]}`, t));
const colorOf = (cls, list) => {
  const base = { glass: [0.06, 0.08, 0.1], tire: [0.05, 0.05, 0.05], lamp: [0.85, 0.87, 0.9], tail: [0.7, 0.08, 0.06], amber: [0.95, 0.6, 0.1] }[cls];
  if (base) return base;
  const m = [0, 0, 0]; for (const t of list) for (let k = 0; k < 3; k++) m[k] += t.col[k]; return m.map((v) => Math.min(1, v / list.length / 255));
};

// ทิศ: ยาวตามแกนไหน แล้วหน้ารถอยู่ด้านไหน (ไฟหน้าอยู่หน้า ไฟท้ายอยู่หลัง)
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (const l of fixed.values()) for (const t of l) for (const q of t.P) for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; }
const ext = (k) => hi[k] - lo[k], mid = (k) => (hi[k] + lo[k]) / 2;
const along = ext(0) > ext(2) ? 0 : 2, cen = (cls) => { const l = fixed.get(cls); if (!l?.length) return null; let s = 0; for (const t of l) s += (t.P[0][along] + t.P[1][along] + t.P[2][along]) / 3; return s / l.length - mid(along); };
let rot = Number(rotArg);
if (rotArg === undefined || rotArg === "auto") {
  const front = cen("lamp"), back = cen("tail"); let sign = 1;
  if (front !== null && back !== null) sign = front > back ? 1 : -1; else if (front !== null) sign = front > 0 ? 1 : -1; else if (back !== null) sign = back < 0 ? 1 : -1;
  // ต้องการให้หน้ารถอยู่ทาง +z
  rot = along === 2 ? (sign > 0 ? 0 : 180) : sign > 0 ? 90 : -90;
}
const ra = (rot * Math.PI) / 180, rc = Math.cos(ra), rs = Math.sin(ra), cx = mid(0), cz = mid(2);
// rotateY(θ): x' = x cos + z sin · z' = −x sin + z cos — (1,0,0) หมุน 90° → (0,0,−1) จึงต้องการ −90° เมื่อหน้ารถอยู่ +x
if (along === 0 && (rotArg === undefined || rotArg === "auto")) rot = -rot;
const ra2 = (rot * Math.PI) / 180, c2 = Math.cos(ra2), s2 = Math.sin(ra2);

const extra = [];
if (process.env.CANOPY) {
  const [z0, z1, yr, yt, hw] = process.env.CANOPY.split(",").map(Number);
  const { pathToFileURL } = await import("node:url"), TR = "c:/Users/IT/Documents/GitHub/Inventory-SEMed-IT/node_modules/three/";
  const THREE = await import(pathToFileURL(TR + "build/three.module.js").href);
  const add = (cls, col, g) => { g = g.index ? g.toNonIndexed() : g; const pa = g.attributes.position; for (let i = 0; i < pa.count; i += 3) extra.push({ cls, col, P: [0, 1, 2].map((k) => [pa.getX(i + k), pa.getY(i + k), pa.getZ(i + k)]) }); };
  const profile = (cls, col, pts, w, x0 = 0, bevel = 0) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -(w - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.translate(x0, 0, 0); add(cls, col, g);
  };
  const box = (cls, col, w, h, l, x, y, z) => add(cls, col, new THREE.BoxGeometry(w, h, l).translate(x, y, z));
  const W = [255, 255, 255], G = [15, 20, 26], S = [190, 192, 196], D = [30, 31, 34];
  profile("paint", W, [[z0, yr], [z1, yr], [z1 + 0.02, yt - 0.1], [z1 + 0.16, yt - 0.03], [z0 - 0.08, yt], [z0, yt - 0.06]], hw * 2, 0, 0.04);
  for (const sx of [-1, 1]) profile("glass", G, [[z0 - 0.16, yr + 0.1], [z1 + 0.22, yr + 0.1], [z1 + 0.22, yt - 0.14], [z0 - 0.2, yt - 0.1]], 0.012, sx * (hw + 0.045));
  profile("glass", G, [[z1 - 0.03, yr + 0.08], [z1 - 0.05, yr + 0.08], [z1 - 0.03, yt - 0.12], [z1 - 0.01, yt - 0.12]], hw * 1.6);
  for (const sx of [-1, 1]) { box("rack", S, 0.05, 0.05, Math.abs(z1 - z0) - 0.1, sx * (hw - 0.24), yt + 0.12, (z0 + z1) / 2); for (const z of [z0 - 0.13, z1 + 0.13]) box("rack", D, 0.06, 0.12, 0.06, sx * (hw - 0.24), yt + 0.05, z); }
  for (let i = 0; i < 4; i++) box("rack", S, (hw - 0.24) * 2, 0.035, 0.05, 0, yt + 0.14, z0 - 0.18 - (i * (Math.abs(z1 - z0) - 0.36)) / 3);
}
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene("Scene"), root = doc.createNode("vehicle"); scene.addChild(root);
const summary = {};
for (const [cls, list] of fixed) {
  const P = new Float32Array(list.length * 9), NN = new Float32Array(list.length * 9); let i = 0, j = 0;
  for (const t of list) for (let v = 0; v < 3; v++) {
    const q = t.P[v], x = q[0] - cx, z = q[2] - cz; if (t.out) { P[i++] = q[0]; P[i++] = q[1]; P[i++] = q[2]; } else { P[i++] = x * c2 + z * s2; P[i++] = q[1] - minY; P[i++] = -x * s2 + z * c2; }
    let n = t.Nn?.[v]; if (!n) { const [a, b, c] = t.P, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], r = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...r) || 1; n = r.map((u) => u / l); }
    if (t.out) { NN[j++] = n[0]; NN[j++] = n[1]; NN[j++] = n[2]; } else { NN[j++] = n[0] * c2 + n[2] * s2; NN[j++] = n[1]; NN[j++] = -n[0] * s2 + n[2] * c2; }
  }
  const col = colorOf(cls, list);
  const prim = doc.createPrimitive().setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(P).setBuffer(buf)).setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(NN).setBuffer(buf))
    .setMaterial(doc.createMaterial(cls).setBaseColorFactor([...col, 1]).setRoughnessFactor(0.6).setMetallicFactor(0));
  root.addChild(doc.createNode(cls).setMesh(doc.createMesh(cls).addPrimitive(prim)));
  summary[cls] = { tris: list.length, color: "#" + col.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("") };
}
const before = tris.length, kept = [...fixed.values()].reduce((a, l) => a + l.length, 0);
await MeshoptSimplifier.ready;
// ลดความละเอียดจากรูปทรงอย่างเดียว (ถอด normal ก่อน ไม่งั้น weld แยกจุดตามทิศ แล้วลดไม่ถึงเป้า)
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) prim.setAttribute("NORMAL", null);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, target / kept), error: Number(process.env.ERR ?? 0.01) }), dedup(), prune());
let total = 0;
// normal เรียบต่อจุด (ไฟล์ยังเป็นแบบมีดัชนี ขนาดเล็ก) — รอยมืดที่เคยเห็นมาจากตัวดูตอนกล้องอยู่ใกล้ ไม่ใช่จาก normal
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const pos = prim.getAttribute("POSITION"), idx = prim.getIndices(), nv = pos.getCount(), N = new Float32Array(nv * 3), a = [], b = [], c = [];
  for (let t = 0; t < idx.getCount(); t += 3) {
    const i0 = idx.getScalar(t), i1 = idx.getScalar(t + 1), i2 = idx.getScalar(t + 2); pos.getElement(i0, a); pos.getElement(i1, b); pos.getElement(i2, c);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], r = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const ii of [i0, i1, i2]) for (let k = 0; k < 3; k++) N[ii * 3 + k] += r[k];
  }
  for (let i = 0; i < nv; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] /= l; }
  prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(N).setBuffer(buf));
  const n = idx.getCount() / 3; total += n; summary[mesh.getName()].out = n;
}
// ชิ้นเติม: สามเหลี่ยมอิสระ normal ต่อหน้า (ไม่ลดความละเอียด — คานแร็คบาง ๆ จะหายถ้าลด)
const byExtra = new Map(); for (const e of extra) { let a = byExtra.get(e.cls); if (!a) byExtra.set(e.cls, (a = [])); a.push(e); }
for (const [cls, list] of byExtra) {
  const P = new Float32Array(list.length * 9), N = new Float32Array(list.length * 9);
  list.forEach((t, i) => { const [a, b, c] = t.P, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], r = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...r) || 1;
    for (let k = 0; k < 3; k++) { P.set(t.P[k], i * 9 + k * 3); N.set([r[0] / l, r[1] / l, r[2] / l], i * 9 + k * 3); } });
  const col = colorOf(cls, list), mat = doc.getRoot().listMaterials().find((m) => m.getName() === cls) ?? doc.createMaterial(cls).setBaseColorFactor([...col, 1]).setRoughnessFactor(0.6).setMetallicFactor(0);
  const prim = doc.createPrimitive().setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(P).setBuffer(buf)).setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(N).setBuffer(buf)).setMaterial(mat);
  root.addChild(doc.createNode(cls + "+").setMesh(doc.createMesh(cls + "+").addPrimitive(prim))); total += list.length;
}
await io.write(out, doc);
console.log(JSON.stringify({ file: inp.split(/[\\/]/).pop(), before, kept, total, rot, along: along ? "z" : "x", summary }));
