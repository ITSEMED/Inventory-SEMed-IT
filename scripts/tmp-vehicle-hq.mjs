// เตรียมไฟล์รถบริษัทแบบคมชัด (เก็บลายผิว): ตัดชิ้นภายใน · ลงสีตามคันจริง · แยกหลังคา · เติมชิ้น · จัดให้หน้ารถหัน +z กลางรถที่ 0 พื้น y = 0 (หน่วยเมตร)
// node hq.mjs <name> <out.glb>  แล้วตามด้วย gltf-transform optimize (ลด/บีบอัด)
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import { pathToFileURL } from "node:url";
const TR = "c:/Users/IT/Documents/GitHub/Inventory-SEMed-IT/node_modules/three/";
const THREE = await import(pathToFileURL(TR + "build/three.module.js").href);
const D = "C:/Users/IT/Downloads/รถในบริษัท/";
const CFG = {
  chr: { src: D + "รถ toyota chr/source/MDL14246_reversed.glb", rot: 0, paint: { Paint_Color: [0.93, 0.93, 0.91] }, roof: { mat: "Paint_Color", above: 0.855, color: [0.06, 0.06, 0.07] } },
  mustang: { src: D + "รถ ford mustang ผู้บริหาร/2017_ford_mustang_gt.glb", rot: 180, paint: { CARPAINT: [0.62, 0.03, 0.04] }, tint: { Front_Glass: [0.08, 0.1, 0.12, 0.86], GlassTransparent: [0.08, 0.1, 0.12, 0.86] } },
  mini: { src: D + "รถ mini cooper/mini_cooper_s_facelift.glb", rot: 90, drop: /^(Baked_|baked_|Salon_black|02___Default)/, keepAbove: { mat: "Kuzov_potolok", aboveM: 1.3 }, paint: { Kuzov_potolok: [0.06, 0.06, 0.07], Kuzov_Main_color: [0.93, 0.94, 0.95], Mirrors_color: [0.95, 0.76, 0.0] }, tint: { Glass_Windows: [0.08, 0.1, 0.12, 0.88] }, roof: { mat: "Kuzov_Main_color", aboveM: 1.3, color: [0.06, 0.06, 0.07] }, extra: "miniSE" },
  hilux: { src: D + "รถกระบะ vigo/2022_toyota_hilux (1).glb", rot: 180, paint: { primary: [0.55, 0.52, 0.47] }, extra: "canopy" },
  coaster: { src: D + "รถมินิบัส/toyota_coaster_2017.glb", rot: 0, scale: 6.99 / 0.741, paint: { "Material_0": [1, 0.95, 0.84], "Material_-4": [1, 0.95, 0.84] } },
};
const [name, out] = process.argv.slice(2), cfg = CFG[name];
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(cfg.src), root = doc.getRoot(), buf = root.listBuffers()[0] ?? doc.createBuffer();

// 1) ตัดชิ้นภายใน (ตามชื่อวัสดุ)
if (cfg.drop) for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (cfg.drop.test(p.getMaterial()?.getName() ?? "")) { mesh.removePrimitive(p); p.dispose(); }
// 2) ลงสีตามคันจริง (สีของวัสดุ คูณกับลายผิวเดิม)
for (const m of root.listMaterials()) { const c = cfg.paint?.[m.getName()]; if (c) m.setBaseColorFactor([...c, m.getBaseColorFactor()[3]]); const t = cfg.tint?.[m.getName()]; if (t) { m.setBaseColorFactor([t[0], t[1], t[2], 1]).setAlphaMode("OPAQUE").setBaseColorTexture(null).setRoughnessFactor(0.15).setMetallicFactor(0.2); } }

// ความสูง/กรอบในพิกัดโลก (ก่อนจัดตำแหน่ง)
const worldTris = function* () {
  for (const node of root.listNodes()) { const mesh = node.getMesh(); if (!mesh) continue; const M = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) { const pos = p.getAttribute("POSITION"); if (!pos) continue; yield { node, mesh, p, M, pos }; } }
};
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], v = [];
for (const { M, pos } of worldTris()) for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); const w = [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); } }
const H = hi[1] - lo[1];

// 2.4) วัสดุของ Mini ที่แสบตากลางคืน (ผู้ใช้แจ้ง 2569-10-15): ไฟหน้าเรืองแสง ×10 · ตัวถังขาวเงาเหมือนกระจก · หลังคาสีตัดเป็นดำด้าน
if (name === "mini") for (const m of root.listMaterials()) {
  const n = m.getName();
  if (n === "Front_lights_Spec") { const es = m.getExtension("KHR_materials_emissive_strength"); if (es) es.setEmissiveStrength(2); }
  if (n === "Kuzov_Main_color") { m.setRoughnessFactor(0.28); const cc = m.getExtension("KHR_materials_clearcoat"); if (cc) cc.setClearcoatFactor(0.6).setClearcoatRoughnessFactor(0.12); }
  if (n === "Kuzov_potolok") { m.setBaseColorTexture(null).setMetallicFactor(0).setRoughnessFactor(0.55); }
  if (n === "Back_lights_emissive_color_01") m.setBaseColorFactor([0.25, 0.02, 0.02, 1]).setMetallicFactor(0);
  if (/^Glass_/.test(n)) m.setMetallicFactor(0);
}
// 2.5) วัสดุสีตัดที่ใช้ร่วมหลายชิ้น (Mini: หลังคา ครอบกระจก แถบฝากระโปรง) — เก็บเฉพาะสามเหลี่ยมที่สูงกว่าเกณฑ์ (หลังคา) ที่เหลือทิ้ง
if (cfg.keepAbove) for (const { p, M, pos } of [...worldTris()]) {
  if (p.getMaterial()?.getName() !== cfg.keepAbove.mat) continue;
  const idx = p.getIndices(), n = idx ? idx.getCount() : pos.getCount(), keep = [], a = [];
  for (let t = 0; t < n; t += 3) { const ii = [0, 1, 2].map((k) => (idx ? idx.getScalar(t + k) : t + k)); let y = 0; for (const i of ii) { pos.getElement(i, a); y += M[1] * a[0] + M[5] * a[1] + M[9] * a[2] + M[13]; } if (y / 3 - lo[1] > cfg.keepAbove.aboveM) keep.push(...ii); }
  p.setIndices(doc.createAccessor().setType("SCALAR").setArray(pos.getCount() > 65535 ? new Uint32Array(keep) : new Uint16Array(keep)).setBuffer(buf));
  console.log("keepAbove", cfg.keepAbove.mat, keep.length / 3, "of", n / 3);
}
// 3) แยกหลังคา: สามเหลี่ยมของวัสดุสีตัวถังที่อยู่สูงกว่าเกณฑ์ → วัสดุใหม่ "Roof" สีดำ
if (cfg.roof) {
  const src = root.listMaterials().find((m) => m.getName() === cfg.roof.mat), roofMat = src.clone().setName("Roof").setBaseColorFactor([...cfg.roof.color, 1]).setBaseColorTexture(null);
  const ys = (cfg.roof.aboveM ?? cfg.roof.above * H) * (cfg.roof.aboveM ? 1 / (cfg.scale ?? 1) : 1);
  for (const { mesh, p, M, pos } of [...worldTris()]) {
    if (p.getMaterial() !== src) continue;
    const idx = p.getIndices(), n = idx ? idx.getCount() : pos.getCount(), keep = [], roof = [], a = [];
    for (let t = 0; t < n; t += 3) {
      const ii = [0, 1, 2].map((k) => (idx ? idx.getScalar(t + k) : t + k)); let y = 0;
      for (const i of ii) { pos.getElement(i, a); y += M[1] * a[0] + M[5] * a[1] + M[9] * a[2] + M[13]; }
      (y / 3 - lo[1] > ys ? roof : keep).push(...ii);
    }
    if (!roof.length) continue;
    const mk = (arr) => doc.createAccessor().setType("SCALAR").setArray(pos.getCount() > 65535 ? new Uint32Array(arr) : new Uint16Array(arr)).setBuffer(buf);
    p.setIndices(mk(keep));
    const rp = p.clone().setIndices(mk(roof)).setMaterial(roofMat); mesh.addPrimitive(rp);
    console.log("roof tris", roof.length / 3);
  }
}

// 4) จัดตำแหน่ง: ห่อทุกโหนดบนสุดด้วยโหนดแม่ที่หมุนให้หน้ารถหัน +z กลางรถที่ 0 พื้นที่ 0 แล้วย่อ/ขยายเป็นเมตร
const scene = root.getDefaultScene() ?? root.listScenes()[0], s = cfg.scale ?? 1, th = (cfg.rot * Math.PI) / 180;
const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
const inner = doc.createNode("src").setTranslation([-cx, -lo[1], -cz]);
for (const c of scene.listChildren()) { scene.removeChild(c); inner.addChild(c); }
const fit = doc.createNode("fit").setScale([s, s, s]).setRotation([0, Math.sin(th / 2), 0, Math.cos(th / 2)]).addChild(inner);
const top = doc.createNode("vehicle").addChild(fit); scene.addChild(top);

// 5) ชิ้นเติม (พิกัดผลลัพธ์ เมตร)
const addGeo = (matName, color, geos, metal = 0) => {
  const g = geos.length > 1 ? (() => { const all = geos.map((x) => (x.index ? x.toNonIndexed() : x)); const P = []; const N = []; for (const x of all) { P.push(...x.attributes.position.array); N.push(...x.attributes.normal.array); } return { P, N }; })() : (() => { const x = geos[0].index ? geos[0].toNonIndexed() : geos[0]; return { P: [...x.attributes.position.array], N: [...x.attributes.normal.array] }; })();
  const mat = doc.createMaterial(matName).setBaseColorFactor([...color, 1]).setRoughnessFactor(0.45).setMetallicFactor(metal);
  const prim = doc.createPrimitive().setMaterial(mat).setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.P)).setBuffer(buf)).setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g.N)).setBuffer(buf));
  top.addChild(doc.createNode(matName).setMesh(doc.createMesh(matName).addPrimitive(prim)));
};
const profile = (pts, w, x0 = 0, bevel = 0) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -(w - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.translate(x0, 0, 0); g.computeVertexNormals(); return g;
};
const box = (w, h, l, x, y, z) => new THREE.BoxGeometry(w, h, l).translate(x, y, z);
if (cfg.extra === "canopy") {
  // หลังคาไฟเบอร์ CarryBoy สีเดียวกับตัวรถ + กระจกข้าง/หลัง + แร็คหลังคา (ขนาดจากรถ 2022 Hilux: กระบะ z −0.98…−2.62 ขอบกระบะ y 1.21 หลังคาแค็บ 1.74)
  const z0 = -0.98, z1 = -2.62, yr = 1.21, yt = 1.74, hw = 0.88;
  addGeo("CanopyPaint", cfg.paint.primary, [profile([[z0, yr], [z1, yr], [z1 + 0.02, yt - 0.1], [z1 + 0.16, yt - 0.03], [z0 - 0.08, yt], [z0, yt - 0.06]], hw * 2, 0, 0.04)], 0.3);
  addGeo("CanopyGlass", [0.04, 0.05, 0.06], [-1, 1].map((sx) => profile([[z0 - 0.16, yr + 0.1], [z1 + 0.22, yr + 0.1], [z1 + 0.22, yt - 0.14], [z0 - 0.2, yt - 0.1]], 0.012, sx * (hw + 0.045))).concat([profile([[z1 - 0.03, yr + 0.08], [z1 - 0.05, yr + 0.08], [z1 - 0.03, yt - 0.12], [z1 - 0.01, yt - 0.12]], hw * 1.6)]));
  const rack = []; for (const sx of [-1, 1]) { rack.push(box(0.05, 0.05, Math.abs(z1 - z0) - 0.1, sx * (hw - 0.24), yt + 0.12, (z0 + z1) / 2)); for (const z of [z0 - 0.13, z1 + 0.13]) rack.push(box(0.06, 0.12, 0.06, sx * (hw - 0.24), yt + 0.05, z)); }
  for (let i = 0; i < 4; i++) rack.push(box((hw - 0.24) * 2, 0.035, 0.05, 0, yt + 0.14, z0 - 0.18 - (i * (Math.abs(z1 - z0) - 0.36)) / 3));
  addGeo("Rack", [0.62, 0.63, 0.65], rack, 0.6);
}
if (cfg.extra === "miniSE") addGeo("SEGrille", [0.95, 0.76, 0.0], [box(0.34, 0.028, 0.04, 0, 0.62, 1.735)]);

await doc.transform(prune());
await io.write(out, doc);
console.log("ok", name, "H", H.toFixed(3), "len", ((Math.max(hi[0] - lo[0], hi[2] - lo[2])) * s).toFixed(2));
