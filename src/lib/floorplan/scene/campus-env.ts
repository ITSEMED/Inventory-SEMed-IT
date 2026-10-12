/**
 * สภาพแวดล้อมของแคมปัสโรงพยาบาลในฉากผังอาคาร — ถนน ลานจอดรถ ที่ว่าง บ้านข้างเคียง เสาไฟ และผิวนอกของอาคาร 111 / 115 / 123
 * วาดตามภาพดาวเทียมและ Street View ของ Google Maps (ดู 2569-10-12) รอบพิกัดที่ผู้ใช้ให้ — เป็นภาพประกอบให้จำสถานที่ได้ ไม่ใช่แบบก่อสร้าง
 * หน่วย = เมตรโดยประมาณ จุดกำเนิด = กึ่งกลางอาคาร 115 · +x ตะวันออก · +z ใต้ (ตำแหน่งอาคารอยู่ที่ CAMPUS_POS ใน ../floor-view.pure.ts ต้องแก้คู่กัน)
 * ผิวนอกของอาคาร (buildBuildingSkin) อยู่ในพิกัดของแผ่นชั้น 26 × 15 และหมุนตามอาคาร — เห็นเฉพาะระดับแคมปัส พอเข้าอาคารฉากจะจางออก
 * ของที่ขยับ (live): มอเตอร์ไซค์ส่งเอกสาร 1 คัน รถวิ่งในซอย 4 คัน และพนักงาน 6 คนเดินส่งงานระหว่าง 3 อาคาร (ตัวคนชุดเดียวกับในชั้น — people.ts) — เป็นภาพประกอบ เห็นเฉพาะระดับแคมปัส
 *   คนเริ่มและจบในตัวอาคาร (ผิวนอกบังไว้) เดินตามไหล่ทางและทางเชื่อม · ลดการเคลื่อนไหว = ไม่มีรถและคนเดิน
 * ทุกชิ้นรวมเป็น mesh เดียวต่อสี (ห้ามสร้าง Mesh ต่อชิ้น) · ลายผนังวาดด้วย canvas ไม่มีไฟล์รูป
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Pt } from "../floor-walk.pure";
import { buildCrowd, type CrowdColors, type PersonSpec } from "./people";

type Mat = THREE.Material & { opacity: number };
/** live = ของที่ขยับ (ฉากซ่อนเมื่อออกจากระดับแคมปัส) · update เรียกทุกเฟรมเมื่อ live แสดงอยู่ */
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
const CARS: { x: number; dir: 1 | -1; speed: number; period: number; ph: number; color: number }[] = [
  { x: 17.25, dir: -1, speed: 7.5, period: 34, ph: 2, color: 0 }, { x: 19.75, dir: 1, speed: 6.5, period: 43, ph: 15, color: 2 },
  { x: -34.75, dir: -1, speed: 6, period: 49, ph: 6, color: 1 }, { x: -32.25, dir: 1, speed: 7, period: 57, ph: 33, color: 3 },
];
const ROAD_Z0 = -70, ROAD_LEN = 145;
/** เส้นทางของมอเตอร์ไซค์ส่งเอกสาร: มุมตะวันออกเฉียงใต้ของ 115 → ทางเชื่อม → ซอย 40 → หน้าประตู 123 */
const BIKE_ROUTE: Pt[] = [[13.6, 11.2], [-32.4, 11.2], [-32.4, 46.5]];
/** คนเดินระหว่างอาคารวาดใหญ่กว่าสัดส่วนจริง ให้เห็นได้เมื่อมองทั้งแคมปัส */
const WALKER_SCALE = 1.8;

function colors(dark: boolean) {
  return dark
    ? { road: 0x1d2128, mark: 0x7d838c, grass: 0x173322, lot: 0x232831, walk: 0x3a4049, hedge: 0x1e5a38, tree: 0x1f7a58, trunk: 0x5a4632, wall: 0x596170, roofGrey: 0x343a44, roofRed: 0x5e3128, pole: 0x4a4f58, wire: 0x6a7078, glass: 0x1a2330, white: 0x8f96a3, wood: 0x5a4332, tint: 0x8f96a3, cars: [0x8d939c, 0x5b616b, 0x7a2f2c, 0x2f4f86, 0x3a3f47] }
    : { road: 0x858b93, mark: 0xf4f4ee, grass: 0xa5cf96, lot: 0x9aa0a8, walk: 0xd3d8de, hedge: 0x4f9f60, tree: 0x35a87c, trunk: 0x8a6a48, wall: 0xf1eee8, roofGrey: 0x8e939b, roofRed: 0xa9584a, pole: 0x7b8088, wire: 0x4a4f58, glass: 0x33414f, white: 0xf7f7f4, wood: 0x8a6240, tint: 0xffffff, cars: [0xf2f3f5, 0xb9bec6, 0xc0413b, 0x3f6fc4, 0x40454d] };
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
    build(part: EnvPart) {
      for (const [map, shadow] of [[cast, true], [flat, false]] as const) for (const [color, list] of map) {
        const mat = new THREE.MeshLambertMaterial({ color }); mat.userData.base = 1; part.mats.push(mat as Mat);
        const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = shadow; m.receiveShadow = true; part.group.add(m); list.forEach((g) => g.dispose());
      }
    },
  };
}

export function buildCampusEnv(dark: boolean, people: CrowdColors, still: boolean): EnvPart {
  const K = colors(dark), part: EnvPart = { group: new THREE.Group(), mats: [] }, b = batch();
  // ถนน: ซอยคุ้มเกล้าเจริญสุข 2 (ตะวันออกของ 115) · ซอยรังสิต-นครนายก 40 (ตะวันตก) · ทางเชื่อมด้านใต้ของ 115
  b.box(5.5, 0.05, ROAD_LEN, 18.5, -0.3, 2.5, K.road, 0, true); b.box(5, 0.05, ROAD_LEN, -33.5, -0.3, 2.5, K.road, 0, true); b.box(52, 0.05, 4.5, -7.5, -0.3, 11.5, K.road, 0, true);
  for (let z = -66; z < 74; z += 6) { b.box(0.16, 0.012, 2.4, 18.5, -0.245, z, K.mark, 0, true); b.box(0.16, 0.012, 2.4, -33.5, -0.245, z, K.mark, 0, true); }
  // ที่ว่างด้านเหนือของ 115 และลานจอดรถฝั่งตรงข้ามถนน
  b.box(42, 0.04, 40, -7, -0.3, -31.5, K.grass, 0, true); b.box(42, 0.04, 22, -7, -0.3, 26, K.grass, 0, true);
  b.box(18.5, 0.05, 46, 31.5, -0.3, 37, K.lot, 0, true);
  for (let i = 0; i < 14; i++) for (const [x, face] of [[26.4, 1], [36.6, -1]] as const) {
    const z = 16.5 + i * 3.1;
    b.box(4.6, 0.012, 0.12, x, -0.245, z - 1.55, K.mark, 0, true);
    if ((i * 7 + (face > 0 ? 3 : 5)) % 5 === 0) continue;
    const c = K.cars[(i * 3 + (face > 0 ? 0 : 2)) % K.cars.length];
    b.box(4.1, 0.72, 1.8, x, -0.05, z, c); b.box(2.2, 0.55, 1.62, x - face * 0.25, 0.67, z, K.glass); b.box(2.1, 0.06, 1.66, x - face * 0.25, 1.2, z, c);
  }
  // บ้านข้างเคียง: หมู่บ้านฝั่งตะวันตกของซอย 40 (หลังคาเทา) และฝั่งตะวันออก (หลังคาแดง/เทา)
  const house = (x: number, z: number, roof: number, w = 9, d = 9) => { b.box(w, 5.2, d, x, -0.25, z, K.wall); b.hip(w + 1.4, 2.6, d + 1.4, x, 4.95, z, roof); };
  for (let i = 0; i < 10; i++) for (const x of [-45, -57.5]) house(x, -58 + i * 13.2, K.roofGrey, 9.5, 9);
  for (let i = 0; i < 7; i++) for (const x of [56, 68.5]) house(x, -42 + i * 15.5, (i + (x > 60 ? 1 : 0)) % 3 ? K.roofGrey : K.roofRed, 9.5, 10.5);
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
  ([[-20, -42, 1.2], [-8, -30, 1], [4, -45, 1.3], [-14, -19, 0.9], [8, -24, 1.1], [-24, -27, 1], [-22, 36, 1], [10, 35, 1.1], [44.5, 8, 1.1], [45, 60, 1.2], [24, -46, 1], [-37, -66, 1.1]] as const).forEach(([x, z, s]) => {
    b.cyl(0.32 * s, 2.6 * s, x, -0.25, z, K.trunk, 0.24 * s); b.ball(2.3 * s, x, 3.6 * s, z, K.tree); b.ball(1.5 * s, x + 1.1 * s, 2.9 * s, z + 0.6 * s, K.tree);
  });
  // เสาไฟและสายไฟริมซอยคุ้มเกล้าเจริญสุข 2
  const poles: THREE.Vector3[] = [];
  for (let z = -62; z <= 62; z += 20.6) { b.cyl(0.2, 9, 22.1, -0.25, z, K.pole, 0.14); b.box(2.3, 0.14, 0.14, 22.1, 7.9, z, K.pole); b.box(1.5, 0.12, 0.12, 22.1, 7, z, K.pole); poles.push(new THREE.Vector3(22.1, 8.05, z)); }
  b.build(part);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < poles.length - 1; i++) for (const [dx, dy] of [[-1, 0], [0, 0], [1, 0], [-0.6, -0.9], [0.6, -0.9]]) {
    const a = poles[i].clone().add(new THREE.Vector3(dx, dy, 0)), c = poles[i + 1].clone().add(new THREE.Vector3(dx, dy, 0)), mid = a.clone().lerp(c, 0.5); mid.y -= 0.7;
    pts.push(a, mid, mid, c);
  }
  const wire = new THREE.LineBasicMaterial({ color: K.wire }); wire.userData.base = 0.8; part.mats.push(wire as Mat);
  part.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), wire));
  // ป้ายชื่อโรงพยาบาลริมซอย หน้าอาคาร 115 (สองหน้า)
  const sign = new THREE.MeshLambertMaterial({ map: signTex(), color: K.tint }); sign.userData.base = 1; part.mats.push(sign as Mat);
  for (const [x, ry] of [[15.36, Math.PI / 2], [15.24, -Math.PI / 2]] as const) { const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), sign); m.position.set(x, 2.3, 5.4); m.rotation.y = ry; part.group.add(m); }
  const frame = new THREE.MeshLambertMaterial({ color: K.pole }); frame.userData.base = 1; part.mats.push(frame as Mat);
  const fg = mergeGeometries([new THREE.BoxGeometry(0.1, 1.7, 6.5).translate(15.3, 2.3, 5.4), new THREE.CylinderGeometry(0.1, 0.1, 1.7, 8).translate(15.3, 0.6, 3), new THREE.CylinderGeometry(0.1, 0.1, 1.7, 8).translate(15.3, 0.6, 7.8)]);
  const fm = new THREE.Mesh(fg, frame); fm.castShadow = true; part.group.add(fm);
  if (still) return part;

  // รถวิ่งในซอย: ตัวถังและห้องโดยสารเป็น InstancedMesh สองตัว ย้ายตำแหน่งทุกเฟรม
  const liveMat = new THREE.MeshLambertMaterial({ color: 0xffffff }); liveMat.userData.base = 1; part.mats.push(liveMat as Mat);
  const unit = new THREE.BoxGeometry(1, 1, 1), body = new THREE.InstancedMesh(unit, liveMat, CARS.length + 1), cabin = new THREE.InstancedMesh(unit, liveMat, CARS.length + 1), col = new THREE.Color();
  body.setColorAt(CARS.length, col.setHex(K.roofRed)); cabin.setColorAt(CARS.length, col.setHex(people.shirt[0]));
  const bikeLen = [0]; for (let i = 1; i < BIKE_ROUTE.length; i++) bikeLen.push(bikeLen[i - 1] + Math.hypot(BIKE_ROUTE[i][0] - BIKE_ROUTE[i - 1][0], BIKE_ROUTE[i][1] - BIKE_ROUTE[i - 1][1]));
  const bikeTot = bikeLen[bikeLen.length - 1], bikeRun = bikeTot / 5.5, bikeCycle = (bikeRun + 14) * 2, rot = new THREE.Matrix4();
  CARS.forEach((c, i) => { body.setColorAt(i, col.setHex(K.cars[c.color])); cabin.setColorAt(i, col.setHex(K.glass)); });
  for (const m of [body, cabin]) { m.castShadow = true; m.frustumCulled = false; }
  const specs: PersonSpec[] = WALKERS.map((w) => {
    const path = w.back ? [...w.route].reverse() : w.route, len = [0];
    for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    return { path, len, seat: path[0], seatYaw: 0, sit: w.sit, stay: w.stay, ph: w.ph, look: w.look };
  });
  const crowd = buildCrowd(specs, liveMat, people, WALKER_SCALE), mtx = new THREE.Matrix4();
  part.live = [body, cabin, ...crowd.meshes]; part.group.add(...part.live);
  part.update = (ts, dt) => {
    CARS.forEach((c, i) => {
      const u = (ts + c.ph) % c.period, d = u * c.speed, on = d < ROAD_LEN, z = c.dir > 0 ? ROAD_Z0 + d : ROAD_Z0 + ROAD_LEN - d, s = on ? 1 : 0;
      body.setMatrixAt(i, mtx.makeScale(1.8 * s, 0.72 * s, 4.1 * s).setPosition(c.x, 0.31, z)); cabin.setMatrixAt(i, mtx.makeScale(1.62 * s, 0.55 * s, 2.2 * s).setPosition(c.x, 0.94, z + c.dir * 0.25));
    });
    // มอเตอร์ไซค์: วิ่งไป จอด 14 วิ วิ่งกลับ จอด 14 วิ
    const bu = (ts + 7) % bikeCycle, half = bikeRun + 14, back = bu >= half, t = Math.min(1, (back ? bu - half : bu) / bikeRun), s = (back ? 1 - t : t) * bikeTot;
    let k = 1; while (k < bikeLen.length - 1 && bikeLen[k] < s) k++;
    const p0 = BIKE_ROUTE[k - 1], p1 = BIKE_ROUTE[k], q = (s - bikeLen[k - 1]) / (bikeLen[k] - bikeLen[k - 1] || 1), bx = p0[0] + (p1[0] - p0[0]) * q, bz = p0[1] + (p1[1] - p0[1]) * q;
    rot.makeRotationY(Math.atan2((p1[0] - p0[0]) * (back ? -1 : 1), (p1[1] - p0[1]) * (back ? -1 : 1)));
    body.setMatrixAt(CARS.length, mtx.makeScale(0.5, 0.65, 1.8).premultiply(rot).setPosition(bx, 0.2, bz)); cabin.setMatrixAt(CARS.length, mtx.makeScale(0.5, 0.85, 0.5).premultiply(rot).setPosition(bx, 0.95, bz));
    body.instanceMatrix.needsUpdate = true; cabin.instanceMatrix.needsUpdate = true;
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
/** ผนังมีแถวหน้าต่างชั้นละแถว */
const windowsTex = (floors: number, cols: number, wall: string, glass: string, band: string) => canvasTexture(64 * cols, 128 * floors, (c) => {
  c.fillStyle = wall; c.fillRect(0, 0, 64 * cols, 128 * floors);
  for (let f = 0; f < floors; f++) {
    c.fillStyle = band; c.fillRect(0, f * 128 + 118, 64 * cols, 10);
    for (let i = 0; i < cols; i++) { c.fillStyle = glass; c.fillRect(i * 64 + 12, f * 128 + 34, 40, 52); c.fillStyle = "rgba(255,255,255,.28)"; c.fillRect(i * 64 + 12, f * 128 + 34, 40, 3); c.fillRect(i * 64 + 31, f * 128 + 34, 2, 52); }
  }
});
/** ผนังด้านหน้าของอาคาร 115: แผ่นสีน้ำตาลทองกับลายโค้งรูปใบไม้สีครีม */
const leafTex = () => canvasTexture(512, 512, (c) => {
  const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, "#c39a62"); g.addColorStop(1, "#a37a48"); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  c.fillStyle = "rgba(255,255,255,.06)"; for (let x = 0; x < 512; x += 32) c.fillRect(x, 0, 1, 512);
  c.fillStyle = "#f1e3c2"; c.beginPath(); c.moveTo(40, 470); c.bezierCurveTo(60, 200, 260, 60, 480, 40); c.bezierCurveTo(430, 220, 330, 400, 40, 470); c.fill();
  c.strokeStyle = "#c39a62"; c.lineWidth = 6; c.beginPath(); c.moveTo(60, 452); c.bezierCurveTo(180, 330, 330, 180, 462, 58); c.stroke();
  c.fillStyle = "#2f8f86"; c.fillRect(300, 396, 172, 46); c.fillStyle = "#f1e3c2"; c.fillRect(314, 412, 144, 6); c.fillRect(314, 424, 96, 5);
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
  if (!["111", "115", "123"].includes(code) || floors < 1) return null;
  const K = colors(dark), part: EnvPart = { group: new THREE.Group(), mats: [] }, b = batch(), H = (floors - 1) * gap + wallH;
  const tex = (map: THREE.Texture) => { const m = new THREE.MeshLambertMaterial({ map, color: K.tint }); m.userData.base = 1; part.mats.push(m as Mat); return m; };
  /** แผ่นผนังหันออกนอกอาคาร: จุดกลาง (x, z) กว้าง w หันตามมุม rotY */
  const face = (mat: THREE.Material, w: number, x: number, z: number, rotY: number, y0 = 0, h = H - y0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y0 + h / 2, z); m.rotation.y = rotY; m.receiveShadow = true; part.group.add(m);
  };
  const O = 0.16;
  if (code === "115") {
    // 5 ชั้น ผนังคอนกรีตเทา ด้านตะวันออก (หันเข้าซอยคุ้มเกล้าเจริญสุข 2) เป็นแผ่นสีน้ำตาลทองลายใบไม้ ชั้นล่างเปิดโล่งมีเสาขาว · มุมตะวันออกเฉียงใต้ตัดเฉียงตามผัง
    const wall = tex(windowsTex(floors, 10, dark ? "#4d5562" : "#dfe2e6", dark ? "#1a2330" : "#51606f", dark ? "#3d4450" : "#c3c8ce")), leaf = tex(leafTex());
    face(wall, 26, 0, -7.5 - O, Math.PI); face(wall, 23.6, -1.2, 7.5 + O, 0); face(wall, 15, -13 - O, 0, -Math.PI / 2); face(wall, 5.1, 11.8 + O * 0.9, 5.25 + O * 0.5, 1.08);
    face(leaf, 10.5, 13 + O + 0.3, -2.25, Math.PI / 2, gap, H - gap + 1.1); b.box(0.3, H - gap + 1.1, 10.5, 13.3, gap, -2.25, dark ? 0x6e5636 : 0xb58a55);
    for (const z of [-7, -4, -1, 2]) b.cyl(0.3, gap, 13.2, 0, z, K.white);
    b.box(26.6, 0.28, 15.6, 0, H, 0, K.walk); b.box(6, 1.7, 4.5, -7, H + 0.28, -2, K.wall); b.cyl(1, 1.4, 4, H + 0.28, 3, K.white); b.cyl(1, 1.4, 6.6, H + 0.28, 3, K.white);
    for (let i = 0; i < 6; i++) { b.box(1.1, 0.9, 0.8, -11 + i * 1.5, H + 0.28, 5.6, K.white); b.box(0.8, 0.6, 0.04, -11 + i * 1.5, H + 0.42, 6.02, K.glass); }
    b.cyl(0.08, 1.2, 9.5, H + 0.28, -4.5, K.pole); b.cyl(0.1, 0.25, 9.5, H + 1.5, -4.2, K.white, 1.1); b.cyl(0.06, 5, -7, H + 1.98, -2, K.pole, 0.03); b.box(1.4, 0.05, 0.05, -7, H + 5.6, -2, K.pole); b.box(1, 0.05, 0.05, -7, H + 4.8, -2, K.pole);
  } else if (code === "111") {
    // 2 ชั้น ยาวตามแนวเหนือ-ใต้ ผนังขาว หลังคาเมทัลชีทเทา ผนังอิฐโชว์แนวสูงเลยหลังคาพร้อมป้ายสีทองด้านที่หันเข้าซอย และส่วนต่อเติมหลังคาแดงด้านใต้
    const wall = tex(windowsTex(floors, 10, dark ? "#69707c" : "#f3f1ec", dark ? "#1a2330" : "#4a5866", dark ? "#525966" : "#d9d6cf")), brick = tex(brickTex());
    face(wall, 26, 0, -7.5 - O, Math.PI); face(wall, 26, 0, 7.5 + O, 0); face(wall, 15, -13 - O, 0, -Math.PI / 2); face(wall, 15, 13 + O, 0, Math.PI / 2);
    const fw = new THREE.Mesh(new THREE.BoxGeometry(8, H + 2.6, 0.6), brick); fw.position.set(-6.5, (H + 2.6) / 2, -7.95); fw.castShadow = true; part.group.add(fw);
    b.box(26.8, 0.22, 15.8, 0, H, 0, K.roofGrey); b.box(26.8, 0.5, 7, 0, H + 0.22, 0, K.roofGrey); b.box(26.8, 0.3, 2, 0, H + 0.72, 0, K.roofGrey);
    for (const x of [1.5, 3.3, 5.1, 6.9]) b.box(1.1, 0.8, 0.5, x, 1.1, -7.95, K.white);
    b.box(7, 2.9, 9.5, -17, 0, 1.5, K.wall); b.hip(8.4, 2.2, 10.9, -17, 2.9, 1.5, K.roofRed);
  } else {
    // บ้าน 2 ชั้น ผนังขาว หลังคาปั้นหยากระเบื้องน้ำตาลแดงสองหลังติดกัน รั้วปูนขาวรอบบ้าน ประตูไม้ด้านซอยรังสิต-นครนายก 40
    const wall = tex(windowsTex(floors, 8, dark ? "#69707c" : "#f4f2ee", dark ? "#1a2330" : "#5b4a3c", dark ? "#525966" : "#dedad2"));
    face(wall, 26, 0, -7.5 - O, Math.PI); face(wall, 26, 0, 7.5 + O, 0); face(wall, 15, -13 - O, 0, -Math.PI / 2); face(wall, 15, 13 + O, 0, Math.PI / 2);
    b.box(26.4, 0.2, 15.4, 0, H, 0, K.wall); b.hip(14.6, 3.2, 16.8, -6.7, H + 0.2, 0, K.roofRed); b.hip(14.6, 3.2, 16.8, 6.7, H + 0.2, 0, K.roofRed); b.hip(6, 2.2, 7, 0, H + 0.2, 6, K.roofRed);
    b.box(0.22, 1.5, 21, 15.6, -0.25, 0, K.white); b.box(31.4, 1.5, 0.22, 0, -0.25, 10.5, K.white); b.box(31.4, 1.5, 0.22, 0, -0.25, -10.5, K.white);
    b.box(0.22, 1.5, 8.6, -15.6, -0.25, -6.2, K.white); b.box(0.22, 1.5, 8.6, -15.6, -0.25, 6.2, K.white); b.box(0.3, 1.8, 3.8, -15.6, -0.25, 0, K.wood);
  }
  b.build(part);
  return part;
}
