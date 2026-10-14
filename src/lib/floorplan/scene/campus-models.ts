/**
 * โมเดลสำเร็จรูป (.glb) ของของวางรอบแคมปัสบางชนิด — รถผู้บริหาร (Ford Mustang GT) รถมินิ (Cooper SE) รถของบริษัท (Toyota C-HR, Hilux หลังคาไฟเบอร์, รถตู้ Hiace Ventury, มินิบัส Coaster, กระบะตู้ทึบ TATA Xenon) ต้นไม้ (ผู้ใช้ส่งไฟล์และรูปคันจริง 2569-10-14) และพืช หิน ขอนไม้ ของชนิด "ป่า"
 * ไฟล์อยู่ที่ public/models/floorplan · ที่มาและสัญญาอนุญาตของแต่ละไฟล์อยู่ที่ CREDITS.md ในโฟลเดอร์เดียวกัน (รถเป็น CC-BY ต้องคงเครดิตไว้)
 * โหลดครั้งเดียวต่อหน้า แล้วแตกเป็นรูปทรงต่อวัสดุ ให้ buildCampusProps รวมเข้า mesh ต่อสีชุดเดียวกับของที่ปั้นด้วยโค้ด
 * (กติกา "รวมเป็น mesh เดียวต่อสี" ของ campus-env.ts ยังอยู่ — ไม่มี Mesh ต่อชิ้น ไม่มีรูปลายผิว)
 * ยังโหลดไม่เสร็จหรือโหลดไม่ได้ = campusModel คืน null แล้วผู้เรียกใช้รูปทรงที่ปั้นด้วยโค้ดแทน
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
export const GENERAL_CARS = ["car-accord", "car-civic", "car-jazz", "car-teana", "car-camry", "car-panamera"] as const;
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

function bake(root: THREE.Object3D, car: boolean, drop?: string): Baked {
  root.updateMatrixWorld(true);
  const byMat = new Map<string, { color: number; list: THREE.BufferGeometry[] }>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    if (drop) for (let n: THREE.Object3D | null = mesh; n; n = n.parent) if (n.name.startsWith(drop)) return;
    const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    if (!src.attributes.normal) src.computeVertexNormals();
    src.applyMatrix4(mesh.matrixWorld);
    const pos = src.attributes.position, nor = src.attributes.normal, mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = mats.length > 1 && src.groups.length ? src.groups : [{ start: 0, count: pos.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0] as THREE.MeshStandardMaterial, n = Math.min(gr.count, pos.count - gr.start); if (n <= 0) continue;
      // เก็บเฉพาะ position / normal / uv เป็น Float32 ให้รวมกับกล่องและทรงกระบอกของ batch() ได้ (ชุด attribute ต้องตรงกัน)
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = gr.start + i; P[i * 3] = pos.getX(k); P[i * 3 + 1] = pos.getY(k); P[i * 3 + 2] = pos.getZ(k); N[i * 3] = nor.getX(k); N[i * 3 + 1] = nor.getY(k); N[i * 3 + 2] = nor.getZ(k); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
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

/** โหลดโมเดลทั้งชุด (ครั้งเดียวต่อหน้า) — คืน true เมื่อมีโมเดลให้ใช้ · false เมื่อโหลดไม่ได้ (ผู้เรียกใช้รูปทรงเดิมต่อ) */
export function loadCampusModels(): Promise<boolean> {
  if (pending) return pending;
  const loader = new GLTFLoader();
  pending = Promise.all(Object.entries(FILES).map(async ([key, f]) => { const g = await loader.loadAsync(`/models/floorplan/${f.file}.glb`); baked.set(key, bake(g.scene, !!f.car, f.drop)); }))
    .then(() => true)
    .catch(() => { baked.clear(); return false; });
  return pending;
}

export const campusModelsReady = () => baked.size === Object.keys(FILES).length;

/**
 * รูปทรงของโมเดล ย่อ/ขยายให้พอดีกับของวาง (สำเนาใหม่ทุกครั้ง ผู้เรียกแปลงตำแหน่งแล้วส่งเข้า batch ได้เลย)
 * len = ความยาวตามแกน x · wid = ความกว้างตามแกน z (ไม่ใส่ = ตามสัดส่วน) · height = ความสูง (ใช้เมื่อไม่ใส่ len)
 */
export function campusModel(key: string, fit: { len?: number; wid?: number; height?: number }): ModelPart[] | null {
  const b = campusModelsReady() ? baked.get(key) : undefined; if (!b) return null;
  const s = fit.len ? fit.len / b.size.x : (fit.height ?? b.size.y) / b.size.y, sz = fit.wid ? fit.wid / b.size.z : s;
  return b.parts.map((p) => ({ mat: p.mat, color: p.color, geo: p.geo.clone().scale(s, s, sz) }));
}
