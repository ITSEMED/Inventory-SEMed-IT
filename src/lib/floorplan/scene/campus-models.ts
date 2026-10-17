/**
 * โมเดลสำเร็จรูป (.glb) ของของวางรอบแคมปัสบางชนิด — รถผู้บริหาร (Ford Mustang GT) รถมินิ (Cooper SE) รถของบริษัท (Toyota C-HR, Hilux หลังคาไฟเบอร์, รถตู้ Hiace Ventury, มินิบัส Coaster, กระบะตู้ทึบ TATA Xenon) ต้นไม้ (ผู้ใช้ส่งไฟล์และรูปคันจริง 2569-10-14) และพืช หิน ขอนไม้ ของชนิด "ป่า"
 * ไฟล์อยู่ที่ public/models/floorplan · ที่มาและสัญญาอนุญาตของแต่ละไฟล์อยู่ที่ CREDITS.md ในโฟลเดอร์เดียวกัน (รถเป็น CC-BY ต้องคงเครดิตไว้)
 * โหลดครั้งเดียวต่อหน้า แล้วแตกเป็นรูปทรงต่อวัสดุ ให้ buildCampusProps รวมเข้า mesh ต่อสีชุดเดียวกับของที่ปั้นด้วยโค้ด
 * (กติกา "รวมเป็น mesh เดียวต่อสี" ของ campus-env.ts ยังอยู่ — ไม่มี Mesh ต่อชิ้น ไม่มีรูปลายผิว)
 * ยังโหลดไม่เสร็จหรือโหลดไม่ได้ = campusModel คืน null แล้วผู้เรียกใช้รูปทรงที่ปั้นด้วยโค้ดแทน
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

/** ชิ้นของโมเดล: ชื่อวัสดุในไฟล์ สีของวัสดุ (sRGB) และรูปทรงในกรอบของชิ้นงาน — กลางชิ้นอยู่ที่จุดกำเนิด ฐานอยู่ที่ y = 0 รถยาวตามแกน x หน้ารถหัน +x */
export type ModelPart = { mat: string; color: number; geo: THREE.BufferGeometry };
type Baked = { parts: ModelPart[]; size: THREE.Vector3 };

/** ไฟล์ใน public/models/floorplan/forest ที่ชนิด "ป่า" ใช้ (ชื่อตรงกับชื่อไฟล์ในชุด Kenney Nature Kit) */
export const FOREST_FILES = [
  "tree_fat", "tree_plateau", "tree_tall", "tree_thin", "tree_small", "tree_palmShort", "tree_palmTall",
  "plant_bush", "plant_bushDetailed", "plant_bushLarge", "plant_bushSmall", "plant_flatTall", "plant_flatShort", "grass_leafs", "grass_leafsLarge", "grass_large",
  "log", "stump_old", "stump_round", "rock_smallA", "rock_largeA", "mushroom_tanGroup",
] as const;
/** รถทั่วไป (ไฟล์ใน public/models/floorplan/general) — รถเก๋งสำหรับลานจอด มอเตอร์ไซค์ จักรยาน */
// Jazz, Teana, Camry, Vespa, Ninja เป็นสัญญา CC BY-NC(-SA) — ผู้ใช้ยืนยัน 2569-10-14 ว่าใช้ภายในองค์กร ไม่ได้ทำรายได้ จึงใส่ได้ (เครดิตใน CREDITS.md)
// car-panamera เลิกใช้ 2569-10-15 (ผู้ใช้แจ้ง "มีส่วนเกิน": ชิ้นไฟหน้ายื่นเฉียงเหนือฝากระโปรง — ไฟล์รวมชิ้นตามสีไว้แล้ว ตัดเฉพาะชิ้นไม่ได้) · ไฟล์ยังอยู่ใน general/ ถ้าได้ไฟล์ที่ดีกว่าค่อยใส่กลับ
export const GENERAL_CARS = ["car-accord", "car-civic", "car-jazz", "car-teana", "car-camry"] as const;
export const GENERAL_MOTOS = ["moto-pcx", "moto-vario", "moto-ola", "moto-scooter", "moto-vespa", "moto-ninja", "moto-bmw"] as const;
export const GENERAL_BICYCLES = ["bicycle", "bicycle-retro"] as const;
const GENERAL_MODELS = [...GENERAL_CARS, ...GENERAL_MOTOS, ...GENERAL_BICYCLES];
/** car = หมุนให้ยาวตามแกน x · drop = ชื่อ node ที่ไม่เอา (แท่นวางที่ติดมากับไฟล์) */
const FILES: Record<string, { file: string; car?: boolean; drop?: string }> = {
  mustang: { file: "ford-mustang", car: true },
  mini: { file: "mini-cooper-se", car: true },
  hilux: { file: "toyota-hilux-canopy", car: true },
  ventury: { file: "toyota-hiace-ventury", car: true },
  coaster: { file: "toyota-coaster", car: true },
  // รถทั่วไปของพนักงานและประชาชน (ผู้ใช้ส่งไฟล์ 2569-10-14): รถในลานจอด มอเตอร์ไซค์จอดเรียง จักรยานจอดเรียง — ไฟล์แปลงอัตโนมัติ ชิ้น paint เปลี่ยนสีต่อคันได้ ชิ้น k0..k5 ใช้สีเดิมของไฟล์
  ...Object.fromEntries(GENERAL_MODELS.map((n) => [n, { file: `general/${n}`, car: true }])),
  // รถของบริษัท: ไฟล์ผ่านการแปลงแล้ว (ลายผิว → ชิ้นสีเดียวชื่อ paint / roof / glass / lamp / tail / trim / tire / rim / chrome / silver)
  chr: { file: "toyota-chr", car: true },
  // TATA Xenon ไม่มีโมเดลให้ใช้ — ปั้นเองจากรูปถ่ายแล้วส่งออกเป็นไฟล์ (ชื่อชิ้นชุดเดียวกับรถบริษัทคันอื่น + amber แถบสะท้อนแสง)
  xenon: { file: "tata-xenon-box", car: true },
  tree0: { file: "tree-oak" },
  tree1: { file: "tree-detailed" },
  tree2: { file: "tree-default" },
  // ชนิด "ป่า" (Kenney Nature Kit) — ไม้ใหญ่ใช้สามไฟล์ข้างบนร่วมด้วย
  ...Object.fromEntries(FOREST_FILES.map((n) => [`forest/${n}`, { file: `forest/${n}` }])),
};
export const TREE_MODELS = 3;
const baked = new Map<string, Baked>();
let pending: Promise<boolean> | null = null;

/**
 * ให้รูปทรงมี index เสมอ — mergeGeometries รวมได้เฉพาะเมื่อทุกชิ้นมีหรือไม่มี index เหมือนกัน · เดิมแปลงทุกชิ้นเป็นแบบไม่มี index (toNonIndexed)
 * ซึ่งทำให้จุดยอดของกล่อง ทรงกลม และโมเดลจากไฟล์เพิ่มขึ้นหลายเท่า — ชิ้นที่ไม่มี index (ExtrudeGeometry) ใส่ index เรียง 0..n-1 แทน รูปทรงเท่าเดิมทุกจุด
 */
export function withIndex(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) { const n = g.attributes.position.count, I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; g.setIndex(new THREE.BufferAttribute(I, 1)); }
  return g;
}

/** attribute เป็น Float32 ธรรมดา (ไม่ normalized ไม่ interleaved) — ไฟล์ meshopt เก็บเป็นจำนวนเต็มแบบ normalized ซึ่ง applyMatrix4 ตัดค่าเกิน −1…1 (ดู bake) */
function plainFloat(g: THREE.BufferGeometry) {
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    if (a.array instanceof Float32Array && !a.normalized && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    const f = new Float32Array(a.count * a.itemSize), get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = get[k].call(a, i);
    g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
  }
}
/**
 * รวมชิ้นย่อยของโมเดลคมชัดที่ใช้วัสดุเดียวกันเป็น mesh เดียว (2569-10-16): ไฟล์จาก Sketchfab แตกเป็นชิ้นละวัสดุหลายร้อยชิ้น
 * ซูมลงพื้นใกล้รถ/ร้าน = ~1,000 คำสั่งวาดต่อเฟรม CPU ไม่พอ (ผู้ใช้แจ้ง RTX 5060 Ti เหลือ 60–75 fps) — ภาพเท่าเดิม แค่วาดทีเดียวต่อวัสดุ
 * ข้ามชิ้นหลายวัสดุ มี morph หรือ skin · ข้ามวัสดุโปร่งแสง/ตัดขอบ (ลายบนตัวรถ กระจก — three เรียงลำดับวาดของโปร่งแสงตามตำแหน่งชิ้น รวมแล้วลำดับผิด เห็นเป็นแถบดำที่กันชน BYD) · ชิ้นที่ถูกสะท้อนกลับด้าน (det < 0) กลับลำดับจุดของสามเหลี่ยม ไม่งั้นหน้ากลับด้าน
 */
function mergeByMaterial(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), groups = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.children.length || Array.isArray(m.material) || m.material.transparent || m.material.alphaTest > 0 || (m as THREE.SkinnedMesh).isSkinnedMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Object.keys(m.geometry.morphAttributes).length) return;
    const key = m.material.uuid + "|" + Object.keys(m.geometry.attributes).sort().map((k) => k + m.geometry.getAttribute(k).itemSize).join() + "|" + m.castShadow + m.receiveShadow + m.visible + m.renderOrder;
    const list = groups.get(key); if (list) list.push(m); else groups.set(key, [m]);
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = withIndex(m.geometry.clone()); plainFloat(g);
      const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); g.applyMatrix4(rel);
      if (rel.determinant() < 0) { const I = g.index!.array; for (let i = 0; i + 2 < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } g.index!.needsUpdate = true; }
      g.morphAttributes = {}; g.clearGroups(); return g;
    });
    const merged = mergeGeometries(geos); geos.forEach((g) => g.dispose()); if (!merged) continue;
    const first = list[0], one = new THREE.Mesh(merged, first.material);
    Object.assign(one, { castShadow: first.castShadow, receiveShadow: first.receiveShadow, renderOrder: first.renderOrder, name: first.name });
    root.add(one);
    for (const m of list) { m.parent?.remove(m); m.geometry.dispose(); }
  }
}

function bake(root: THREE.Object3D, car: boolean, drop?: string): Baked {
  root.updateMatrixWorld(true);
  const byMat = new Map<string, { color: number; list: THREE.BufferGeometry[] }>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    if (drop) for (let n: THREE.Object3D | null = mesh; n; n = n.parent) if (n.name.startsWith(drop)) return;
    const src = mesh.geometry.clone();
    // ไฟล์ที่บีบอัด (meshopt + quantization) เก็บพิกัด/normal เป็นจำนวนเต็มแบบ normalized — แปลงเป็น Float32 ก่อน applyMatrix4
    // ไม่งั้นค่าที่เกิน −1…1 หลังแปลงตำแหน่งถูกตัด รูปทรงพังเป็นกล่อง (เจอ 2569-10-14)
    for (const name of Object.keys(src.attributes)) {
      const a = src.getAttribute(name) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      if (a.array instanceof Float32Array && !a.normalized && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
      const f = new Float32Array(a.count * a.itemSize), get = [a.getX, a.getY, a.getZ, a.getW];
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = get[k].call(a, i);
      src.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
    }
    if (!src.attributes.normal) src.computeVertexNormals();
    src.applyMatrix4(mesh.matrixWorld);
    const pos = src.attributes.position, nor = src.attributes.normal, mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    // คง index ของไฟล์ไว้ (จุดยอดที่สามเหลี่ยมใช้ร่วมกันประมวลผลครั้งเดียว) — เดิมแตกเป็นจุดยอดต่อมุมสามเหลี่ยม การ์ดจอทำงานส่วนนี้ ~3 เท่า
    const idx = src.index, total = idx ? idx.count : pos.count;
    const groups = mats.length > 1 && src.groups.length ? src.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial, n = Math.min(gr.count, total - gr.start); if (n <= 0) continue;
      // เก็บเฉพาะ position / normal / uv เป็น Float32 + index ให้รวมกับกล่องและทรงกระบอกของ batch() ได้ (ชุด attribute ต้องตรงกัน) — เฉพาะจุดยอดที่ช่วงนี้ใช้
      const remap = new Map<number, number>(), I = new Uint32Array(n);
      for (let i = 0; i < n; i++) { const k = idx ? idx.getX(gr.start + i) : gr.start + i; let v = remap.get(k); if (v === undefined) { v = remap.size; remap.set(k, v); } I[i] = v; }
      const P = new Float32Array(remap.size * 3), N = new Float32Array(remap.size * 3);
      for (const [k, v] of remap) { P[v * 3] = pos.getX(k); P[v * 3 + 1] = pos.getY(k); P[v * 3 + 2] = pos.getZ(k); N[v * 3] = nor.getX(k); N[v * 3 + 1] = nor.getY(k); N[v * 3 + 2] = nor.getZ(k); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(remap.size * 2), 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
      const e = byMat.get(mat.name); if (e) e.list.push(g); else byMat.set(mat.name, { color: mat.color.getHex(), list: [g] });
    }
    src.dispose();
  });
  const parts: ModelPart[] = [];
  for (const [mat, { color, list }] of byMat) { parts.push({ mat, color, geo: list.length > 1 ? mergeGeometries(list) : list[0] }); if (list.length > 1) list.forEach((g) => g.dispose()); }
  // ไฟล์รถยาวตามแกน z หน้ารถหัน +z → หมุนให้หน้ารถหัน +x ตามธรรมเนียมของของวาง
  if (car) for (const p of parts) p.geo.rotateY(Math.PI / 2);
  const box = new THREE.Box3(); for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox!); }
  const c = box.getCenter(new THREE.Vector3()); for (const p of parts) p.geo.translate(-c.x, -box.min.y, -c.z);
  return { parts, size: box.getSize(new THREE.Vector3()) };
}

/** โหลดโมเดลรถแบบรวมสีทั้งชุด (~3 MB ครั้งเดียวต่อหน้า) — คืน true เมื่อมีโมเดลให้ใช้ · false เมื่อโหลดไม่ได้ (ผู้เรียกใช้รูปทรงเดิมต่อ) · โมเดลละเอียดโหลดแยกที่ loadDetailModels */
export function loadCampusModels(): Promise<boolean> {
  if (pending) return pending;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  pending = Promise.all(Object.entries(FILES).map(async ([key, f]) => { const g = await loader.loadAsync(`/models/floorplan/${f.file}.glb`); baked.set(key, bake(g.scene, !!f.car, f.drop)); }))
    .then(() => true)
    .catch(() => { baked.clear(); return false; });
  return pending;
}

export const campusModelsReady = () => baked.size === Object.keys(FILES).length;

/**
 * โมเดลละเอียด (รถบริษัทคมชัด ร้านในปั๊ม ของตกแต่ง สุนัข) — ปิด = ทุกตัวคืน null ผู้เรียกวาดรูปทรงสำรอง (poly) และไม่เริ่มโหลดไฟล์ (ผู้ใช้สั่ง 2569-10-17)
 * ฉากปิดไว้ตอนเปิดหน้า (พร้อมใช้ใน ~4–5 วิ แทน 13–19 วิ — ไฟล์ละเอียดรวม ~80 MB, ร้านในปั๊มสองไฟล์ 2.2 ล้านสามเหลี่ยม) แล้วเปิดเมื่อ loadDetailModels ครบ · ระดับภาพ "ต่ำ" ปิดตลอด
 */
let detail = false;
export const modelDetail = () => detail;
export function setModelDetail(on: boolean) { detail = on; }
let hqPending: Promise<void> | null = null;
/** โหลดโมเดลละเอียดที่ฉากต้องใช้ให้ครบ (รถคมชัด + ร้านในปั๊มทุกครั้ง · ของตกแต่ง/สุนัขตามชนิดใน keys) — โหลดไม่ได้ก็ resolve (ใช้รูปทรงสำรองต่อ) · ไม่แตะสวิตช์ detail */
export function loadDetailModels(keys: Iterable<string>): Promise<void> {
  if (!hqPending) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    hqPending = Promise.all(Object.entries(HQ_FILES).map(async ([key, file]) => { try { const g = await loader.loadAsync(`/models/floorplan/hq/${file}.glb`); hqScenes.set(key, BAKED_HQ.has(key) ? prepBaked(g.scene) : CENTER_HQ.has(key) ? prepHQ(g.scene, true) : prepHQ(g.scene)); } catch { /* ใช้แบบรวมสี */ } }))
      .then(() => { hqDone = true; hqListeners.forEach((f) => f()); hqListeners.length = 0; });
  }
  const want = [...new Set(keys)].filter((k) => DECOR_FILES[k] || ANIMATED_FILES[k]);
  return Promise.all([hqPending, ...want.map((k) => (ANIMATED_FILES[k] ? startAnimated(k) : startDecor(k)))]).then(() => {});
}

/**
 * รถของบริษัทแบบคมชัด (ผู้ใช้สั่ง 2569-10-14: รถบริษัทให้คมชัด รถทั่วไปขอแค่ไม่แตก) — เก็บลายผิวและวัสดุของไฟล์ไว้ ไม่รวมสีแบบ FILES
 * ไฟล์ใน public/models/floorplan/hq เตรียมไว้แล้ว: ลงสีตามคันจริง แยกหลังคา เติมชิ้น (หลังคาไฟเบอร์ Hilux) หน้ารถหัน +z กลางรถที่ 0 พื้น y = 0 หน่วยเมตร · บีบอัด meshopt + ลายผิว webp
 * ฉากวาดเป็น Object3D ต่อคัน (ไม่ผ่าน batch) — รถบริษัทมีไม่กี่คัน ภาระเครื่องน้อย
 */
const HQ_FILES: Record<string, string> = { chr: "toyota-chr", mustang: "ford-mustang", panamera: "porsche-panamera", mini: "mini-cooper-se", hilux: "toyota-hilux-canopy", coaster: "toyota-coaster", cafe: "caffe-bernini", mart: "mini-mart" };
/** อาคารสำเร็จรูปวัสดุปกติ (รับแสงฉาก ทอดเงา) ที่ไฟล์ไม่ได้เตรียมกลาง — prepHQ แล้วห่อด้วย centered */
const CENTER_HQ = new Set(["mart"]);
/** ไฟล์ที่อบแสงไว้ในลายผิวแล้ว (สีพื้นดำ แสงทั้งหมดอยู่ใน emissiveMap) — วาดแบบไม่รับแสงด้วย prepBaked ไม่ผ่าน prepHQ */
const BAKED_HQ = new Set(["cafe"]);
const hqScenes = new Map<string, { root: THREE.Object3D; size: THREE.Vector3 }>(), hqMats = new Set<THREE.MeshStandardMaterial>(), bakedMats = new Set<THREE.MeshBasicMaterial>(), hqListeners: (() => void)[] = [];
let hqDone = false, vehicleEnv: THREE.Texture | null = null, hqOff = 0, vehicleNight = false, vehicleUltra = false;
/** ความแรงของภาพสะท้อนบนรถคมชัด: แผนที่สะท้อนเป็นห้องสว่าง (RoomEnvironment) — กลางคืนต้องหรี่ ไม่งั้นสีรถขาว (Mini) สว่างเหมือนเรืองแสง (ผู้ใช้แจ้ง 2569-10-15) */
const envK = () => (vehicleNight ? 0.12 : 0.9);
/**
 * ฉากเปิด/ปิดโหมด Ultra (ฉากเรียกทุกครั้งที่ใช้ค่าแสง): Ultra มีท้องฟ้า 360° จริงเป็น scene.environment แล้ว → วัสดุของไฟล์ทิ้งแผนที่ห้องสว่าง ไปสะท้อนท้องฟ้าของฉากแทน
 * (ผู้ใช้แจ้ง 2569-10-15: ห้องสว่างผ่าน tone mapping + bloom ทำ Mini ขาวจนไม่เห็นรายละเอียด กระจกหน้าเป็นแผ่นเทา)
 */
export function setVehicleUltra(on: boolean) { if (vehicleUltra === on) return; vehicleUltra = on; if (!on) vehicleProbe = null; for (const m of hqMats) { m.envMap = on ? vehicleProbe : vehicleEnv; m.needsUpdate = true; } }
let vehicleProbe: THREE.Texture | null = null;
/** Extreme: ภาพสะท้อนรอบทิศของฉากจริง (ultra.ts probe) ให้รถคมชัดและอาคารสำเร็จรูปสะท้อนตึก ต้นไม้ ท้องฟ้า · null = กลับไปใช้ท้องฟ้าของฉาก */
export function setVehicleProbe(tex: THREE.Texture | null, k: number) {
  if (!vehicleUltra) return;
  for (const m of hqMats) { if (m.envMap !== tex) { if (!m.envMap !== !tex) m.needsUpdate = true; m.envMap = tex; } if (tex) m.envMapIntensity = k; }
  vehicleProbe = tex;
}
/**
 * ทำงานโดยไม่ใช้รถแบบคมชัด — สำหรับภาพย่อในแถบคลัง (144 px ไม่ต้องคมชัด)
 * ภาพย่อสร้างตัววาดใหม่ทุกครั้ง รถคมชัดต้องคอมไพล์ shader และอัปโหลดลายผิวใหม่ วัดได้ 5.4 วิ (ไม่ใช้ 0.6 วิ) ทำให้กดโหมดแก้ไขแล้วหน้าค้าง (ผู้ใช้แจ้ง 2569-10-14)
 */
export function withoutHQ<T>(f: () => T): T { hqOff++; try { return f(); } finally { hqOff--; } }
// transmission (กระจกแบบหักเหแสงในไฟล์ .glb) ทำให้ three วาดทั้งฉากซ้ำอีกรอบทุกเฟรม (renderTransmissionPass) และคอมไพล์ shader ชุดที่สอง
// — วัดบน GTX 1650 SUPER: งานต่อเฟรม 17–20 ms เกินงบ 16.7 ms (ผู้ใช้แจ้งกระตุก 2569-10-14) จึงแปลงเป็นกระจกโปร่งแสงธรรมดา
/**
 * โมเดลคมชัดที่แคชไว้ (hqScenes decorScenes) ถูกคัดลอกด้วย clone(true) = ทุกชิ้นในฉากใช้รูปทรง วัสดุ และลายผิวชุดเดียวกับแคช — ติดป้าย shared ไว้
 * floor-scene disposeTree / prop-mesh ข้ามของที่มีป้ายนี้: เดิมแก้ของวางแต่ละครั้ง ฉากทิ้งกลุ่มของวางเก่าพร้อมของที่ใช้ร่วม แล้วรถ/ร้าน/อาคารสำเร็จรูปล่องหน (ยังกดได้) จนกว่าจะรีเฟรช — ผู้ใช้แจ้ง 2569-10-16
 */
export const isShared = (x: { userData: Record<string, unknown> } | null | undefined) => !!x?.userData.shared;
function markShared(root: THREE.Object3D) {
  // forceSinglePass: วัสดุโปร่งแสงสองหน้า three วาดสองรอบ (หลัง แล้วหน้า) และสั่ง needsUpdate ทุกรอบ = หาชุด shader ใหม่ทุกการวาด (กระจก/ไฟของรถคมชัด — วัดได้ ~120 ms ต่อ 4 วิ 2569-10-16)
  root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.userData.shared = true; for (const x of ([] as THREE.Material[]).concat(m.material)) { x.userData.shared = true; x.forceSinglePass = true; for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).userData.shared = true; } });
}
function prepHQ(root: THREE.Object3D, center = false) {
  root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = true; m.receiveShadow = true; for (const mat of ([] as THREE.Material[]).concat(m.material)) { const s = mat as THREE.MeshStandardMaterial; if (!s.isMeshStandardMaterial) continue;
    // วัสดุที่ไฟล์ตั้งเป็นโปร่งแสง (BLEND) แต่ทึบเต็มและไม่มีภาพ: ตัวโหลดปิด depthWrite ไว้ แล้วระบบจางของฉาก (setAlpha) สลับเป็นทึบภายหลัง = วัสดุทึบที่ไม่เขียนความลึก
    // ของที่วาดทีหลังทับทั้งแผ่น — สีตัวถัง BYD Dolphin (CarPaint_1) ประตู/บังโคลน/กันชนมองทะลุเห็นข้างในและหญ้าข้างหลัง ต่างกันไปตามลำดับคอมไพล์ (2569-10-16)
    if (s.transparent && s.opacity >= 0.999 && !s.map && !s.alphaMap && !((s as THREE.MeshPhysicalMaterial).transmission > 0)) { s.transparent = false; s.depthWrite = true; } const ph = s as THREE.MeshPhysicalMaterial; if (ph.transmission > 0) { ph.transmission = 0; ph.transparent = true; ph.opacity = Math.min(ph.opacity, 0.55); }
    // สีตัวถังที่ไฟล์ไม่ระบุค่าความเป็นโลหะ (Mustang: CARPAINT) — glTF ถือเป็น 1 รถจึงเป็นโลหะสะท้อนแบบโครเมียม สีแดงหาย (ผู้ใช้แจ้ง 2569-10-15 "ควรแดงเงาลึก")
    // → สีรถทั่วไป: ไม่ใช่โลหะ ความเงามาจากชั้นเคลือบใส (clearcoat ของไฟล์) แทน
    // Panamera: ไฟล์ไม่มีชั้นเคลือบ — สีขาวมุกต้องมีเงาเคลือบแบบในภาพอ้างอิง
    if (ph.isMeshPhysicalMaterial && /PanameraSportTurismo.*Paint_Material$/.test(s.name) && !ph.clearcoat) { ph.clearcoat = 1; ph.clearcoatRoughness = 0.05; }
    if (/paint|kuzov_main/i.test(s.name) && s.metalness > 0.3) { s.metalness = 0.05; s.roughness = Math.max(s.roughness, 0.35); s.color.multiplyScalar(0.72); if (ph.isMeshPhysicalMaterial) { ph.clearcoat = 1; ph.clearcoatRoughness = 0.04; } }
    s.userData.base = s.opacity; if (vehicleEnv) { s.envMap = vehicleUltra ? null : vehicleEnv; s.envMapIntensity = envK(); } hqMats.add(s); } });
  mergeByMaterial(root); markShared(root);
  // precise: กรอบจากจุดยอดจริง — แบบเร็วใช้กรอบของชิ้นที่หมุนเอียงแล้วขยายเป็นกรอบใหญ่ (ห้าง 153 × 144 ม. ทั้งที่ของจริง 118 × 90 — ขนาดในคลังของวางเคยตั้งตามกรอบนี้ กรอบเลือกจึงใหญ่กว่าห้างที่เห็น)
  const box = new THREE.Box3().setFromObject(root, true);
  // center: ย้ายกลางฐานมาที่ 0 ด้วยกรอบเดียวกัน (เดิมห่อด้วย centered() ที่หากรอบละเอียดซ้ำอีกรอบ — mini-mart 1.76 ล้านสามเหลี่ยม ~0.25 วิต่อรอบ บล็อกหน้า)
  if (center) { const c = box.getCenter(new THREE.Vector3()); root.position.sub(new THREE.Vector3(c.x, box.min.y, c.z)); const g = new THREE.Group(); g.add(root); return { root: g as THREE.Object3D, size: box.getSize(new THREE.Vector3()) }; }
  return { root, size: box.getSize(new THREE.Vector3()) };
}
/**
 * กลางคืนหรี่ภาพอบแสงตามชื่อวัสดุของไฟล์ (แสงในไฟล์เป็นกลางวัน ไม่หรี่ = ผนังสว่างเหมือนเรืองแสงตัดกับฟ้ามืด):
 * ผนังนอกมืดลงมาก · ในร้านยังเปิดไฟ · ของประดับกลาง ๆ · วัสดุลงท้าย _E คือโคมไฟ/ป้ายไฟ คงสว่างเท่าเดิม (ให้ bloom กลางคืนจับเป็นไฟเรือง)
 */
const bakedNight = (name: string) => (/_E$/.test(name) ? 1 : /^Outside/.test(name) ? 0.12 : /^Inside/.test(name) ? 0.65 : 0.4);
/**
 * โมเดลที่อบแสงไว้แล้ว (ร้านกาแฟ Caffè Bernini — ผู้ใช้สั่ง 2569-10-15 ให้เหมือนบน Sketchfab ลายผิวห้ามแตกแบบรถรอบแรก):
 * วาดภาพอบแสงตรง ๆ ด้วย MeshBasic ไม่ผ่าน tone mapping แบบที่ Sketchfab ทำ · ไม่ทอด/รับเงา (เงาอบไว้แล้ว และ 4.8 แสนสามเหลี่ยมจะถูกวาดซ้ำใน shadow pass)
 * ไฟล์เป็นหน่วย มม. กลางไม่อยู่ที่ 0 → ห่อด้วยกลุ่มที่ย้ายกลางฐานมาที่ 0 (ขนาดใช้หน่วยเดิม campusModelHQ ย่อตาม len เอง)
 * วัสดุที่ไม่มีภาพอบแสง (กระจก ตัวเครื่องชง) คงวัสดุของไฟล์ และรับแผนที่สะท้อนเดียวกับรถ
 */
function prepBaked(src: THREE.Object3D) {
  src.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = false; m.receiveShadow = false;
    const s = m.material as THREE.MeshStandardMaterial;
    if (s.emissiveMap) { const b = new THREE.MeshBasicMaterial({ map: s.emissiveMap, side: s.side, toneMapped: false, name: s.name }); b.userData.base = 1; b.userData.night = bakedNight(s.name); b.color.setScalar(vehicleNight ? b.userData.night : 1); bakedMats.add(b); m.material = b; s.dispose(); }
    else if (s.isMeshStandardMaterial) { s.toneMapped = false; s.userData.base = s.opacity; if (vehicleEnv) { s.envMap = vehicleUltra ? null : vehicleEnv; s.envMapIntensity = envK(); } hqMats.add(s); }
  });
  mergeByMaterial(src); markShared(src);
  return centered(src);
}
/** ไฟล์ที่ไม่ได้เตรียมกลางไว้ (ดาวน์โหลดมาตรง ๆ หน่วยตามไฟล์): ห่อด้วยกลุ่มที่ย้ายกลางฐานมาที่ 0 · ขนาดใช้หน่วยเดิม campusModelHQ ย่อตาม len เอง */
function centered(src: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(src, true), c = box.getCenter(new THREE.Vector3());
  src.position.sub(new THREE.Vector3(c.x, box.min.y, c.z)); const root = new THREE.Group(); root.add(src);
  return { root, size: box.getSize(new THREE.Vector3()) };
}
/** แผนที่สะท้อนของสีรถ (ฉากสร้างจาก RoomEnvironment ครั้งเดียว) — ไม่มี = สีรถด้านลง */
export function setVehicleEnvironment(tex: THREE.Texture | null) { vehicleEnv = tex; for (const m of hqMats) { m.envMap = vehicleUltra ? null : tex; m.envMapIntensity = envK(); m.needsUpdate = true; } }
/** ฉากเป็นกลางคืนไหม — ฉากเรียกทุกครั้งที่สร้างใหม่ */
export function setVehicleNight(night: boolean) { vehicleNight = night; for (const m of hqMats) m.envMapIntensity = envK(); for (const m of bakedMats) m.color.setScalar(night ? m.userData.night : 1); }
/** เรียกเมื่อรถแบบคมชัดโหลดเสร็จ (โหลดหลังชุดหลัก) — ฉากวาดของวางใหม่อีกรอบ */
export function onHQModelsReady(f: () => void) { if (hqDone) f(); else hqListeners.push(f); }
/** เหมือน onHQModelsReady แบบ Promise (เริ่มโหลดผ่าน loadCampusModels) */
export const hqModelsReady = () => new Promise<void>((r) => onHQModelsReady(r));
/** รถแบบคมชัดหนึ่งคัน: Object3D ใหม่ (ใช้รูปทรงและวัสดุร่วม) ย่อ/ขยายให้ยาว len เมตร หน้ารถหัน +x (ธรรมเนียมของของวาง) ฐานที่ y = 0 · ยังไม่โหลด/ไม่มี = null */
/**
 * ของตกแต่งคมชัด (รถ supercar มอเตอร์ไซค์ตกแต่ง แบบบ้าน — public/models/floorplan/decor) โหลดเมื่อมีชิ้นในผังเท่านั้น (ไฟล์รวม ~40 MB ไม่ให้ทุกคนโหลด)
 * ไฟล์เตรียมแล้ว: หน่วยเมตร กลางฐานที่ 0 · รถ/มอเตอร์ไซค์ยาวตามแกน z หน้า +z · บ้านยาวตามแกน x
 * campusDecor คืน null ระหว่างโหลด (ผู้เรียกวาดรูปทรงสำรอง) แล้วเรียก onDecorReady ให้ฉากวาดของวางใหม่
 */
export const DECOR_FILES: Record<string, { file: string; along: "x" | "z" }> = {
  "sc-m4csl": { file: "sc-m4csl", along: "z" }, "sc-centenario": { file: "sc-centenario", along: "z" }, "sc-revuelto": { file: "sc-revuelto", along: "z" }, "sc-veneno": { file: "sc-veneno", along: "z" },
  "sc-p1": { file: "sc-p1", along: "z" }, "sc-750s": { file: "sc-750s", along: "z" }, "sc-sl63": { file: "sc-sl63", along: "z" }, "sc-gt3rs": { file: "sc-gt3rs", along: "z" },
  "mt-vespa2": { file: "mt-vespa2", along: "z" }, "mt-shadow": { file: "mt-shadow", along: "z" },
  "ev-dolphin": { file: "ev-dolphin", along: "z" },
  "rack3d": { file: "in-rack", along: "x" }, "desk3d-office": { file: "in-office", along: "x" }, "desk3d-pc": { file: "in-deskpc", along: "x" }, "desk3d-gaming": { file: "in-gaming", along: "x" }, "pc3d": { file: "in-pcset", along: "x" },
  "bld-mall": { file: "bld-mall", along: "x" }, "bld-bar": { file: "bld-bar", along: "x" },
  "house-modern": { file: "house-modern", along: "x" }, "house-suburban": { file: "house-suburban", along: "x" },
};
const decorScenes = new Map<string, { root: THREE.Object3D; size: THREE.Vector3 }>(), decorPending = new Map<string, Promise<void>>(), decorListeners = new Set<() => void>();
/** ฟังเมื่อของตกแต่งชิ้นใดโหลดเสร็จ — คืนฟังก์ชันเลิกฟัง */
export function onDecorReady(f: () => void) { decorListeners.add(f); return () => decorListeners.delete(f); }
/** เริ่มโหลดของตกแต่งหนึ่งชนิด (ครั้งเดียวต่อหน้า) — สำเร็จหรือโหลดไม่ได้ก็ resolve (ผู้เรียกใช้รูปทรงสำรอง) */
function startDecor(key: string): Promise<void> {
  const spec = DECOR_FILES[key]; if (!spec || decorScenes.has(key)) return Promise.resolve();
  let p = decorPending.get(key);
  if (!p) {
    p = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/models/floorplan/decor/${spec.file}.glb`)
      .then((g) => { decorScenes.set(key, prepHQ(g.scene)); decorListeners.forEach((f) => f()); })
      .catch(() => { /* โหลดไม่ได้ = รูปทรงสำรองต่อ */ });
    decorPending.set(key, p);
  }
  return p;
}
/**
 * สัตว์ที่ขยับได้ (โมเดลมีโครงกระดูก + คลิปท่า — สุนัขประจำตึก ผู้ใช้สั่ง 2569-10-16) โหลดเมื่อมีชิ้นในผังเท่านั้น
 * ไฟล์ทำจากโมเดลฐานด้วย docs/floorplan-dog/ (ทรง ลายขน ท่านอน/ยืน/นั่ง/เดิน อบลงไฟล์แล้ว) · หัวหัน +z ในไฟล์ หน่วยตามไฟล์ (ย่อตามความยาว len)
 * ไม่ผ่าน prepHQ/mergeByMaterial (รวม mesh แล้วโครงกระดูกหลุด) · สำเนาใช้รูปทรงและวัสดุร่วม (ป้าย shared — disposeTree ข้าม)
 */
export const ANIMATED_FILES: Record<string, string> = { dog: "decor/dog-semed" };
const animScenes = new Map<string, { scene: THREE.Object3D; clips: THREE.AnimationClip[]; size: THREE.Vector3 }>(), animPending = new Map<string, Promise<void>>();
function startAnimated(key: string): Promise<void> {
  const file = ANIMATED_FILES[key]; if (!file || animScenes.has(key)) return Promise.resolve();
  let p = animPending.get(key);
  if (!p) {
    p = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/models/floorplan/${file}.glb`).then((g) => {
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; const mt = m.material as THREE.MeshStandardMaterial; mt.userData.base = 1; mt.side = THREE.FrontSide; });
      markShared(g.scene);
      const box = new THREE.Box3().setFromObject(g.scene, true);
      animScenes.set(key, { scene: g.scene, clips: g.animations, size: box.getSize(new THREE.Vector3()) });
      decorListeners.forEach((f) => f());
    }).catch(() => { /* โหลดไม่ได้ = รูปทรงสำรอง */ });
    animPending.set(key, p);
  }
  return p;
}
/** สัตว์หนึ่งตัว: Object3D ใหม่ หัวหัน +x ของของวาง ยาว len เมตร ฐาน y = 0 + mixer และคลิปตามชื่อ · ยังไม่โหลด = null (เริ่มโหลดให้) */
export function campusAnimated(key: string, len: number): { obj: THREE.Object3D; mats: THREE.Material[]; mixer: THREE.AnimationMixer; clips: Record<string, THREE.AnimationClip> } | null {
  if (!detail) return null;
  const h = animScenes.get(key); if (!h) { void startAnimated(key); return null; }
  const inner = cloneSkinned(h.scene); inner.scale.multiplyScalar(len / Math.max(h.size.z, 1e-6)); inner.rotation.y = Math.PI / 2;
  const obj = new THREE.Group(); obj.add(inner); const mats: THREE.Material[] = [];
  inner.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) for (const x of ([] as THREE.Material[]).concat(m.material)) if (!mats.includes(x)) mats.push(x); });
  return { obj, mats, mixer: new THREE.AnimationMixer(inner), clips: Object.fromEntries(h.clips.map((c) => [c.name, c])) };
}
/** โหลดของตกแต่งของชนิดในผังล่วงหน้า (ภาพโหลดตอนเปิดหน้า — รอครบแล้วสร้างฉากครั้งเดียว) · ชนิดที่ไม่ใช่ของตกแต่งข้ามไป */
export const loadDecor = (keys: Iterable<string>): Promise<void> => Promise.all([...new Set(keys)].map((k) => (ANIMATED_FILES[k] ? startAnimated(k) : startDecor(k)))).then(() => {});
/** ของตกแต่งหนึ่งชิ้นยาว len เมตรตามแกน x ของของวาง (หน้ารถหัน +x) · null = ยังโหลดไม่เสร็จ/โหลดไม่ได้ (เริ่มโหลดให้) */
export function campusDecor(key: string, len: number): { obj: THREE.Object3D; mats: THREE.Material[] } | null {
  const spec = DECOR_FILES[key]; if (!spec || hqOff || !detail) return null;
  const h = decorScenes.get(key);
  if (!h) { void startDecor(key); return null; }
  const inner = h.root.clone(true);
  if (spec.along === "z") { inner.scale.setScalar(len / Math.max(h.size.z, 1e-6)); inner.rotation.y = Math.PI / 2; } else inner.scale.setScalar(len / Math.max(h.size.x, 1e-6));
  const obj = new THREE.Group(); obj.add(inner); return { obj, mats: [...hqMats] };
}

export function campusModelHQ(key: string, len: number, mid = false): { obj: THREE.Object3D; mats: THREE.Material[] } | null {
  const h = hqOff || !detail ? undefined : (mid ? midScenes : hqScenes).get(key); if (!h) return null;
  const inner = h.root.clone(true), k = len / Math.max(h.size.z, 1e-6); inner.scale.setScalar(k); inner.rotation.y = Math.PI / 2;
  const obj = new THREE.Group(); obj.add(inner); return { obj, mats: [...hqMats, ...bakedMats] };
}

/**
 * รถทั่วไปแบบคมชัด (โหมด Ultra · รถใกล้กล้อง — ผู้ใช้สั่ง 2569-10-15) โหลดเฉพาะตอนเปิด Ultra ครั้งแรก (~17 MB)
 * ไฟล์ hq/gen-*.glb เตรียมจากต้นฉบับ: ตัดชิ้นภายใน วัสดุสีตัวถังชื่อ "Paint" (ฉากลงสีต่อคัน) หน้ารถ +z กลางที่ 0 พื้น y = 0 · ไม่ลดสามเหลี่ยมตัวถัง/กระจก/ไฟ
 * Jazz และ Panamera ไม่มี (ไฟล์ต้นฉบับเปิดประตู/ฝากระโปรงค้าง · มีชิ้นยื่นนอกตัวรถ) — ใช้แบบรวมสีเหมือนเดิม
 * กระบะ (hilux) ใช้ไฟล์คมชัดของรถบริษัทตัวเดียวกัน
 */
const GEN_HQ: Record<string, string> = { "car-accord": "gen-accord", "car-civic": "gen-civic", "car-teana": "gen-teana", "car-camry": "gen-camry" };
let genPending: Promise<void> | null = null;
export const hasVehicleHQ = (key: string) => key in GEN_HQ || key === "hilux";
/** รถคมชัดทุกรุ่นคันละหนึ่ง (สีเทา) — ฉากเพิ่มเข้าฉากชั่วคราวเพื่ออุ่น shader และส่งลายผิวขึ้นการ์ดจอก่อนรถจริงเข้าใกล้กล้อง (เดิมกระตุกตอนรถคันแรกสลับเป็นแบบคมชัด) */
export function vehicleHQWarmSet(): THREE.Object3D[] {
  // แบบเต็มและแบบระยะกลาง (วัสดุ mid-solid / mid-glass เป็นคนละชุด shader — เดิมไม่ได้อุ่น รถในลานคันแรกที่เปลี่ยนเป็นแบบกลางกระตุก ~0.2 วิ)
  return [...Object.keys(GEN_HQ), "hilux"].flatMap((k) => [vehicleHQ(k, 4.6, 0x8a8d92), vehicleHQ(k, 4.6, 0x8a8d92, true)]).filter((o): o is THREE.Object3D => !!o);
}
export function loadVehicleHQ(): Promise<void> {
  if (genPending) return genPending;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  genPending = Promise.all(Object.entries(GEN_HQ).map(async ([key, file]) => { try { const g = await loader.loadAsync(`/models/floorplan/hq/${file}.glb`); hqScenes.set(key, prepHQ(g.scene)); } catch { /* ใช้แบบรวมสี */ } }))
    // แบบระยะกลาง: ลดสามเหลี่ยมหลังโหลด (ไม่ต้องโหลดไฟล์เพิ่ม) — ทำทีละคันพักระหว่างคัน ไม่บล็อกหน้าเว็บก้อนเดียว
    .then(async () => { try { await MeshoptSimplifier.ready; } catch { return; } for (const key of [...Object.keys(GEN_HQ), "hilux"]) { await new Promise((r) => setTimeout(r, 0)); buildMid(key); } });
  return genPending;
}
/**
 * รถคมชัดแบบระยะกลาง (ผู้ใช้สั่ง 2569-10-16 "LOD รถคมชัดใกล้กล้อง — fps ตก") — สร้างหลังโหลดจากโมเดลคมชัด ไม่ต้องโหลดไฟล์เพิ่ม
 * วัดบน GTX 1650 SUPER Ultra C มุมต่ำ: รถคมชัด 6 คันกิน ~5 ms/เฟรม (66 → 89 fps เมื่อปิด) และต้นทุนคือ **จำนวนคำสั่งวาด** (+155 ต่อเฟรม คันละ ~26 ชิ้นวัสดุ × เงา/AO) ไม่ใช่จำนวนสามเหลี่ยม
 * — ลดสามเหลี่ยมอย่างเดียว (1.3M → 0.47M) fps ไม่ขยับ · จึงรวมทั้งคันเหลือ 3 ชิ้น: สีตัวถัง (Paint — ลงสีต่อคันเหมือนแบบเต็ม) · ชิ้นทึบอื่นทั้งหมดรวมเป็นชิ้นเดียว
 *   สีของวัสดุ (คูณสีเฉลี่ยของลายผิว) ฝังเป็นสีจุดยอด · กระจก/ชิ้นโปร่งแสงรวมเป็นชิ้นเดียว · ลดสามเหลี่ยมเหลือราว MID_RATIO ด้วย meshoptimizer (ล็อกขอบของแต่ละชิ้น กันรอยแยก)
 * ระยะ 12–40 ม. ลายผิวเล็ก ๆ (ยาง ตราสัญลักษณ์) มองไม่เห็นอยู่แล้ว
 */
const MID_RATIO = 0.35, MID_MIN_INDEX = 3000;
const midScenes = new Map<string, { root: THREE.Object3D; size: THREE.Vector3 }>(), avgCache = new Map<THREE.Texture, THREE.Color>();
/** สีเฉลี่ยของลายผิว (ย่อภาพเหลือ 1 พิกเซล) · อ่านภาพไม่ได้ = ขาว */
function avgColor(t: THREE.Texture | null | undefined): THREE.Color {
  const w = new THREE.Color(1, 1, 1); if (!t?.image) return w;
  let c = avgCache.get(t);
  if (!c) {
    c = w;
    try { const cv = document.createElement("canvas"); cv.width = cv.height = 1; const g = cv.getContext("2d", { willReadFrequently: true }); if (g) { g.drawImage(t.image as CanvasImageSource, 0, 0, 1, 1); const [r, gg, b] = g.getImageData(0, 0, 1, 1).data; c = new THREE.Color().setRGB(r / 255, gg / 255, b / 255, THREE.SRGBColorSpace); } } catch { /* ภาพข้ามโดเมน/ยังไม่พร้อม */ }
    avgCache.set(t, c);
  }
  return c;
}
function buildMid(key: string) {
  const h = hqScenes.get(key); if (!h || midScenes.has(key) || !MeshoptSimplifier.supported) return;
  h.root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(h.root.matrixWorld).invert(), M = new THREE.Matrix4(), NM = new THREE.Matrix3(), v = new THREE.Vector3();
  type Acc = { P: number[]; N: number[]; C: number[]; I: number[] };
  const acc = (): Acc => ({ P: [], N: [], C: [], I: [] }), solid = acc(), glass = acc(), paints = new Map<THREE.Material, Acc>();
  let glassMat: THREE.MeshStandardMaterial | null = null;
  h.root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const g = m.geometry, pos = g.getAttribute("position"), nor = g.getAttribute("normal"); if (!pos || !nor) return;
    let I: Uint32Array = g.index ? new Uint32Array(g.index.array as ArrayLike<number>) : Uint32Array.from({ length: pos.count }, (_, i) => i);
    if (I.length >= MID_MIN_INDEX && pos instanceof THREE.BufferAttribute && pos.array instanceof Float32Array && pos.itemSize === 3 && pos.array.length === pos.count * 3) {
      const [out] = MeshoptSimplifier.simplify(I, pos.array, 3, Math.max(3, Math.floor((I.length * MID_RATIO) / 3) * 3), 0.02, ["LockBorder"]);
      if (out.length >= 3) I = out;
    }
    const paint = mat?.name === "Paint", see = !!mat?.transparent;
    const into = paint ? (paints.get(mat) ?? (paints.set(mat, acc()), paints.get(mat)!)) : see ? glass : solid;
    if (see && !glassMat) glassMat = mat;
    const col = paint ? new THREE.Color(1, 1, 1) : (mat?.color ?? new THREE.Color(1, 1, 1)).clone().multiply(avgColor(mat?.map));
    M.multiplyMatrices(inv, m.matrixWorld); NM.getNormalMatrix(M);
    const remap = new Map<number, number>(), base = into.P.length / 3;
    for (const k of I) {
      let r = remap.get(k);
      if (r === undefined) {
        r = base + remap.size; remap.set(k, r);
        v.fromBufferAttribute(pos, k).applyMatrix4(M); into.P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(nor, k).applyMatrix3(NM).normalize(); into.N.push(v.x, v.y, v.z);
        into.C.push(col.r, col.g, col.b);
      }
      into.I.push(r);
    }
  });
  const geo = (a: Acc) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(a.P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(a.N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(a.C, 3)); g.setIndex(a.I); g.computeBoundingSphere(); g.userData.shared = true; return g; };
  const lit = (m: THREE.MeshStandardMaterial) => { m.userData.base = m.opacity; m.userData.shared = true; if (vehicleEnv) { m.envMap = vehicleUltra ? null : vehicleEnv; m.envMapIntensity = envK(); } hqMats.add(m); return m; };
  const root = new THREE.Group(), add = (g: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) => { const mesh = new THREE.Mesh(g, mat); mesh.castShadow = shadow; mesh.receiveShadow = true; root.add(mesh); };
  for (const [mat, a] of paints) if (a.I.length) add(geo(a), mat, true);
  if (solid.I.length) add(geo(solid), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, name: "mid-solid" })), true);
  const gm = glassMat as THREE.MeshStandardMaterial | null;
  if (glass.I.length) add(geo(glass), lit(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: gm?.opacity ?? 0.5, roughness: 0.08, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true, name: "mid-glass" })), false);
  midScenes.set(key, { root, size: h.size });
}
const paintCache = new Map<string, THREE.Material>();
/**
 * รถหนึ่งคันแบบคมชัดสำหรับรถที่ขยับ/จอด (vehicleRig): หน้ารถ +z ตามธรรมเนียมของ rig ยาว len เมตร ฐาน y = 0
 * วัสดุชื่อ "Paint" แทนด้วยสำเนาสี paint (แคชต่อสี ใช้ร่วมทุกคันสีเดียวกัน) · ยังไม่โหลด = null · mid = แบบระยะกลาง (ยังไม่ได้ลด = null — ผู้เรียกใช้แบบเต็ม)
 */
export function vehicleHQ(key: string, len: number, paint: number, mid = false): THREE.Object3D | null {
  const hq = campusModelHQ(key, len, mid); if (!hq) return null;
  hq.obj.rotation.y = -Math.PI / 2;
  hq.obj.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial; if (!src || src.name !== "Paint") return;
    const ck = `${src.uuid}|${paint}`; let pm = paintCache.get(ck);
    if (!pm) { const c = src.clone(); c.color.setHex(paint); if (c.map) c.map = null; c.needsUpdate = true; hqMats.add(c); pm = c; paintCache.set(ck, pm); }
    m.material = pm;
  });
  const outer = new THREE.Group(); outer.add(hq.obj); outer.matrixAutoUpdate = false; return outer;
}

/**
 * รูปทรงของโมเดล ย่อ/ขยายให้พอดีกับของวาง (สำเนาใหม่ทุกครั้ง ผู้เรียกแปลงตำแหน่งแล้วส่งเข้า batch ได้เลย)
 * len = ความยาวตามแกน x · wid = ความกว้างตามแกน z (ไม่ใส่ = ตามสัดส่วน) · height = ความสูง (ใช้เมื่อไม่ใส่ len)
 */
export function campusModel(key: string, fit: { len?: number; wid?: number; height?: number }): ModelPart[] | null {
  const b = campusModelsReady() ? baked.get(key) : undefined; if (!b) return null;
  const s = fit.len ? fit.len / b.size.x : (fit.height ?? b.size.y) / b.size.y, sz = fit.wid ? fit.wid / b.size.z : s;
  return b.parts.map((p) => ({ mat: p.mat, color: p.color, geo: p.geo.clone().scale(s, s, sz) }));
}
