// ชั่วคราว (ไม่เข้า git): แปลงโมเดลรถบริษัทจาก Sketchfab → toyota-*.glb ของ public/models/floorplan — ลบเมื่อทำรถบริษัทครบทุกคัน
// วิธีรัน: ติดตั้งในโฟลเดอร์ชั่วคราวนอกรีโป: npm i @gltf-transform/cli@4 แล้ว copy ไฟล์นี้ไปที่นั่น · node tmp-vehicle-convert.mjs <in.glb> <out.glb> <ชื่อชุดใน CONFIGS> [ratio]
// เพิ่มคันใหม่ = เพิ่มตัวจัดชิ้นใน CONFIGS (ดูชื่อวัสดุและสีด้วย gltf-transform inspect ก่อน) · ชื่อชิ้นต้องอยู่ในชุด paint/roof/glass/lamp/tail/trim/tire/rim/chrome/silver
// แปลงโมเดลรถที่ลงลายผิวด้วยรูป → โมเดลสีเดียวต่อชิ้นตามชื่อวัสดุ (paint / roof / glass / lamp / tail / trim / tire / rim / chrome)
// แล้วลดจำนวนสามเหลี่ยม ให้ campus-models.ts รวมเข้า batch ต่อสีได้
// node process.mjs <in.glb> <out.glb> <config> [ratio]
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { weld, simplify, dedup, prune } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { pathToFileURL } from "node:url";
const TR = "c:/Users/IT/Documents/GitHub/Inventory-SEMed-IT/node_modules/three/";

const [inp, out, cfgName, ratioArg] = process.argv.slice(2);
const ratio = Number(ratioArg ?? 0.06);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const reddish = (c) => c[0] > 90 && c[0] > c[1] * 1.8 && c[0] > c[2] * 1.8;

/** แต่ละคันมีตัวจัดชิ้นของตัวเอง: (ชื่อวัสดุเดิม, สีที่จุดกลางสามเหลี่ยม, จุดกลาง, ความสูงรวม) → ชื่อชิ้น หรือ null = ทิ้ง */
const CONFIGS = {
  chr(mat, c, p, H) {
    if (mat === "Paint_Color") return p[1] > H * 0.855 ? "roof" : "paint";
    if (mat === "Index_0_3") return reddish(c) ? (p[1] > H * 0.4 ? "tail" : "trim") : lum(c) > 110 ? "lamp" : "glass";
    if (mat === "Index_0_2") return lum(c) > 150 ? "rim" : "tire";
    if (mat === "metal_white") return "trim";
    return lum(c) > 200 ? "chrome" : lum(c) > 120 ? "silver" : "trim";
  },
};
const byName = (table, fallback = "trim") => (mat) => {
  if (mat in table) return table[mat];
  if (!warned.has(mat)) { warned.add(mat); console.log("  ? ไม่อยู่ในตาราง:", mat, "→", fallback); }
  return fallback;
};
const warned = new Set();
const REVO = {
  carpaint: "paint",
  black_0: "trim", black_1_ext: "trim", black_ext: "trim", Material_348: "trim", plastic_matt: "trim", black_matt: "trim", black: "trim", exhuast_revo: "trim", logo_background: "trim", plate_cover_titanium: "trim", grill_black: "trim",
  chrome_ext: "chrome", chrome: "chrome", chromium_ext: "chrome", chrome_matte: "chrome", Material_359: "chrome", Material_362: "chrome", silver: "rim",
  glass_h: "glass", windows_glass: "glass", r_glass: "tail", Material_363: "tail", Material_26: "tail", material: "tail", o_glass: "amber", light: "lamp",
  tire: "tire", Material_342: "tire",
  plastic_int: null, black_int: null, black_matte_int: null, seat_leather: null, leather_int: null, chrome_int: null, chrome_matte_int: null, black_int_2: null, velvet_ground: null,
  black_metallic_int: null, seatbelt: null, stitch_int: null, ind_screen: null, glass_dashboard: null, ind_1: null, ind_decal: null, Android_Auto: null, Material_349: null, Material_361: null,
  brakepump: null, HILUX_EX_WHEEL_DRUM_BRAKE_MAT: null, HILUX_EX_WHEEL_TYRE_SHADOW_MAT: null, plastic_roof: null, velvet_roof: null, sticker_decal: null,
};
const MUSTANG = {
  CARPAINT: "paint", Black_Plastic: "trim", Black_Metal_Paint: "trim", BackThingy: "trim", Rubber_Black: "tire", Chrome: "chrome", Mirror: "chrome", Brushed_Aluminum: "rim",
  RedGlass: "tail", Calipers: "tail", Light: "lamp", GlassTransparent: "glass", Front_Glass: "glass", Window_Glass: "glass", Indicator: "amber",
};
const MINI = {
  Kuzov_Main_color: "paint", Kuzov_black_color: "trim", Back_Bamper: "trim", Bottom_color: "trim", front_lights_mat_2_vnytri_color: "trim", Diffuse_Holes: "trim", M_Logo_Rot: "trim",
  Koleso_mat_Base: "rim", Koles_mat_Spec: "chrome", Koleso_mat_support: "trim", Koleso_tormoz_disk_mat: "trim", Tire_mat_texture: "tire", Specular_Railing: "chrome",
  Glass_front_lights: "lamp", Front_lights_Spec: "lamp", Glass_backlights_white__1: "lamp", Glass_backlights: "tail", Back_lights_emissive_color_01: "tail",
  Glass_Windows: "glass", PANARAMA: "roof", Mirrors_color: "accent",
  Baked_Torpeda_map: null, baked_Tonel: null, Salon_black: null, baked_front_seat: null, baked_Back_Door: null, Baked_Dveri_obshivki: null, Kuzov_potolok: null,
  Baked_Back_sideniya: null, Baked_Potolok: null, Baked_Emblema: null, Baked_Nomera: null, baked__Baked_Potolok: null, "02___Default": null,
};
const COLORS = { paint: [0.92, 0.92, 0.9], roof: [0.05, 0.05, 0.06], glass: [0.06, 0.08, 0.1], lamp: [0.85, 0.87, 0.9], tail: [0.6, 0.05, 0.05], trim: [0.06, 0.06, 0.07], tire: [0.05, 0.05, 0.05], rim: [0.7, 0.7, 0.72], chrome: [0.85, 0.85, 0.85], silver: [0.55, 0.55, 0.57], amber: [0.95, 0.6, 0.1], accent: [0.95, 0.76, 0.0] };
async function hiluxCanopy() {
  const THREE = await import(pathToFileURL(TR + "build/three.module.js").href);
  const out = [], add = (cls, g) => out.push([cls, g.index ? g.toNonIndexed() : g]);
  // รูปด้านข้าง (z, y) ยื่นตาม x กว้าง w — สูตรเดียวกับตัวปั้นกระบะตู้ทึบ
  const profile = (cls, pts, w, x0 = 0, bevel = 0) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -(w - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.translate(x0, 0, 0); add(cls, g);
  };
  const box = (cls, w, h, l, x, y, z) => add(cls, new THREE.BoxGeometry(w, h, l).translate(x, y, z));
  // หลังคาไฟเบอร์ (CarryBoy) สีเดียวกับตัวรถ: คลุมกระบะตั้งแต่หลังแค็บถึงท้ายกระบะ สูงเสมอหลังคาแค็บ
  profile("paint", [[-1.12, 1.16], [-2.72, 1.16], [-2.7, 1.6], [-2.56, 1.68], [-1.2, 1.72], [-1.12, 1.66]], 1.76, 0, 0.04);
  for (const sx of [-1, 1]) profile("glass", [[-1.28, 1.27], [-2.5, 1.27], [-2.5, 1.58], [-1.32, 1.62]], 0.012, sx * 0.925);   // กระจกข้างบานใหญ่
  profile("glass", [[-2.772, 1.25], [-2.79, 1.25], [-2.77, 1.6], [-2.752, 1.6]], 1.42);                                   // กระจกหลัง
  // แร็คหลังคา: ราวข้างสองเส้น + คานขวางสี่ตัว (สีเงิน)
  for (const sx of [-1, 1]) { box("rim", 0.05, 0.05, 1.5, sx * 0.66, 1.84, -1.9); for (const z of [-1.25, -2.55]) box("trim", 0.06, 0.12, 0.06, sx * 0.66, 1.77, z); }
  for (const z of [-1.3, -1.7, -2.1, -2.5]) box("rim", 1.36, 0.035, 0.05, 0, 1.86, z);
  return out;
}
const miniBy = byName(MINI);
/** Cooper SE: แถบเหลืองพาดกระจังหน้าที่ปิดทึบ (พิกัดหลังหมุน หน้ารถหัน +z) */
async function miniSE() {
  const THREE = await import(pathToFileURL(TR + "build/three.module.js").href);
  return [["accent", new THREE.BoxGeometry(0.34, 0.028, 0.04).translate(0, 0.62, 1.735).toNonIndexed()]];
}
const META = { mini: { classify: (mat, c, p, H, P) => { const k = miniBy(mat); if (k === "paint" && p[1] > 1.3) return "roof";
    return k; }, rot: 90, extras: miniSE }, revo: { classify: byName(REVO), error: 0.01, extras: hiluxCanopy }, mustang: { classify: byName(MUSTANG), flip: true, error: 0.01 } };
CONFIGS.revo = (mat) => META.revo.classify(mat); CONFIGS.mini = META.mini.classify; CONFIGS.mustang = (mat) => META.mustang.classify(mat);
const meta = META[cfgName] ?? {};
const classify = CONFIGS[cfgName];
if (process.env.DEBUGCOL) Object.assign(COLORS, { rim: [1, 0, 0], silver: [0, 1, 0], tire: [0, 0, 1], chrome: [1, 1, 0] });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptSimplifier });
const src = await io.read(inp);
const imgs = new Map();
async function img(tex) {
  if (!tex) return null; if (imgs.has(tex)) return imgs.get(tex);
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const r = { data, w: info.width, h: info.height }; imgs.set(tex, r); return r;
}
function sample(im, u, v) {
  u -= Math.floor(u); v -= Math.floor(v);
  const x = Math.min(im.w - 1, Math.floor(u * im.w)), y = Math.min(im.h - 1, Math.floor(v * im.h)), k = (y * im.w + x) * 4;
  return [im.data[k], im.data[k + 1], im.data[k + 2]];
}

// ความสูงรวม (พิกัดโลก) ไว้ให้ตัวจัดชิ้นใช้แบ่งหลังคา
const worldTris = []; // { cls, v: [9 ตัวเลข] }
let minY = Infinity, maxY = -Infinity;
const pending = [];
for (const node of src.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const M = node.getWorldMatrix();
  const tf = (v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];
  for (const prim of mesh.listPrimitives()) {
    const mat = prim.getMaterial(), im = await img(mat?.getBaseColorTexture()), f = mat?.getBaseColorFactor() ?? [1, 1, 1, 1];
    const pos = prim.getAttribute("POSITION"), uv = prim.getAttribute("TEXCOORD_0"), idx = prim.getIndices();
    const n = idx ? idx.getCount() : pos.getCount(), a = [], b = [], ua = [], ub = [], uc = [];
    for (let t = 0; t < n; t += 3) {
      const ii = [0, 1, 2].map((k) => (idx ? idx.getScalar(t + k) : t + k));
      const P = ii.map((i) => tf(pos.getElement(i, [])));
      for (const q of P) { minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]); }
      let col = [255 * f[0], 255 * f[1], 255 * f[2]];
      if (im && uv) { uv.getElement(ii[0], ua); uv.getElement(ii[1], ub); uv.getElement(ii[2], uc); col = sample(im, (ua[0] + ub[0] + uc[0]) / 3, (ua[1] + ub[1] + uc[1]) / 3).map((v, k) => v * f[k]); }
      pending.push({ mat: mat?.getName() ?? "", col, P });
    }
  }
}
const H = maxY - minY, byCls = new Map();
for (const t of pending) {
  const cen = [0, 1, 2].map((k) => (t.P[0][k] + t.P[1][k] + t.P[2][k]) / 3); cen[1] -= minY;
  let cls = classify(t.mat, t.col, cen, H, t.P); if (!cls) continue;
  // "ชื่อ^" = บังคับให้หน้าของสามเหลี่ยมหันขึ้น (สลับลำดับจุดเมื่อ normal ชี้ลง)
  if (cls.endsWith("^")) { cls = cls.slice(0, -1); const [a, b, c] = t.P, ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if (ny < 0) t.P = [a, c, b]; }
  let arr = byCls.get(cls); if (!arr) byCls.set(cls, (arr = []));
  const ra = ((meta.rot ?? 0) * Math.PI) / 180, rc = Math.cos(ra), rs = Math.sin(ra);
  for (const q of t.P) { const x = meta.flip ? -q[0] : q[0], z = meta.flip ? -q[2] : q[2]; arr.push(x * rc + z * rs, q[1] - minY, -x * rs + z * rc); }
}

if (meta.extras) for (const [cls, g] of await meta.extras()) {
  let arr = byCls.get(cls); if (!arr) byCls.set(cls, (arr = []));
  const pa = g.attributes.position; for (let i = 0; i < pa.count; i++) arr.push(pa.getX(i), pa.getY(i), pa.getZ(i));
}
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene("Scene"), root = doc.createNode("car");
scene.addChild(root);
for (const [cls, arr] of byCls) {
  const P = new Float32Array(arr), N = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i += 9) {
    const e1 = [P[i + 3] - P[i], P[i + 4] - P[i + 1], P[i + 5] - P[i + 2]], e2 = [P[i + 6] - P[i], P[i + 7] - P[i + 1], P[i + 8] - P[i + 2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (let k = 0; k < 3; k++) { N[i + k * 3] = nx; N[i + k * 3 + 1] = ny; N[i + k * 3 + 2] = nz; }
  }
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(P).setBuffer(buf))
    .setMaterial(doc.createMaterial(cls).setBaseColorFactor([...COLORS[cls], 1]).setRoughnessFactor(0.6).setMetallicFactor(0));
  const node = doc.createNode(cls).setMesh(doc.createMesh(cls).addPrimitive(prim)); root.addChild(node);
  console.log(cls, arr.length / 9, "tris");
}
await MeshoptSimplifier.ready;
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: meta.error ?? 0.004 }), dedup(), prune());
// คืน normal แบบเรียบหลังลดจำนวน (ใช้ทิศเฉลี่ยของหน้าที่แชร์จุด)
let total = 0;
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const pos = prim.getAttribute("POSITION"), idx = prim.getIndices(), nv = pos.getCount(), N = new Float32Array(nv * 3), a = [], b = [], c = [];
  for (let t = 0; t < idx.getCount(); t += 3) {
    const i0 = idx.getScalar(t), i1 = idx.getScalar(t + 1), i2 = idx.getScalar(t + 2); pos.getElement(i0, a); pos.getElement(i1, b); pos.getElement(i2, c);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const i of [i0, i1, i2]) for (let k = 0; k < 3; k++) N[i * 3 + k] += n[k];
  }
  for (let i = 0; i < nv; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
  prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(N).setBuffer(buf));
  total += idx.getCount() / 3; console.log(" →", mesh.getName(), idx.getCount() / 3);
}
console.log("total tris", total, "height", H.toFixed(3));
await io.write(out, doc);
