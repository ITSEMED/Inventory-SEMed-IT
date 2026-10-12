/**
 * สภาพแวดล้อมของแคมปัสโรงพยาบาลในฉากผังอาคาร — ถนน ลานจอดรถ ที่ว่าง บ้านข้างเคียง เสาไฟ และผิวนอกของอาคาร 111 / 115 / 123
 * วาดตามภาพดาวเทียมและ Street View ของ Google Maps (ดู 2569-10-12) รอบพิกัดที่ผู้ใช้ให้ — เป็นภาพประกอบให้จำสถานที่ได้ ไม่ใช่แบบก่อสร้าง
 * หน่วย = เมตรโดยประมาณ จุดกำเนิด = กึ่งกลางอาคาร 115 · +x ตะวันออก · +z ใต้ (ตำแหน่งอาคารอยู่ที่ CAMPUS_POS ใน ../floor-view.pure.ts ต้องแก้คู่กัน)
 * ผิวนอกของอาคาร (buildBuildingSkin) อยู่ในพิกัดของแผ่นชั้น 26 × 15 และหมุนตามอาคาร — เห็นเฉพาะระดับแคมปัส พอเข้าอาคารฉากจะจางออก
 * ของที่ขยับ (live): มอเตอร์ไซค์ส่งเอกสาร 1 คัน รถเก๋ง 4 คัน รถกระบะ 1 คัน รถตู้ 1 คัน และมอเตอร์ไซค์ 2 คันวิ่งในซอย และพนักงาน 6 คนเดินส่งงานระหว่าง 3 อาคาร (ตัวคนชุดเดียวกับในชั้น — people.ts) — เป็นภาพประกอบ เห็นเฉพาะระดับแคมปัส
 *   คนเริ่มและจบในตัวอาคาร (ผิวนอกบังไว้) เดินตามไหล่ทางและทางเชื่อม · ลดการเคลื่อนไหว = ไม่มีรถและคนเดิน
 * ทุกชิ้นรวมเป็น mesh เดียวต่อสี (ห้ามสร้าง Mesh ต่อชิ้น) · ลายผนังวาดด้วย canvas ไม่มีไฟล์รูป
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Pt } from "../floor-walk.pure";
import { buildCrowd, type CrowdColors, type PersonSpec } from "./people";
import { CAMPUS_PROP_BY_TYPE, parkingBays, type CampusProp } from "../campus-props.pure";
import { B111 } from "../floor-view.pure";

type Mat = THREE.Material & { opacity: number };
/** live = ของที่ขยับ (ฉากซ่อนเมื่อออกจากระดับแคมปัส) · update เรียกทุกเฟรมเมื่อ live แสดงอยู่ */
/** สีพื้นดินรอบแคมปัส (ฉากใช้แทนพื้นตารางเมื่อมีสภาพแวดล้อม) */
export const campusLand = (dark: boolean) => (dark ? 0x141c18 : 0xdfe6d6);
export interface EnvPart { group: THREE.Group; mats: Mat[]; live?: THREE.Object3D[]; update?: (ts: number, dt: number) => void }

/** เส้นทางเดินส่งงาน (พิกัดของแคมปัส): จุดแรกและจุดท้ายอยู่ในตัวอาคาร */
const ROUTE_115_111: Pt[] = [[8, 2], [12.6, 6], [15.3, 8.3], [15.3, -6], [21.9, -7.5], [27, -8], [31, -12], [35, -18]];
const ROUTE_115_123: Pt[] = [[6, 3], [12.6, 6], [13.2, 9.7], [-31.1, 9.7], [-31.1, 47.6], [-26, 48], [-12, 48]];
const ROUTE_111_123: Pt[] = [[36, -26], [31, -12], [27, -8], [21.9, -7.5], [21.8, 9.6], [15.6, 13.4], [-31.1, 13.4], [-31.1, 48.4], [-26, 48], [-18, 50]];
const WALKERS: { route: Pt[]; back: boolean; sit: number; stay: number; ph: number; look: number }[] = [
  { route: ROUTE_115_111, back: false, sit: 9, stay: 12, ph: 4, look: 3 }, { route: ROUTE_115_111, back: true, sit: 14, stay: 9, ph: 31, look: 8 },
  { route: ROUTE_115_123, back: false, sit: 11, stay: 14, ph: 9, look: 13 }, { route: ROUTE_115_123, back: true, sit: 16, stay: 10, ph: 52, look: 6 },
  { route: ROUTE_111_123, back: false, sit: 13, stay: 12, ph: 20, look: 21 }, { route: ROUTE_115_111, back: false, sit: 18, stay: 8, ph: 47, look: 10 },
];
/** รถในซอย (ขับชิดซ้าย): x ของเลน · ทิศ (1 = ลงใต้) · ความเร็ว หน่วยต่อวินาที · รอบ (วินาที) — นอกช่วงที่วิ่งผ่านรถไม่อยู่ในฉาก */
const TRAFFIC: { kind: "car" | "pickup" | "van" | "bike"; x: number; dir: 1 | -1; speed: number; period: number; ph: number; color: number }[] = [
  { kind: "car", x: 17.25, dir: -1, speed: 7.5, period: 34, ph: 2, color: 0 }, { kind: "car", x: 19.75, dir: 1, speed: 6.5, period: 43, ph: 15, color: 2 },
  { kind: "car", x: -34.75, dir: -1, speed: 6, period: 49, ph: 6, color: 1 }, { kind: "car", x: -32.25, dir: 1, speed: 7, period: 57, ph: 33, color: 3 },
  { kind: "pickup", x: 19.75, dir: 1, speed: 6, period: 61, ph: 40, color: 4 }, { kind: "van", x: 17.25, dir: -1, speed: 6.5, period: 67, ph: 22, color: 0 },
  { kind: "bike", x: 16.5, dir: -1, speed: 9, period: 29, ph: 11, color: 2 }, { kind: "bike", x: -31.7, dir: 1, speed: 8, period: 37, ph: 21, color: 3 },
];
/** ซอยทั้งสองยาวออกไปทางเหนือและใต้ของแคมปัส (ภาพดาวเทียม: เป็นหมู่บ้านต่อเนื่องทั้งสองทิศ) */
const ROAD_Z0 = -150, ROAD_LEN = 290, ROAD_MID = ROAD_Z0 + ROAD_LEN / 2;
/** เส้นทางของมอเตอร์ไซค์ส่งเอกสาร: มุมตะวันออกเฉียงใต้ของ 115 → ทางเชื่อม → ซอย 40 → หน้าประตู 123 */
const BIKE_ROUTE: Pt[] = [[13.6, 11.2], [-32.4, 11.2], [-32.4, 46.5]];
/** คนเดินระหว่างอาคารวาดใหญ่กว่าสัดส่วนจริง ให้เห็นได้เมื่อมองทั้งแคมปัส */
const WALKER_SCALE = 1.8;

function colors(dark: boolean) {
  return dark
    ? { road: 0x1d2128, patch: 0x171a20, land: 0x141c18, mark: 0x7d838c, grass: 0x173322, lot: 0x232831, walk: 0x3a4049, hedge: 0x1e5a38, tree: 0x1f7a58, trunk: 0x5a4632, wall: 0x596170, roofGrey: 0x343a44, roofRed: 0x5e3128, pole: 0x4a4f58, wire: 0x6a7078, glass: 0x1a2330, white: 0x8f96a3, wood: 0x5a4332, tint: 0x8f96a3, cars: [0x8d939c, 0x5b616b, 0x7a2f2c, 0x2f4f86, 0x3a3f47] }
    : { road: 0x858b93, patch: 0x767c84, land: 0xdfe6d6, mark: 0xf4f4ee, grass: 0xa5cf96, lot: 0x9aa0a8, walk: 0xd3d8de, hedge: 0x4f9f60, tree: 0x35a87c, trunk: 0x8a6a48, wall: 0xf1eee8, roofGrey: 0x8e939b, roofRed: 0xa9584a, pole: 0x7b8088, wire: 0x4a4f58, glass: 0x33414f, white: 0xf7f7f4, wood: 0x8a6240, tint: 0xffffff, cars: [0xf2f3f5, 0xb9bec6, 0xc0413b, 0x3f6fc4, 0x40454d] };
}

/** กองรูปทรงตามสี แล้วรวมเป็น mesh เดียวต่อสี — flat = แผ่นราบบนพื้น (ไม่ทอดเงา) */
function batch() {
  const cast = new Map<number, THREE.BufferGeometry[]>(), flat = new Map<number, THREE.BufferGeometry[]>();
  const put = (map: Map<number, THREE.BufferGeometry[]>, color: number, geo: THREE.BufferGeometry) => { const l = map.get(color); if (l) l.push(geo); else map.set(color, [geo]); };
  return {
    box(w: number, h: number, d: number, x: number, y0: number, z: number, color: number, rotY = 0, isFlat = false) {
      const geo = new THREE.BoxGeometry(w, h, d); if (rotY) geo.rotateY(rotY);
      put(isFlat ? flat : cast, color, geo.translate(x, y0 + h / 2, z));
    },
    cyl(r: number, h: number, x: number, y0: number, z: number, color: number, rTop = r) { put(cast, color, new THREE.CylinderGeometry(rTop, r, h, 12).translate(x, y0 + h / 2, z)); },
    ball(r: number, x: number, y: number, z: number, color: number) { put(cast, color, new THREE.SphereGeometry(r, 12, 9).translate(x, y, z)); },
    /** หลังคาปั้นหยา: ฐานสี่เหลี่ยม w × d ยอดสูง h */
    hip(w: number, h: number, d: number, x: number, y0: number, z: number, color: number) {
      put(cast, color, new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).scale(w, h, d).translate(x, y0 + h / 2, z));
    },
    geo(color: number, g: THREE.BufferGeometry, isFlat = false) { put(isFlat ? flat : cast, color, g); },
    build(part: EnvPart) {
      for (const [map, shadow] of [[cast, true], [flat, false]] as const) for (const [color, list] of map) {
        const mat = new THREE.MeshLambertMaterial({ color }); mat.userData.base = 1; part.mats.push(mat as Mat);
        const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = shadow; m.receiveShadow = true; part.group.add(m); list.forEach((g) => g.dispose());
      }
    },
  };
}

type Parts = Map<string, THREE.BufferGeometry[]>;
const DARK_PART = 0x1c1f24, LAMP = 0xfff3c4, TAIL = 0xd9302c;
function partKit() {
  const m: Parts = new Map(), add = (k: string, g: THREE.BufferGeometry) => { const l = m.get(k); if (l) l.push(g); else m.set(k, [g]); };
  return {
    m,
    box: (k: string, w: number, h: number, d: number, x: number, y0: number, z: number) => add(k, new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z)),
    wheel: (r: number, w: number, x: number, z: number) => { add("dark", new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, r, z)); add("hub", new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.02, 10).rotateZ(Math.PI / 2).translate(x, r, z)); },
    ball: (k: string, r: number, x: number, y: number, z: number) => add(k, new THREE.SphereGeometry(r, 10, 8).translate(x, y, z)),
  };
}
/** รถเก๋ง: หน้ารถหัน +z พื้นล้ออยู่ที่ y = 0 · ชิ้นแยกตามสี paint (สีรถ) glass dark hub lamp tail */
function carParts(): Parts {
  const k = partKit();
  k.box("paint", 1.8, 0.48, 4.2, 0, 0.3, 0); k.box("paint", 1.72, 0.08, 1.25, 0, 0.78, 1.4); k.box("paint", 1.72, 0.08, 0.75, 0, 0.78, -1.7);
  k.box("glass", 1.6, 0.42, 2.3, 0, 0.78, -0.22); k.box("paint", 1.56, 0.07, 1.95, 0, 1.2, -0.22);
  for (const x of [-0.78, 0.78]) for (const z of [-1.3, -0.22, 0.86]) k.box("paint", 0.07, 0.42, 0.09, x, 0.78, z);
  k.box("dark", 1.84, 0.2, 0.14, 0, 0.24, 2.08); k.box("dark", 1.84, 0.2, 0.14, 0, 0.24, -2.08); k.box("dark", 1.0, 0.14, 0.04, 0, 0.5, 2.11);
  for (const x of [-0.62, 0.62]) { k.box("lamp", 0.38, 0.14, 0.06, x, 0.56, 2.1); k.box("tail", 0.38, 0.14, 0.06, x, 0.58, -2.1); k.box("paint", 0.16, 0.1, 0.12, x * 1.56, 0.82, 0.78); }
  for (const x of [-0.84, 0.84]) for (const z of [-1.35, 1.35]) k.wheel(0.34, 0.26, x, z);
  return k.m;
}
/** รถกระบะ 4 ประตู: ห้องโดยสารอยู่ครึ่งหน้า กระบะเปิดด้านหลัง */
function pickupParts(): Parts {
  const k = partKit();
  k.box("paint", 1.86, 0.5, 5.0, 0, 0.36, 0); k.box("paint", 1.78, 0.1, 1.3, 0, 0.86, 1.8);
  k.box("glass", 1.66, 0.46, 2.1, 0, 0.86, 0.1); k.box("paint", 1.62, 0.07, 1.9, 0, 1.32, 0.1);
  for (const x of [-0.81, 0.81]) for (const z of [-0.92, 0.1, 1.12]) k.box("paint", 0.07, 0.46, 0.09, x, 0.86, z);
  for (const x of [-0.89, 0.89]) k.box("paint", 0.08, 0.36, 1.5, x, 0.86, -1.72); k.box("paint", 1.86, 0.36, 0.08, 0, 0.86, -2.46); k.box("dark", 1.7, 0.03, 1.46, 0, 0.87, -1.72);
  k.box("dark", 1.9, 0.22, 0.16, 0, 0.3, 2.5); k.box("dark", 1.9, 0.22, 0.16, 0, 0.3, -2.52); k.box("dark", 1.1, 0.18, 0.04, 0, 0.58, 2.51);
  for (const x of [-0.66, 0.66]) { k.box("lamp", 0.4, 0.16, 0.06, x, 0.62, 2.5); k.box("tail", 0.14, 0.3, 0.06, x * 1.3, 0.66, -2.5); k.box("paint", 0.18, 0.12, 0.14, x * 1.5, 0.92, 1.2); }
  for (const x of [-0.86, 0.86]) for (const z of [-1.6, 1.62]) k.wheel(0.4, 0.28, x, z);
  return k.m;
}
/** รถตู้: ตัวถังสูงทรงกล่อง กระจกรอบคัน */
function vanParts(): Parts {
  const k = partKit();
  k.box("paint", 1.9, 1.5, 4.9, 0, 0.34, -0.1); k.box("paint", 1.84, 0.5, 0.5, 0, 0.34, 2.5); k.box("paint", 1.8, 0.06, 4.5, 0, 1.84, -0.2);
  k.box("glass", 1.7, 0.6, 0.06, 0, 1.12, 2.36); k.box("glass", 1.6, 0.5, 0.06, 0, 1.2, -2.56);
  for (const x of [-0.96, 0.96]) { for (const z of [-1.7, -0.5, 0.7]) k.box("glass", 0.04, 0.5, 1.0, x, 1.18, z); k.box("glass", 0.04, 0.5, 0.6, x, 1.18, 1.7); k.box("dark", 0.02, 1.1, 0.03, x, 0.5, 0.1); k.box("paint", 0.2, 0.14, 0.14, x * 1.08, 1.1, 2.1); }
  k.box("dark", 1.94, 0.24, 0.16, 0, 0.28, 2.74); k.box("dark", 1.94, 0.24, 0.16, 0, 0.28, -2.56); k.box("dark", 1.0, 0.16, 0.04, 0, 0.56, 2.76);
  for (const x of [-0.68, 0.68]) { k.box("lamp", 0.36, 0.18, 0.06, x, 0.62, 2.75); k.box("tail", 0.14, 0.5, 0.06, x * 1.3, 0.9, -2.56); }
  for (const x of [-0.88, 0.88]) for (const z of [-1.6, 1.7]) k.wheel(0.38, 0.28, x, z);
  return k.m;
}
const VEHICLE: Record<"car" | "pickup" | "van", () => Parts> = { car: carParts, pickup: pickupParts, van: vanParts };
/** มอเตอร์ไซค์พร้อมคนขี่: ชิ้นแยกตามสี paint (สีรถ) dark hub lamp tail rider (เสื้อ) skin */
function bikeParts(): Parts {
  const k = partKit();
  k.wheel(0.3, 0.1, 0, 0.66); k.wheel(0.3, 0.1, 0, -0.62);
  k.box("paint", 0.24, 0.3, 1.0, 0, 0.3, 0); k.box("paint", 0.3, 0.22, 0.36, 0, 0.5, 0.42); k.box("dark", 0.28, 0.1, 0.62, 0, 0.62, -0.22); k.box("dark", 0.08, 0.6, 0.08, 0, 0.32, 0.62);
  k.box("dark", 0.56, 0.05, 0.05, 0, 0.96, 0.56); k.box("lamp", 0.16, 0.13, 0.06, 0, 0.78, 0.7); k.box("tail", 0.12, 0.08, 0.04, 0, 0.62, -0.56);
  k.box("rider", 0.38, 0.52, 0.26, 0, 0.72, -0.14); k.box("rider", 0.52, 0.1, 0.44, 0, 1.04, 0.2); k.box("dark", 0.36, 0.18, 0.5, 0, 0.56, 0.06);
  k.ball("skin", 0.13, 0, 1.38, -0.06); k.ball("paint", 0.17, 0, 1.44, -0.1);
  return k.m;
}

export function buildCampusEnv(dark: boolean, people: CrowdColors, still: boolean): EnvPart {
  const K = colors(dark), part: EnvPart = { group: new THREE.Group(), mats: [] }, b = batch();
  // ถนน: ซอยคุ้มเกล้าเจริญสุข 2 (ตะวันออกของ 115) · ซอยรังสิต-นครนายก 40 (ตะวันตก) · ทางเชื่อมด้านใต้ของ 115
  b.box(5.5, 0.05, ROAD_LEN, 18.5, -0.3, ROAD_MID, K.road, 0, true); b.box(5, 0.05, ROAD_LEN, -33.5, -0.3, ROAD_MID, K.road, 0, true); b.box(52, 0.05, 4.5, -7.5, -0.3, 11.5, K.road, 0, true);
  for (let z = ROAD_Z0 + 4; z < ROAD_Z0 + ROAD_LEN; z += 6) { b.box(0.16, 0.012, 2.4, 18.5, -0.245, z, K.mark, 0, true); b.box(0.16, 0.012, 2.4, -33.5, -0.245, z, K.mark, 0, true); }
  // ขอบทางและเส้นขอบถนน · ทางม้าลายที่ปากทางเชื่อมและหน้า 111 · ฝาท่อ · รอยปะผิวถนน
  for (const [cx, w] of [[18.5, 5.5], [-33.5, 5]] as const) for (const sgn of [-1, 1]) { b.box(0.45, 0.14, ROAD_LEN, cx + sgn * (w / 2 + 0.22), -0.3, ROAD_MID, K.walk, 0, true); b.box(0.1, 0.012, ROAD_LEN, cx + sgn * (w / 2 - 0.25), -0.245, ROAD_MID, K.mark, 0, true); }
  for (const sgn of [-1, 1]) b.box(46, 0.14, 0.45, -7.5, -0.3, 11.5 + sgn * 2.47, K.walk, 0, true);
  for (let i = 0; i < 6; i++) { b.box(0.45, 0.012, 3, 16.2 + i * 0.9, -0.243, 9.5 - 0.0, K.mark, 0, true); b.box(0.45, 0.012, 3, 16.2 + i * 0.9, -0.243, -8.5, K.mark, 0, true); }
  for (const [x, z] of [[18.9, -30], [17.8, 30], [-33.2, 20], [-34, -25], [-5, 11.8]] as const) b.cyl(0.42, 0.012, x, -0.25, z, K.pole);
  for (const [x, z, w, d] of [[19.4, 44, 1.6, 3.4], [17.6, -48, 1.4, 2.6], [-33, 58, 1.8, 3], [-14, 12.2, 3.2, 1.2]] as const) b.box(w, 0.006, d, x, -0.249, z, K.patch, 0, true);
  // มอเตอร์ไซค์จอดเรียงหน้า 115
  for (let i = 0; i < 4; i++) for (const [key, list] of bikeParts()) { if (key === "rider" || key === "skin") continue; for (const g of list) b.geo(key === "paint" ? K.cars[(i + 2) % K.cars.length] : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.rotateY(Math.PI / 2).translate(12.2, -0.25, 8.3 - 0.0 - i * 0.0 + 0).translate(-i * 0.85, 0, 0)); }
  // ที่ว่างด้านเหนือของ 115 และลานจอดรถฝั่งตรงข้ามถนน
  b.box(42, 0.04, 40, -7, -0.3, -31.5, K.grass, 0, true); b.box(42, 0.04, 22, -7, -0.3, 26, K.grass, 0, true);
  b.box(18.5, 0.05, 46, 31.5, -0.3, 37, K.lot, 0, true);
  for (let i = 0; i < 14; i++) for (const [x, face] of [[26.4, 1], [36.6, -1]] as const) {
    const z = 16.5 + i * 3.1;
    b.box(4.6, 0.012, 0.12, x, -0.245, z - 1.55, K.mark, 0, true);
    if ((i * 7 + (face > 0 ? 3 : 5)) % 5 === 0) continue;
    const c = K.cars[(i * 3 + (face > 0 ? 0 : 2)) % K.cars.length];
    for (const [key, list] of VEHICLE[i % 5 === 1 ? "pickup" : i % 7 === 3 ? "van" : "car"]()) for (const g of list) b.geo(key === "paint" ? c : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.rotateY(face > 0 ? -Math.PI / 2 : Math.PI / 2).translate(x, -0.25, z));
  }
  // บ้านข้างเคียง: หมู่บ้านฝั่งตะวันตกของซอย 40 (หลังคาเทา) และฝั่งตะวันออก (หลังคาแดง/เทา)
  const house = (x: number, z: number, roof: number, w = 9, d = 9) => { b.box(w, 5.2, d, x, -0.25, z, K.wall); b.hip(w + 1.4, 2.6, d + 1.4, x, 4.95, z, roof); };
  for (let i = 0; i < 21; i++) for (const x of [-45, -57.5, -70]) house(x, -140 + i * 13.2, K.roofGrey, 9.5, 9);
  // ฝั่งตะวันออก: อาคารใหญ่หลังคาเข้มติดกับ 111 ทางตะวันออกเฉียงเหนือ · บ้านเรียงแถวถัดลงมาทางใต้ และหมู่บ้านด้านเหนือของลานจอด
  b.box(30, 7, 22, 67, -0.25, -66, K.wall); b.hip(32, 3.4, 24, 67, 6.75, -66, K.roofGrey); b.box(18, 7, 30, 61, -0.25, -40, K.wall); b.hip(20, 3.2, 32, 61, 6.75, -40, K.roofGrey);
  for (let i = 0; i < 9; i++) for (const x of [56, 68.5, 81]) house(x, -11 + i * 15.5, (i + (x > 60 ? 1 : 0)) % 3 ? K.roofGrey : K.roofRed, 9.5, 10.5);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) house(30 + i * 11.5, -100 - r * 16, (i + r) % 4 ? K.roofGrey : K.roofRed, 9, 10);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) house(-22 + i * 11.5, -100 - r * 16, K.roofGrey, 9, 10);
  // ด้านใต้: บ้านสองฝั่งซอยถัดจากลานจอดและอาคาร 123
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) house(-22 + i * 11.5, 78 + r * 15, (i + r) % 3 ? K.roofGrey : K.roofRed, 9, 10);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 2; i++) house(28 + i * 11.5, 78 + r * 15, K.roofGrey, 9, 10);
  // รั้วและแนวไม้พุ่ม: 115 (รั้วโปร่ง + ไม้พุ่มริมถนน) · 111 (แนวไม้พุ่มหน้าอาคาร)
  // มุมตะวันออกเฉียงใต้ของ 115 เว้นไว้เป็นทางเข้าออก (เส้นทางเดินของคนผ่านตรงนี้)
  b.box(0.1, 1.1, 12, 14.9, -0.25, -2.3, K.walk); b.box(0.9, 0.95, 11, 14.2, -0.25, -2.6, K.hedge); b.box(24, 1.1, 0.1, -1.5, -0.25, 8.9, K.walk);
  b.box(1.1, 1.35, 27, 27.4, -0.25, -22.5, K.hedge);
  // ทางเข้าลานจอด: ป้อมยาม ไม้กั้น · รถพยาบาลจอดหน้าอาคาร 111 · หม้อแปลงบนเสาคู่หน้า 111 (เห็นใน Street View)
  b.box(2.2, 2.5, 2.2, 23.6, -0.25, 15.4, K.white); b.box(2.8, 0.18, 2.8, 23.6, 2.25, 15.4, K.roofGrey); b.box(1.4, 0.9, 0.06, 23.6, 1.0, 16.52, K.glass);
  b.cyl(0.14, 1.1, 22.5, -0.25, 17.4, K.pole); for (let i = 0; i < 6; i++) b.box(0.12, 0.12, 0.75, 22.5, 0.78, 17.8 + i * 0.75, i % 2 ? K.white : K.roofRed);
  b.box(2, 1.5, 5, 24.6, 0.15, -20, K.white); b.box(2.04, 0.28, 5.04, 24.6, 0.75, -20, K.roofRed); b.box(1.8, 0.7, 1.4, 24.6, 1.0, -22.1, K.glass); b.box(1.2, 0.18, 0.4, 24.6, 1.65, -21.4, 0x2f7fd6);
  for (const z of [-21.6, -18.4]) for (const x of [23.7, 25.5]) b.cyl(0.36, 0.3, x, -0.2, z, K.glass);
  for (const z of [-35.5, -33.3]) b.cyl(0.2, 8, 25.8, -0.25, z, K.pole, 0.15); b.box(0.3, 0.2, 2.6, 25.8, 4.6, -34.4, K.pole); b.box(1.2, 1.5, 1.4, 25.8, 4.8, -34.4, K.walk); b.box(0.3, 0.16, 2.6, 25.8, 7, -34.4, K.pole);
  // ต้นไม้ในที่ว่างและริมลานจอด
  ([[-20, -42, 1.2], [-8, -30, 1], [4, -45, 1.3], [-14, -19, 0.9], [8, -24, 1.1], [-24, -27, 1], [-22, 36, 1], [10, 35, 1.1], [44.5, 8, 1.1], [45, 60, 1.2], [-37, -66, 1.1], [-4, -84, 1.1], [12, -128, 1], [46, -86, 1.2], [-26, 70, 1], [8, 108, 1.1], [44, 96, 1], [-38, 118, 1.2], [26, -132, 1]] as const).forEach(([x, z, s]) => {
    b.cyl(0.32 * s, 2.6 * s, x, -0.25, z, K.trunk, 0.24 * s); b.ball(2.3 * s, x, 3.6 * s, z, K.tree); b.ball(1.5 * s, x + 1.1 * s, 2.9 * s, z + 0.6 * s, K.tree);
  });
  // เสาไฟและสายไฟริมซอยคุ้มเกล้าเจริญสุข 2
  const poles: THREE.Vector3[] = [];
  for (let z = -144.4; z <= 124; z += 20.6) { b.cyl(0.2, 9, 22.1, -0.25, z, K.pole, 0.14); b.box(2.3, 0.14, 0.14, 22.1, 7.9, z, K.pole); b.box(1.5, 0.12, 0.12, 22.1, 7, z, K.pole); poles.push(new THREE.Vector3(22.1, 8.05, z)); }
  b.build(part);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < poles.length - 1; i++) for (const [dx, dy] of [[-1, 0], [0, 0], [1, 0], [-0.6, -0.9], [0.6, -0.9]]) {
    const a = poles[i].clone().add(new THREE.Vector3(dx, dy, 0)), c = poles[i + 1].clone().add(new THREE.Vector3(dx, dy, 0)), mid = a.clone().lerp(c, 0.5); mid.y -= 0.7;
    pts.push(a, mid, mid, c);
  }
  const wire = new THREE.LineBasicMaterial({ color: K.wire }); wire.userData.base = 0.8; part.mats.push(wire as Mat);
  part.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), wire));
  // กลางคืน: โคมไฟบนเสาริมซอยสว่าง
  if (dark) {
    const glow = new THREE.MeshBasicMaterial({ color: 0xffe2a0 }); glow.userData.base = 1; part.mats.push(glow as Mat);
    part.group.add(new THREE.Mesh(mergeGeometries(poles.map((p) => new THREE.SphereGeometry(0.42, 10, 8).translate(p.x - 1.6, 6.6, p.z))), glow));
  }
  // ป้ายชื่อโรงพยาบาลริมซอย หน้าอาคาร 115 (สองหน้า)
  const sign = new THREE.MeshLambertMaterial({ map: signTex(), color: K.tint }); sign.userData.base = 1; part.mats.push(sign as Mat);
  for (const [x, ry] of [[15.36, Math.PI / 2], [15.24, -Math.PI / 2]] as const) { const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), sign); m.position.set(x, 2.3, 5.4); m.rotation.y = ry; part.group.add(m); }
  const frame = new THREE.MeshLambertMaterial({ color: K.pole }); frame.userData.base = 1; part.mats.push(frame as Mat);
  const fg = mergeGeometries([new THREE.BoxGeometry(0.1, 1.7, 6.5).translate(15.3, 2.3, 5.4), new THREE.CylinderGeometry(0.1, 0.1, 1.7, 8).translate(15.3, 0.6, 3), new THREE.CylinderGeometry(0.1, 0.1, 1.7, 8).translate(15.3, 0.6, 7.8)]);
  const fm = new THREE.Mesh(fg, frame); fm.castShadow = true; part.group.add(fm);
  if (still) return part;

  // รถและมอเตอร์ไซค์: ชิ้นส่วนรวมเป็น InstancedMesh ต่อสี (สีต่อคันอยู่ใน instanceColor) ย้ายตำแหน่งทุกเฟรม
  const liveMat = new THREE.MeshLambertMaterial({ color: 0xffffff }); liveMat.userData.base = 1; part.mats.push(liveMat as Mat);
  const col = new THREE.Color(), live: THREE.Object3D[] = [];
  const fleet = (parts: Parts, paints: number[], rider: number[]) => {
    const meshes = [...parts].map(([key, list]) => {
      const im = new THREE.InstancedMesh(mergeGeometries(list), liveMat, paints.length); list.forEach((g) => g.dispose()); im.castShadow = true; im.frustumCulled = false;
      paints.forEach((p, i) => im.setColorAt(i, col.setHex(key === "paint" ? p : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : key === "rider" ? rider[i % rider.length] : key === "skin" ? people.skin[i % people.skin.length] : DARK_PART)));
      live.push(im); return im;
    });
    return (i: number, m: THREE.Matrix4) => { for (const im of meshes) { im.setMatrixAt(i, m); im.instanceMatrix.needsUpdate = true; } };
  };
  const bikes = TRAFFIC.filter((t) => t.kind === "bike");
  const fleets = (["car", "pickup", "van"] as const).map((kind) => { const list = TRAFFIC.filter((t) => t.kind === kind); return { list, set: fleet(VEHICLE[kind](), list.map((c) => K.cars[c.color]), people.shirt) }; });
  const setBike = fleet(bikeParts(), [...bikes.map((c) => K.cars[c.color]), K.roofRed], people.shirt);
  const specs: PersonSpec[] = WALKERS.map((w) => {
    const path = w.back ? [...w.route].reverse() : w.route, len = [0];
    for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    return { path, len, seat: path[0], seatYaw: 0, sit: w.sit, stay: w.stay, ph: w.ph, look: w.look };
  });
  const crowd = buildCrowd(specs, liveMat, people, WALKER_SCALE), mtx = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const bikeLen = [0]; for (let i = 1; i < BIKE_ROUTE.length; i++) bikeLen.push(bikeLen[i - 1] + Math.hypot(BIKE_ROUTE[i][0] - BIKE_ROUTE[i - 1][0], BIKE_ROUTE[i][1] - BIKE_ROUTE[i - 1][1]));
  const bikeTot = bikeLen[bikeLen.length - 1], bikeRun = bikeTot / 5.5, bikeCycle = (bikeRun + 14) * 2;
  part.live = [...live, ...crowd.meshes]; part.group.add(...part.live);
  /** วิ่งผ่านซอยตามรอบ: นอกช่วงที่อยู่บนถนนไม่วาด */
  const through = (t: (typeof TRAFFIC)[number], ts: number) => {
    // รอบในตารางตั้งไว้ตอนซอยยาว 145 หน่วย — ซอยยาวขึ้นเท่าตัว รอบจึงคูณสอง (ไม่งั้นรถวนกลับมาโผล่กลางซอย)
    const d = ((ts + t.ph) % (t.period * 2)) * t.speed;
    return d < ROAD_LEN ? mtx.makeRotationY(t.dir > 0 ? 0 : Math.PI).setPosition(t.x, -0.25, t.dir > 0 ? ROAD_Z0 + d : ROAD_Z0 + ROAD_LEN - d) : zero;
  };
  part.update = (ts, dt) => {
    for (const fl of fleets) fl.list.forEach((c, i) => fl.set(i, through(c, ts)));
    bikes.forEach((c, i) => setBike(i, through(c, ts)));
    // มอเตอร์ไซค์ส่งเอกสาร: วิ่งไป จอด 14 วิ วิ่งกลับ จอด 14 วิ
    const bu = (ts + 7) % bikeCycle, half = bikeRun + 14, back = bu >= half, t = Math.min(1, (back ? bu - half : bu) / bikeRun), run = (back ? 1 - t : t) * bikeTot;
    let k = 1; while (k < bikeLen.length - 1 && bikeLen[k] < run) k++;
    const p0 = BIKE_ROUTE[k - 1], p1 = BIKE_ROUTE[k], q = (run - bikeLen[k - 1]) / (bikeLen[k] - bikeLen[k - 1] || 1), sg = back ? -1 : 1;
    setBike(bikes.length, mtx.makeRotationY(Math.atan2((p1[0] - p0[0]) * sg, (p1[1] - p0[1]) * sg)).setPosition(p0[0] + (p1[0] - p0[0]) * q, -0.25, p0[1] + (p1[1] - p0[1]) * q));
    crowd.update(ts, dt, false);
  };
  part.update(0, 0.016);
  return part;
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  draw(cv.getContext("2d")!);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
/** หน้าต่างที่เปิดไฟตอนกลางคืน (ภาพสำหรับ emissiveMap: พื้นดำ หน้าต่างที่สว่างเป็นสีเหลืองนวล) */
const litTex = (floors: number, cols: number) => canvasTexture(64 * cols, 128 * floors, (c) => {
  c.fillStyle = "#000"; c.fillRect(0, 0, 64 * cols, 128 * floors);
  for (let f = 0; f < floors; f++) for (let i = 0; i < cols; i++) if ((f * 7 + i * 13 + ((f + i) % 3)) % 5 < 2) { c.fillStyle = (f + i) % 4 ? "#f6d58a" : "#cfe3ff"; c.fillRect(i * 64 + 12, f * 128 + 34, 40, 52); }
});
/** ผนังมีแถวหน้าต่างชั้นละแถว */
const windowsTex = (floors: number, cols: number, wall: string, glass: string, band: string) => canvasTexture(64 * cols, 128 * floors, (c) => {
  c.fillStyle = wall; c.fillRect(0, 0, 64 * cols, 128 * floors);
  for (let f = 0; f < floors; f++) {
    c.fillStyle = band; c.fillRect(0, f * 128 + 118, 64 * cols, 10);
    for (let i = 0; i < cols; i++) { c.fillStyle = glass; c.fillRect(i * 64 + 12, f * 128 + 34, 40, 52); c.fillStyle = "rgba(255,255,255,.28)"; c.fillRect(i * 64 + 12, f * 128 + 34, 40, 3); c.fillRect(i * 64 + 31, f * 128 + 34, 2, 52); }
  }
});
/** ผนังด้านหน้าของอาคาร 115 ตามรูปถ่ายจริง (2569-10-12): ระแนงสีน้ำตาลในกรอบทอง แผ่นทองทรงมนมีหางชี้ลง ใบไม้สีเขียวอ่อน ชื่อ "อาคาร ๒๐ ปี" มุมบนขวา และเลข ๑๑๕ สีทอง — สัดส่วนภาพเท่ากับแผ่นผนังจริง */
const leafTex = () => canvasTexture(1040, 800, (c) => {
  const g = c.createLinearGradient(0, 0, 0, 800); g.addColorStop(0, "#94714a"); g.addColorStop(1, "#7f5f3e"); c.fillStyle = g; c.fillRect(0, 0, 1040, 800);
  c.fillStyle = "rgba(0,0,0,.14)"; for (let x = 0; x < 1040; x += 9) c.fillRect(x, 0, 3, 800);
  c.strokeStyle = "#dcbd7e"; c.lineWidth = 44; c.strokeRect(0, 0, 1040, 800);
  const gold = c.createLinearGradient(0, 240, 0, 650); gold.addColorStop(0, "#ecd08f"); gold.addColorStop(1, "#d8b56f"); c.fillStyle = gold;
  c.beginPath(); c.moveTo(110, 300); c.bezierCurveTo(170, 330, 200, 262, 300, 256); c.lineTo(400, 256); c.bezierCurveTo(450, 256, 478, 290, 478, 340); c.lineTo(478, 650);
  c.bezierCurveTo(470, 590, 430, 556, 370, 556); c.lineTo(190, 556); c.bezierCurveTo(130, 556, 96, 520, 96, 470); c.lineTo(96, 330); c.closePath(); c.fill();
  c.strokeStyle = "rgba(120,90,40,.25)"; c.lineWidth = 2; for (const y of [330, 404, 478]) { c.beginPath(); c.moveTo(100, y); c.lineTo(474, y); c.stroke(); } for (const x of [190, 284, 378]) { c.beginPath(); c.moveTo(x, 262); c.lineTo(x, 552); c.stroke(); }
  const leaf = c.createLinearGradient(520, 560, 770, 230); leaf.addColorStop(0, "#8fd0ae"); leaf.addColorStop(1, "#c9eedb"); c.fillStyle = leaf;
  c.beginPath(); c.moveTo(524, 566); c.bezierCurveTo(524, 400, 548, 336, 640, 326); c.bezierCurveTo(704, 320, 752, 290, 770, 228); c.bezierCurveTo(774, 350, 772, 446, 706, 482); c.bezierCurveTo(640, 512, 562, 506, 524, 566); c.fill();
  c.textAlign = "right"; c.textBaseline = "alphabetic";
  c.fillStyle = "#ffffff"; c.font = '600 66px "Noto Sans Thai", "Geist", system-ui, sans-serif'; c.fillText("อาคาร ๒๐ ปี", 984, 118);
  c.fillStyle = "#33457f"; c.font = '500 28px "Noto Sans Thai", "Geist", system-ui, sans-serif'; c.fillText("ศูนย์วิจัยทางการแพทย์อาชีวเวชศาสตร์ไทย", 984, 166);
  c.textAlign = "center"; c.fillStyle = "#e6c36a"; c.font = '600 54px "Noto Sans Thai", "Geist", system-ui, sans-serif'; c.fillText("๑๑๕", 440, 712);
});
/** ผนังอิฐโชว์แนวของอาคาร 111 กับป้ายลายก้นหอยสีทอง */
/** ป้ายชื่อโรงพยาบาล */
const signTex = () => canvasTexture(1024, 256, (c) => {
  c.fillStyle = "#0f6f5c"; c.fillRect(0, 0, 1024, 256); c.fillStyle = "#f1e3c2"; c.fillRect(0, 236, 1024, 20);
  c.beginPath(); c.moveTo(70, 190); c.bezierCurveTo(74, 110, 130, 60, 200, 50); c.bezierCurveTo(186, 120, 150, 176, 70, 190); c.fill();
  c.textBaseline = "middle"; c.fillStyle = "#ffffff"; c.font = '600 76px "Geist", "Noto Sans Thai", system-ui, sans-serif'; c.fillText("SEMed Living Care", 240, 92);
  c.fillStyle = "#f1e3c2"; c.font = '500 50px "Noto Sans Thai", "Geist", system-ui, sans-serif'; c.fillText("โรงพยาบาลซีเมดลีฟวิ่งแคร์", 240, 176);
});
const brickTex = () => canvasTexture(512, 512, (c) => {
  c.fillStyle = "#a9764a"; c.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 16) for (let x = (y / 16) % 2 ? -24 : 0; x < 512; x += 48) { c.fillStyle = ["#9c6b42", "#b07c50", "#a47248"][((x + y) / 16) & 1 ? 0 : (x / 48) % 3 | 0]; c.fillRect(x + 1, y + 1, 46, 14); }
  c.strokeStyle = "#e6c36a"; c.lineWidth = 9; c.lineCap = "round";
  for (let i = 0; i < 3; i++) { const cx = 150 + i * 106, cy = 120; c.beginPath(); for (let t = 0; t < 14; t += 0.2) { const r = 6 + t * 2.9, x = cx + Math.cos(t) * r, y = cy + Math.sin(t) * r; if (t === 0) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke(); }
});

/**
 * ผิวนอกของอาคารที่ระดับแคมปัส (ผนังมีหน้าต่าง หลังคา และจุดเด่นที่จำได้ของแต่ละหลัง) — พิกัดของแผ่นชั้น 26 × 15
 * floors = จำนวนชั้น · gap = ระยะซ้อนชั้นที่ระดับแคมปัส · wallH = ความสูงผนังของชั้น · null = ไม่มีแบบของอาคารนี้
 */
export function buildBuildingSkin(code: string, floors: number, gap: number, wallH: number, dark: boolean): EnvPart | null {
  if (!["111", "111s", "115", "123"].includes(code) || floors < 1) return null;
  const K = colors(dark), part: EnvPart = { group: new THREE.Group(), mats: [] }, b = batch(), H = (floors - 1) * gap + wallH;
  const tex = (map: THREE.Texture, lit?: THREE.Texture) => { const m = new THREE.MeshLambertMaterial({ map, color: K.tint, ...(dark && lit ? { emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0.85 } : {}) }); m.userData.base = 1; part.mats.push(m as Mat); return m; };
  /** แผ่นผนังหันออกนอกอาคาร: จุดกลาง (x, z) กว้าง w หันตามมุม rotY */
  const face = (mat: THREE.Material, w: number, x: number, z: number, rotY: number, y0 = 0, h = H - y0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y0 + h / 2, z); m.rotation.y = rotY; m.receiveShadow = true; part.group.add(m);
  };
  const O = 0.16;
  if (code === "115") {
    // 5 ชั้น ผนังคอนกรีตเทา ด้านตะวันออก (หันเข้าซอยคุ้มเกล้าเจริญสุข 2) เป็นแผ่นสีน้ำตาลทองลายใบไม้ ชั้นล่างเปิดโล่งมีเสาขาว · มุมตะวันออกเฉียงใต้ตัดเฉียงตามผัง
    const wall = tex(windowsTex(floors, 10, dark ? "#4d5562" : "#dfe2e6", dark ? "#1a2330" : "#51606f", dark ? "#3d4450" : "#c3c8ce"), litTex(floors, 10)), leaf = tex(leafTex());
    face(wall, 26, 0, -7.5 - O, Math.PI); face(wall, 23.6, -1.2, 7.5 + O, 0); face(wall, 15, -13 - O, 0, -Math.PI / 2); face(wall, 5.1, 11.8 + O * 0.9, 5.25 + O * 0.5, 1.08);
    face(leaf, 10.5, 13 + O + 0.3, -2.25, Math.PI / 2, gap, H - gap + 1.1); b.box(0.3, H - gap + 1.1, 10.5, 13.3, gap, -2.25, dark ? 0x6e5636 : 0xb58a55);
    for (const z of [-7, -4, -1, 2]) b.cyl(0.3, gap, 13.2, 0, z, K.white);
    b.box(26.6, 0.28, 15.6, 0, H, 0, K.walk); b.box(6, 1.7, 4.5, -7, H + 0.28, -2, K.wall); b.cyl(1, 1.4, 4, H + 0.28, 3, K.white); b.cyl(1, 1.4, 6.6, H + 0.28, 3, K.white);
    for (let i = 0; i < 6; i++) { b.box(1.1, 0.9, 0.8, -11 + i * 1.5, H + 0.28, 5.6, K.white); b.box(0.8, 0.6, 0.04, -11 + i * 1.5, H + 0.42, 6.02, K.glass); }
    b.cyl(0.08, 1.2, 9.5, H + 0.28, -4.5, K.pole); b.cyl(0.1, 0.25, 9.5, H + 1.5, -4.2, K.white, 1.1); b.cyl(0.06, 5, -7, H + 1.98, -2, K.pole, 0.03); b.box(1.4, 0.05, 0.05, -7, H + 5.6, -2, K.pole); b.box(1, 0.05, 0.05, -7, H + 4.8, -2, K.pole);
  } else if (code === "111s") {
    // ตัวอาคารเดิมก้อนเดียว (ข้อมูลอาคารยังไม่รวมส่วนต่อเติม — floor-view.pure.ts is111Merged): 2 ชั้น ยาวตามแนวเหนือ-ใต้ ผนังขาว หลังคาเมทัลชีทเทา ผนังอิฐโชว์แนวสูงเลยหลังคาพร้อมป้ายสีทองด้านที่หันเข้าซอย และส่วนต่อเติมหลังคาแดงด้านใต้
    const wall = tex(windowsTex(floors, 10, dark ? "#69707c" : "#f3f1ec", dark ? "#1a2330" : "#4a5866", dark ? "#525966" : "#d9d6cf"), litTex(floors, 10)), brick = tex(brickTex());
    face(wall, 26, 0, -7.5 - O, Math.PI); face(wall, 26, 0, 7.5 + O, 0); face(wall, 15, -13 - O, 0, -Math.PI / 2); face(wall, 15, 13 + O, 0, Math.PI / 2);
    const fw = new THREE.Mesh(new THREE.BoxGeometry(8, H + 2.6, 0.6), brick); fw.position.set(-6.5, (H + 2.6) / 2, -7.95); fw.castShadow = true; part.group.add(fw);
    b.box(26.8, 0.22, 15.8, 0, H, 0, K.roofGrey); b.box(26.8, 0.5, 7, 0, H + 0.22, 0, K.roofGrey); b.box(26.8, 0.3, 2, 0, H + 0.72, 0, K.roofGrey);
    for (const x of [1.5, 3.3, 5.1, 6.9]) b.box(1.1, 0.8, 0.5, x, 1.1, -7.95, K.white);
    b.box(7, 2.9, 9.5, -17, 0, 1.5, K.wall); b.hip(8.4, 2.2, 10.9, -17, 2.9, 1.5, K.roofRed);
  } else if (code === "111") {
    // 2 ชั้น ยาวตามแนวเหนือ-ใต้ สองก้อนติดกันบนแผ่นชั้นเดียว (ค่าจาก B111) — ในบล็อกนี้ แกน x = ใต้ → เหนือ · แกน z = ตะวันตก → ตะวันออก (กลุ่มถูกหมุนกลับ 180° ท้ายฟังก์ชัน)
    // ตัวเดิม: ผนังขาว หลังคาเมทัลชีทเทา ผนังอิฐโชว์แนวสูงเลยหลังคาพร้อมป้ายสีทองด้านที่หันเข้าซอย และส่วนหลังคาแดงด้านใต้
    // ส่วนต่อเติมด้านเหนือ (ตามรูปถ่าย 2569-10-12): ผนังขาว 2 ชั้นถอยจากแนวหน้าของตัวเดิม หลังคาแบนสีขาว ด้านหน้ามีหลังคาคลุมจุดรับส่งสูงเท่าหลังคาบนเสาขาวสองต้น ฝ้าใต้หลังคาสีไม้ พื้นลานรับส่ง และบันไดนอกอาคารด้านเหนือ
    // กลุ่มนี้ถูกยืดตามขนาดจริงของอาคาร (kx, kz) — ความยาวที่ต้องคงเป็นเมตรจริงให้หารด้วยค่านี้
    const kx = B111.size[0] / 26, kz = B111.size[1] / 15, fz = (m: number) => -7.5 + (15 * (m - B111.west)) / B111.size[1];
    const xs = -13 + B111.main.len / kx, z0 = fz(B111.main.w), z1 = fz(B111.main.e), zm = (z0 + z1) / 2, a0 = fz(B111.annex.w), a1 = fz(B111.annex.e);
    const wallTex = (m: number) => { const n = Math.max(1, Math.round(m / 3)); return tex(windowsTex(floors, n, dark ? "#69707c" : "#f3f1ec", dark ? "#1a2330" : "#4a5866", dark ? "#525966" : "#d9d6cf"), litTex(floors, n)); };
    const mainLen = wallTex(B111.main.len), anLen = wallTex(B111.annex.len), brick = tex(brickTex());
    face(mainLen, xs + 13, (xs - 13) / 2, z0 - O, Math.PI); face(mainLen, xs + 13, (xs - 13) / 2, z1 + O, 0); face(wallTex((z1 - z0) * kz), z1 - z0, -13 - O, zm, -Math.PI / 2);
    face(anLen, 13 - xs, (xs + 13) / 2, a0 - O, Math.PI); face(anLen, 13 - xs, (xs + 13) / 2, a1 + O, 0); face(wallTex((a1 - a0) * kz), a1 - a0, 13 + O, (a0 + a1) / 2, Math.PI / 2);
    // ผนังที่รอยต่อ: ส่วนที่ก้อนหนึ่งยื่นเลยอีกก้อน (หันใต้ = ของส่วนต่อเติม · หันเหนือ = ของตัวเดิม)
    for (const [p, q, south] of [[a0, Math.min(z0, a1), true], [Math.max(z1, a0), a1, true], [z0, Math.min(a0, z1), false], [Math.max(a1, z0), z1, false]] as const) if (q - p > 0.05) face(wallTex((q - p) * kz), q - p, xs + (south ? -O : O), (p + q) / 2, south ? -Math.PI / 2 : Math.PI / 2);
    const fw = new THREE.Mesh(new THREE.BoxGeometry(8 / kx, H + 2.6, 0.6 / kz), brick); fw.position.set(-13 + 7.5 / kx, (H + 2.6) / 2, z0 - 0.45 / kz); fw.castShadow = true; part.group.add(fw);
    const mw = xs + 13, md = z1 - z0, mx = (xs - 13) / 2;
    b.box(mw + 0.4, 0.22, md + 0.5, mx, H, zm, K.roofGrey); b.box(mw + 0.4, 0.5, md * 0.46, mx, H + 0.22, zm, K.roofGrey); b.box(mw + 0.4, 0.3, md * 0.14, mx, H + 0.72, zm, K.roofGrey);
    for (const m of [16, 18, 20, 22]) b.box(1.2 / kx, 0.8, 0.5 / kz, -13 + m / kx, 1.1, z0 - 0.45 / kz, K.white);
    b.box(8 / kx, 2.9, 9.8 / kz, -13 - 4.6 / kx, 0, zm + 1.5 / kz, K.wall); b.hip(9.6 / kx, 2.2, 11.2 / kz, -13 - 4.6 / kx, 2.9, zm + 1.5 / kz, K.roofRed);
    const ax = (xs + 13) / 2, aw = 13 - xs, ad = a1 - a0, az = (a0 + a1) / 2;
    b.box(aw + 0.3, 0.3, ad + 0.4, ax, H + 0.05, az, K.white); b.box(aw + 0.3, 0.35, 0.3 / kz, ax, H + 0.35, a0, K.white); b.box(aw + 0.3, 0.35, 0.3 / kz, ax, H + 0.35, a1, K.white);
    // หลังคาคลุมจุดรับส่งด้านหน้า (ยื่นไปทางซอย 8.5 ม. กว้าง 12.5 ม.) · เสาสองต้นที่ขอบนอก · ฝ้าสีไม้ · พื้นลานรับส่ง
    const cd = 8.5 / kz, cw = 12.5 / kx, cx = ax + 0.6 / kx, cz = a0 - cd / 2;
    b.box(cw, 0.42, cd, cx, H - 0.1, cz, K.white); b.box(cw - 1.6 / kx, 0.06, cd - 1.4 / kz, cx, H - 0.17, cz, K.wood);
    for (const sx of [-1, 1]) b.box(0.45 / kx, H - 0.1, 0.45 / kz, cx + sx * (cw / 2 - 0.5 / kx), 0, a0 - cd + 0.5 / kz, K.white);
    b.box(cw + 1 / kx, 0.06, cd + 0.4 / kz, cx, -0.22, cz, K.walk, 0, true);
    for (let i = 0; i < 6; i++) b.box(1.2 / kx, 0.14, 0.9 / kz, 13 + 0.7 / kx, i * 0.42, a0 + (0.6 + i * 0.9) / kz, K.pole);
  } else {
    // บ้าน 2 ชั้น ผนังขาว หลังคาปั้นหยากระเบื้องน้ำตาลแดงสองหลังติดกัน รั้วปูนขาวรอบบ้าน ประตูไม้ด้านซอยรังสิต-นครนายก 40
    const wall = tex(windowsTex(floors, 8, dark ? "#69707c" : "#f4f2ee", dark ? "#1a2330" : "#5b4a3c", dark ? "#525966" : "#dedad2"), litTex(floors, 8));
    face(wall, 26, 0, -7.5 - O, Math.PI); face(wall, 26, 0, 7.5 + O, 0); face(wall, 15, -13 - O, 0, -Math.PI / 2); face(wall, 15, 13 + O, 0, Math.PI / 2);
    b.box(26.4, 0.2, 15.4, 0, H, 0, K.wall); b.hip(14.6, 3.2, 16.8, -6.7, H + 0.2, 0, K.roofRed); b.hip(14.6, 3.2, 16.8, 6.7, H + 0.2, 0, K.roofRed); b.hip(6, 2.2, 7, 0, H + 0.2, 6, K.roofRed);
    b.box(0.22, 1.5, 21, 15.6, -0.25, 0, K.white); b.box(31.4, 1.5, 0.22, 0, -0.25, 10.5, K.white); b.box(31.4, 1.5, 0.22, 0, -0.25, -10.5, K.white);
    b.box(0.22, 1.5, 8.6, -15.6, -0.25, -6.2, K.white); b.box(0.22, 1.5, 8.6, -15.6, -0.25, 6.2, K.white); b.box(0.3, 1.8, 3.8, -15.6, -0.25, 0, K.wood);
  }
  b.build(part);
  // อาคาร 111 หมุน -90° ตามทิศของผังชั้น (ปลายด้านห้องโถงหันเหนือ) แต่ผิวนอกเขียนไว้ในแกน x = ใต้ → เหนือ จึงหมุนกลับ 180° ในกลุ่มครอบ
  if (code === "111" || code === "111s") { const wrap = new THREE.Group(); part.group.rotation.y = Math.PI; wrap.add(part.group); part.group = wrap; }
  return part;
}

/**
 * ของวางระดับแคมปัสที่ผู้ใช้วางเอง (../campus-props.pure.ts) — รวมเป็น mesh เดียวต่อสีเหมือนสภาพแวดล้อม · hits = กล่องล่องหนสำหรับกดเลือก (userData.campus = id)
 * พิกัดของชิ้นงานเป็นเมตรบนพื้นแคมปัส กลุ่มนี้ถูกวางที่จุดกำเนิดของแคมปัสโดย floor-scene.ts
 */
export function buildCampusProps(list: CampusProp[], dark: boolean): EnvPart & { hits: THREE.Mesh[] } {
  const K = colors(dark), part: EnvPart & { hits: THREE.Mesh[] } = { group: new THREE.Group(), mats: [], hits: [] }, b = batch();
  const hitMat = new THREE.MeshBasicMaterial();
  for (const p of list) {
    const def = CAMPUS_PROP_BY_TYPE[p.type]; if (!def) continue;
    const m = new THREE.Matrix4().makeTranslation(p.x, -0.25, p.z).multiply(new THREE.Matrix4().makeRotationY((p.rotation * Math.PI) / 180));
    // ตัวปั้นในกรอบของชิ้นงาน (กลางชิ้นอยู่ที่จุดกำเนิด ยาวตามแกน x) แล้วย้ายไปตำแหน่งจริง
    const box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number, flat = false) => b.geo(color, new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z).applyMatrix4(m), flat);
    const cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop = r) => b.geo(color, new THREE.CylinderGeometry(rTop, r, h, 10).translate(x, y0 + h / 2, z).applyMatrix4(m));
    const ball = (r: number, x: number, y: number, z: number, color: number) => b.geo(color, new THREE.SphereGeometry(r, 12, 9).translate(x, y, z).applyMatrix4(m));
    const w = p.w, d = p.d;
    if (p.type === "wall") { box(w, 2.2, 0.3, 0, 0, 0, K.wall); box(w + 0.1, 0.12, 0.42, 0, 2.2, 0, K.walk); for (let x = -w / 2; x <= w / 2 + 0.01; x += Math.max(3, w / Math.max(1, Math.round(w / 3.5)))) box(0.42, 2.34, 0.42, x, 0, 0, K.walk); }
    else if (p.type === "fence") { box(w, 0.35, 0.2, 0, 0, 0, K.walk); box(w, 0.06, 0.06, 0, 1.5, 0, K.pole); box(w, 0.06, 0.06, 0, 0.85, 0, K.pole); for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.45) box(0.05, 1.25, 0.05, x, 0.35, 0, K.pole); }
    else if (p.type === "hedge") box(w, 1.2, 1, 0, 0, 0, K.hedge);
    else if (p.type === "parking") {
      box(w, 0.06, d, 0, -0.04, 0, K.lot, true);
      const { perRow, rows } = parkingBays(w, d), x0 = -(perRow * 2.6) / 2;
      for (let r = 0; r < rows; r++) {
        const edge = (r === 0 ? -1 : 1) * (d / 2 - 0.2), inward = r === 0 ? 1 : -1;
        for (let i = 0; i <= perRow; i++) box(0.12, 0.012, 4.8, x0 + i * 2.6, 0.02, edge + inward * 2.4, K.mark, true);
        for (let i = 0; i < perRow; i++) {
          // รถจอดบางช่อง (เลือกจากเลขของชิ้นและลำดับช่อง ให้คงที่ทุกครั้งที่วาด)
          if ((Math.abs(p.id) * 7 + i * 5 + r * 3) % 4 === 0) continue;
          const kind = (i + r + Math.abs(p.id)) % 6 === 1 ? "pickup" : (i + Math.abs(p.id)) % 9 === 4 ? "van" : "car", paint = K.cars[(i * 3 + r + Math.abs(p.id)) % K.cars.length];
          const cm = new THREE.Matrix4().makeTranslation(x0 + i * 2.6 + 1.3, 0.02, edge + inward * 2.5).multiply(new THREE.Matrix4().makeRotationY(inward > 0 ? Math.PI : 0)).premultiply(m);
          for (const [key, parts] of VEHICLE[kind]()) for (const g of parts) b.geo(key === "paint" ? paint : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.applyMatrix4(cm));
        }
      }
    }
    else if (p.type === "canopy") { box(w, 0.14, d, 0, 2.6, 0, K.roofGrey); for (const sx of [-1, 1]) for (let i = 0, n = Math.max(2, Math.round(w / 5) + 1); i < n; i++) cyl(0.09, 2.6, -w / 2 + 0.3 + (i * (w - 0.6)) / (n - 1), 0, sx * (d / 2 - 0.3), K.pole); }
    else if (p.type === "road") { box(w, 0.05, d, 0, -0.05, 0, K.road, true); for (let z = -d / 2 + 2; z < d / 2 - 1; z += 6) box(0.16, 0.012, 2.4, 0, 0.005, z, K.mark, true); }
    else if (p.type === "walkway") box(w, 0.08, d, 0, -0.03, 0, K.walk, true);
    else if (p.type === "lawn") box(w, 0.05, d, 0, -0.04, 0, K.grass, true);
    else if (p.type === "block") { box(w, 3.6, d, 0, 0, 0, K.wall); box(w + 0.6, 0.3, d + 0.6, 0, 3.6, 0, K.roofGrey); box(1.1, 2.1, 0.08, 0, 0, d / 2 + 0.04, K.wood); }
    else if (p.type === "tree") { cyl(0.32, 2.6, 0, 0, 0, K.trunk, 0.24); ball(2.3, 0, 3.85, 0, K.tree); ball(1.5, 1.1, 3.15, 0.6, K.tree); }
    else if (p.type === "guard") { box(2.2, 2.5, 2.2, 0, 0, 0, K.white); box(2.8, 0.18, 2.8, 0, 2.5, 0, K.roofGrey); box(1.4, 0.9, 0.06, 0, 1.25, 1.12, K.glass); }
    else if (p.type === "gate") { cyl(0.14, 1.1, -2.4, 0, 0, K.pole); for (let i = 0; i < 7; i++) box(0.7, 0.12, 0.12, -2.0 + i * 0.7, 1.0, 0, i % 2 ? K.white : K.roofRed); }
    else if (p.type === "lamp") { cyl(0.16, 7, 0, 0, 0, K.pole, 0.11); box(1.8, 0.12, 0.12, 0.8, 6.8, 0, K.pole); box(0.6, 0.14, 0.3, 1.6, 6.66, 0, dark ? LAMP : K.white); }
    else if (p.type === "flag") { cyl(0.5, 0.3, 0, 0, 0, K.walk); cyl(0.07, 8.6, 0, 0.3, 0, K.pole, 0.05); box(1.3, 0.8, 0.04, 0.7, 7.9, 0, K.roofRed); }
    const hh = Math.max(def.h, 1.2), hit = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.8), hh, Math.max(d, 0.8)), hitMat);
    hit.position.set(0, hh / 2, 0); hit.applyMatrix4(m); hit.visible = false; hit.userData.campus = p.id; part.group.add(hit); part.hits.push(hit);
  }
  b.build(part);
  return part;
}
