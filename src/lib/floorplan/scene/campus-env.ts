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
import { trafficBoard, walkerSensor } from "./door-sensors";
import { pedWaits, speedFactors, type Rect, type Vehicle, type Walker } from "../campus-traffic.pure";
import { WALK_SPEED } from "../person-pose.pure";
import { areaClear, dogWanderRoute, inBox, nudgeOut, parkedCarBoxes, rerouteAvoiding, roundCorners, segmentBlocked, vehicleObstacles, walkObstacles, type WalkBox } from "../campus-walk.pure";
import { buildCrowd, type CrowdColors, type PersonSpec } from "./people";
import { CAMPUS_PROP_BY_TYPE, FOREST_FILL_DEFAULT, fillDefault, isCampusGround, parkingBayFilled, parkingBays, type CampusProp } from "../campus-props.pure";
import { PROP_COLORS } from "../props.pure";
import { propGeometries } from "./prop-mesh";
import { campusAnimated, campusDecor, DECOR_FILES, campusModel, campusModelHQ, campusModelsReady, GENERAL_BICYCLES, GENERAL_CARS, GENERAL_MOTOS, hasVehicleHQ, TREE_MODELS, type ModelPart, vehicleHQ, withIndex } from "./campus-models";
import { buildBangchak, buildCockpit, BANGCHAK_BAYS, BANGCHAK_CURB, BANGCHAK_DOORS, BANGCHAK_FINISH, BANGCHAK_PEOPLE, bangchakColors, type BangchakKit } from "./bangchak";
import { BANGCHAK_PIECE, pieceAt, pieceCenter } from "../bangchak-pieces.pure";

type Mat = THREE.Material & { opacity: number };
/** live = ของที่ขยับ (ฉากซ่อนเมื่อออกจากระดับแคมปัส) · update เรียกทุกเฟรมเมื่อ live แสดงอยู่ */
/** สีพื้นดินรอบแคมปัส (ฉากใช้แทนพื้นตารางเมื่อมีสภาพแวดล้อม) */
export const campusLand = (dark: boolean) => (dark ? 0x141c18 : 0xdfe6d6);
/** reroute = ให้คนเดินหลบของวางรอบแคมปัสชุดนี้ (ฉากเรียกทุกครั้งที่ของวางเปลี่ยน) */
/**
 * ต้นไม้ที่โหมด Ultra เปลี่ยนเป็นต้นไม้สมจริง (ขั้นที่ 4 แบบ C — scene/ultra.ts trees): พิกัดในกลุ่มของ EnvPart · h = ความสูง (ม.)
 * real = ต้นเดี่ยวที่วางในผัง → ต้นไม้ 3 มิติจริง · forest = ไม้ใหญ่ในป่า → ภาพหลายมุม · bush = ไม้พุ่มในป่า → ภาพหลายมุม
 * รูปทรงเดิมของต้นเหล่านี้อยู่ในวัสดุที่ติด userData.ultraSwap (batch layer(kind, true)) — Ultra ซ่อนวัสดุนั้นแล้ววาดของใหม่แทน
 */
export interface TreeSpot { x: number; z: number; h: number; spin: number; kind: "real" | "forest" | "bush" }
export interface EnvPart { group: THREE.Group; mats: Mat[]; live?: THREE.Object3D[]; update?: (ts: number, dt: number) => void; reroute?: (props: CampusProp[]) => void; trees?: TreeSpot[] }

/** เส้นทางเดินส่งงาน (พิกัดของแคมปัส): จุดแรกและจุดท้ายอยู่ในตัวอาคาร */
// เส้นทางของคนเดินส่งงาน — ต้องผ่านประตูจริงเท่านั้น (ผู้ใช้แจ้ง 2569-10-13 ว่าเห็นคนเดินทะลุตึก): 115 ออกทางโถงกระจกด้านหน้า · 111 เข้าออกทางขั้นบันไดและประตูหลังที่ปลายใต้ · 123 เข้าทางประตูรั้วด้านซอย 40
// 115 ออกทางประตูกระจกอัตโนมัติช่องใต้ของโถง (ผิวนอก x 11.8, z 3.7 → แคมปัส 12.4, 4.45 — รูปถ่ายผู้ใช้ 2569-10-14)
/** กึ่งกลางซอยรังสิต-นครนายก 40 (ด้านหลัง 115) — เดิม −33.5 จากภาพดาวเทียม ซึ่งเหลือที่ว่างหลังรั้ว 115 ราว 11 ม. ทั้งที่ของจริงรั้วติดซอย (Street View + ผู้ใช้ยืนยันความยาวตึก 28 ม. 2569-10-15) จึงเลื่อนซอยเข้ามา 11 ม. และขยายเป็นกว้าง 7.5 ม. · ผู้ใช้วัดจากแผนที่ 2569-10-15: ทางเชื่อมระหว่างสองซอยยาว 40 ม. (ขอบในถึงขอบใน = −18.75 … 21.25) ขอบนอกถึงขอบนอก 55 ม. (แบบจำลองได้ 53 เพราะซอยคุ้มเกล้าฯ ยังกว้าง 5.5 — ขยายไม่ได้ ติดหน้า 111) · อาคาร 123 (CAMPUS_POS) หมู่บ้านฝั่งตะวันตก และของวางริมซอยเลื่อนตาม */
const SOI40 = -22.5;
// (ผู้ใช้แจ้ง 2569-10-15 ว่าคนเดินทะลุของ) เส้นทางเลี่ยงของวางที่เพิ่มหน้า 115: เดินริมซอยที่ x = 21.55 (พ้นรถที่จอดข้างป้อมยาม ถังขยะ เสาไฟฟ้า หม้อแปลง) · ทางเชื่อมด้านใต้เดินที่ z = 13.2 (พ้นแนวรั้ว z = 12) · ประตูข้างของ 115 ออกทางประตูรั้วบานเล็ก (x 3.5) · เข้าลานจอดใหญ่ทางปลายไม้กั้น (z 22.8) — ย้ายของวางมาทับเส้นเหล่านี้ คนจะเดินทะลุอีก
const OUT_115: Pt[] = [[11.6, 4.4], [16, 4.2], [20.2, 3.2]], SOI = 21.55;
const ROUTE_115_111: Pt[] = [...OUT_115, [SOI, -3], [SOI, -8.5], [26.4, -8.5], [27, -6.2], [33.8, -6.2], [33.8, -9]];
const ROUTE_115_123: Pt[] = [...OUT_115, [SOI, 4], [SOI, 12.4], [20.6, 13.0], [SOI40 + 3.2, 13.0], [SOI40 + 3.2, 45.2], [-16.5, 45.2], [-11.8, 45.2]];
const ROUTE_111_123: Pt[] = [[33.8, -9], [33.8, -6.2], [27, -6.2], [26.4, -8.5], [SOI, -8.5], [SOI, 15.4], [15.6, 17.35], [SOI40 + 3.2, 17.35], [SOI40 + 3.2, 45.2], [-16.5, 45.2], [-11.8, 45.2]];
// คนเข้าออกอาคารมากขึ้น (ผู้ใช้สั่ง 2569-10-13): 115 ↔ ลานจอดฝั่งตรงข้าม · 115 ↔ จุดรับส่งของส่วนต่อเติม 111 · ประตูข้างของ 115 ↔ 123
const ROUTE_115_LOT: Pt[] = [...OUT_115, [SOI, 4], [SOI, 9.5], [27.2, 9.5], [27.5, 22.9], [30.5, 23.4], [38, 27]];
/** จุดขอบทางหน้าลานจอดใหญ่ใน ROUTE_115_LOT ([27.5, 22.9]) — ต่อจากนี้ reroute เปลี่ยนเป็นทางไปประตูรถที่จอดอยู่ (lotWalkEnd) */
const LOT_CURB_IDX = OUT_115.length + 3;
/**
 * ปลายทางของคนที่เดินไปลานจอดใหญ่ (ผู้ใช้แจ้ง 2569-10-15: บางคนไปยืนค้างกลางลานจอด รถไปไหนไม่ได้) — เดิมปลายทางคือ (38, 27) กลางทางวิ่งของลาน คนยืนรอ 7–9 วิ
 * รถในลานวิ่งผ่านไม่ได้และคนก็ไม่หลบ → ตอนนี้เดินจากขอบทาง (LOT_CURB_IDX) แทรกระหว่างรถที่จอดอยู่ไปประตูคนขับของคันที่ใกล้ที่สุดแล้วซ่อน (ขึ้นรถ)
 * ไม่มีรถจอด = หยุดที่ขอบทาง
 */
function lotWalkEnd(props: CampusProp[]): Pt[] {
  const curb = ROUTE_115_LOT[LOT_CURB_IDX], cars = parkedCarBoxes(props, 0);
  let best: { door: Pt; d: number } | null = null;
  for (const b of cars) {
    // ประตูข้างรถ: ห่างจากแกนกลางตามด้านกว้างของกล่อง (hw) 0.45 ม. ทั้งสองข้าง — เลือกข้างที่ใกล้ขอบทาง
    for (const sgn of [-1, 1]) {
      const lx = sgn * (b.hw + 0.45), door: Pt = [b.x + lx * b.c, b.z - lx * b.s], d = Math.hypot(door[0] - curb[0], door[1] - curb[1]);
      if (d < 18 && (!best || d < best.d)) best = { door, d };
    }
  }
  return best ? [best.door] : [];
}
const ROUTE_115_ANNEX: Pt[] = [...OUT_115, [SOI, -3], [SOI, -44.5], [29.6, -44.5], [34, -51.2], [37.4, -51.2]];   // ปลายทาง = ประตูอัตโนมัติบานเหนือของส่วนต่อเติม (ผิวนอก x 36, z −51.2)
const ROUTE_SIDE_123: Pt[] = [[2.9, 6.4], [2.9, 8.6], [2.9, 10.6], [4, 11.4], [4, 13.0], [SOI40 + 3.2, 13.0], [SOI40 + 3.2, 45.2], [-16.5, 45.2], [-11.8, 45.2]];
// ทางเดินด้านหลังตึก 111 และส่วนต่อเติม (รูปถ่ายผู้ใช้ 2569-10-13, พนักงานเดินรอบซอกตึกและขึ้นบันไดชั้น 2 ข้างนอกได้ 2569-10-14): พิกัดแคมปัส = พิกัดในผิวนอก + 1 ใน x · พื้นทางเดินหลังตึกสูง 0.64 · [x, z, ความสูง]
// ประตูกระจกทางทิศใต้ของ 111 → ริมตึกด้านใต้ → ซอกหลังตึกผ่านใต้ส่วนยื่น → ทางเดินข้างส่วนต่อเติมเหนือ
const BACK_WALK: [number, number, number][] = [[34.8, -8.2, 0.64], [34.8, -6.45, 0.64], [46.75, -6.45, 0.64], [46.75, -38.5, 0.64], [46.3, -40, 0.64], [46.3, -53, 0.64], [44.5, -55.5, 0]];
// บันไดคอนกรีตหลัง 111 (ขึ้นไปทางใต้ ชานพักชั้น 2 อยู่ที่ z −14.6…−7.4): เดินเลียบซอกหลังตึกไปเชิงบันไดทางเหนือ → ขึ้นบันได → ชานพัก → ประตูชั้น 2
const STAIR_111: [number, number, number][] = [[46.75, -26, 0.64], [46.75, -22.3, 0.64], [45.9, -22.1, 0.64], [45.9, -20.8, 0.64], [45.9, -14.6, 3.7], [45.9, -11, 3.7], [45.4, -11, 3.7]];
// บันไดเหล็กของส่วนต่อเติม (ฝั่งเหนือ): ลานกรวด → ขึ้นสองช่วง → ชานพักชั้น 2 → ประตูชั้น 2 (ผนังเหนือ)
const STAIR_ANNEX: [number, number, number][] = [[35.0, -57.5, 0], [37.6, -55.5, 0.3], [40.4, -55.5, 1.95], [44.0, -55.5, 3.6], [44.3, -54.2, 3.62], [44.3, -53.5, 3.62]];
const flat = (r: [number, number, number][]) => ({ route: r.map(([x, z]) => [x, z] as Pt), ys: r.map((p) => p[2]) });
const WALKERS: { route: Pt[]; ys?: number[]; hide?: boolean; back: boolean; sit: number; stay: number; ph: number; look: number }[] = [
  // ทางเดินหลังตึกและบันไดชั้น 2 (หายเข้าประตูที่ปลายทาง)
  { ...flat(BACK_WALK), hide: true, back: false, sit: 5, stay: 8, ph: 7, look: 4 }, { ...flat(BACK_WALK), hide: true, back: true, sit: 11, stay: 6, ph: 29, look: 9 },
  { ...flat(STAIR_111), hide: true, back: false, sit: 7, stay: 12, ph: 15, look: 12 }, { ...flat(STAIR_111), hide: true, back: true, sit: 13, stay: 9, ph: 41, look: 16 },
  { ...flat(STAIR_ANNEX), hide: true, back: false, sit: 9, stay: 10, ph: 22, look: 18 }, { ...flat(STAIR_ANNEX), hide: true, back: true, sit: 6, stay: 14, ph: 50, look: 20 },
  { route: ROUTE_115_LOT, back: false, sit: 6, stay: 9, ph: 13, look: 2 }, { route: ROUTE_115_LOT, back: true, sit: 10, stay: 7, ph: 38, look: 17 },
  { route: ROUTE_115_ANNEX, back: false, sit: 8, stay: 11, ph: 26, look: 5 }, { route: ROUTE_115_ANNEX, back: true, sit: 12, stay: 9, ph: 3, look: 11 },
  { route: ROUTE_SIDE_123, back: false, sit: 7, stay: 12, ph: 44, look: 15 }, { route: ROUTE_SIDE_123, back: true, sit: 15, stay: 8, ph: 17, look: 19 },
  { route: ROUTE_115_LOT, back: false, sit: 16, stay: 6, ph: 58, look: 7 }, { route: ROUTE_111_123, back: true, sit: 9, stay: 13, ph: 35, look: 1 },
  { route: ROUTE_115_111, back: false, sit: 9, stay: 12, ph: 4, look: 3 }, { route: ROUTE_115_111, back: true, sit: 14, stay: 9, ph: 31, look: 8 },
  { route: ROUTE_115_123, back: false, sit: 11, stay: 14, ph: 9, look: 13 }, { route: ROUTE_115_123, back: true, sit: 16, stay: 10, ph: 52, look: 6 },
  { route: ROUTE_111_123, back: false, sit: 13, stay: 12, ph: 20, look: 21 }, { route: ROUTE_115_111, back: false, sit: 18, stay: 8, ph: 47, look: 10 },
];
/**
 * คนยืนคุยกัน (ผู้ใช้สั่ง 2569-10-15 "เพิ่มฉากคนยืนคุยกันได้ แต่ห้ามคุยกันกลางถนน"): กลุ่มละ 2–3 คน เดินออกจากประตูอาคารพร้อมกัน ไปยืนล้อมวงหันหน้าเข้าหากัน แล้วกลับเข้าอาคาร
 * จุดยืนตรวจแล้วกับของวางจริง: ห่างแถบถนนเกิน 1 ม. ไม่ทับของ (ขยายขอบ 0.45 ม.) ไม่อยู่บนทางเดินหลักหรือทางรถในลาน — ย้ายจุดต้องตรวจซ้ำ (ชุดจำลองใน handoff-floorplan.md)
 * door = จุดออกจากอาคาร (ซ่อนอยู่ตอนรอ) · at = กลางวง · n = จำนวนคน · sit = วินาทีที่อยู่ในอาคาร · stay = วินาทีที่ยืนคุย
 */
const CHATS: { door: Pt; at: Pt; n: number; sit: number; stay: number; ph: number; look: number }[] = [
  { door: OUT_115[0], at: [16.6, 6.8], n: 3, sit: 55, stay: 95, ph: 12, look: 23 },   // ลานหน้าโถง 115 ด้านเหนือของทางเดิน
  { door: OUT_115[0], at: [17.6, 1.8], n: 2, sit: 80, stay: 70, ph: 61, look: 31 },   // ลานหน้าโถง 115 ด้านใต้ (ข้างลานปูพื้น)
  { door: [37.4, -51.2], at: [32.0, -54.0], n: 2, sit: 70, stay: 85, ph: 37, look: 41 },   // หน้าประตูส่วนต่อเติม 111 (ลานกรวด)
  { door: [-11.8, 45.2], at: [-15.5, 47.5], n: 2, sit: 65, stay: 80, ph: 5, look: 47 },   // ข้างประตูอาคาร 123
];
/** จุดยืนของคน k ในวง: รอบกลางวงรัศมี 0.55 ม. (หันหน้าเข้ากลางวงด้วย faceAt) */
const chatSpot = (c: (typeof CHATS)[number], k: number): Pt => { const a = (k / c.n) * Math.PI * 2 + 0.6; return [c.at[0] + Math.sin(a) * 0.55, c.at[1] + Math.cos(a) * 0.55]; };
/**
 * รถในซอย (ขับชิดซ้าย): x ของเลน · ทิศ (1 = ลงใต้) · ความเร็ว หน่วยต่อวินาที · รอบ (วินาที) — นอกช่วงที่วิ่งผ่านรถไม่อยู่ในฉาก
 * ทุกคันเป็นโมเดลจากไฟล์ (ผู้ใช้สั่ง 2569-10-14: ตัดรถกล่องออก ประชาชนขับรถ ขี่มอเตอร์ไซค์ ปั่นจักรยาน) · model = คีย์ใน campus-models.ts · len = ความยาวจริง (เมตร)
 * มอเตอร์ไซค์และจักรยานมีคนขี่ (riderParts) · ยังโหลดโมเดลไม่เสร็จ = รูปทรงสำรองที่ปั้นด้วยโค้ด
 */
const TRAFFIC: { kind: "car" | "pickup" | "van" | "moto" | "bicycle"; model: string; len: number; x: number; dir: 1 | -1; speed: number; period: number; ph: number; color: number }[] = [
  { kind: "car", model: "car-jazz", len: 4.0, x: 22.75, dir: -1, speed: 7.5, period: 34, ph: 2, color: 0 }, { kind: "car", model: "car-accord", len: 4.9, x: 25.25, dir: 1, speed: 6.5, period: 43, ph: 15, color: 2 },
  { kind: "car", model: "car-civic", len: 4.6, x: SOI40 - 1.7, dir: -1, speed: 6, period: 49, ph: 6, color: 1 }, { kind: "car", model: "car-teana", len: 4.9, x: SOI40 + 1.7, dir: 1, speed: 7, period: 57, ph: 33, color: 3 },
  { kind: "car", model: "car-camry", len: 4.9, x: 25.25, dir: 1, speed: 6, period: 61, ph: 40, color: 5 }, { kind: "car", model: "car-teana", len: 4.9, x: 22.75, dir: -1, speed: 6.5, period: 67, ph: 22, color: 4 },
  { kind: "pickup", model: "hilux", len: 5.3, x: SOI40 + 1.7, dir: 1, speed: 6, period: 71, ph: 50, color: 2 }, { kind: "van", model: "ventury", len: 4.74, x: SOI40 - 1.7, dir: -1, speed: 6, period: 73, ph: 9, color: 0 },
  { kind: "moto", model: "moto-pcx", len: 1.95, x: 22.4, dir: -1, speed: 9, period: 29, ph: 11, color: 2 }, { kind: "moto", model: "moto-vario", len: 1.9, x: SOI40 + 2.6, dir: 1, speed: 8, period: 37, ph: 21, color: 3 },
  { kind: "moto", model: "moto-ninja", len: 2.05, x: 25.9, dir: 1, speed: 10, period: 41, ph: 5, color: 1 }, { kind: "moto", model: "moto-vespa", len: 1.85, x: SOI40 - 2.6, dir: -1, speed: 8, period: 45, ph: 30, color: 4 },
  { kind: "bicycle", model: "bicycle", len: 1.75, x: 25.85, dir: 1, speed: 4, period: 80, ph: 12, color: 0 }, { kind: "bicycle", model: "bicycle-retro", len: 1.75, x: SOI40 - 3.0, dir: -1, speed: 3.5, period: 90, ph: 40, color: 2 },
];
/** ซอยทั้งสองยาวออกไปทางเหนือและใต้ของแคมปัส (ภาพดาวเทียม: เป็นหมู่บ้านต่อเนื่องทั้งสองทิศ) */
/**
 * ซอยคุ้มเกล้าฯ และซอย 40 ต่อขึ้นเหนือถึงถนนรังสิต-นครนายก 44 ริมคลอง (ผู้ใช้สั่ง 2569-10-16 — ปั๊มบางจากอยู่หน้าซอย ระหว่างสองซอย)
 * ระยะจริงจากลานจอดถึงหน้าปั๊ม ~788 ม. ย่อเหลือ ~410 ม. (ผู้ใช้เลือก "ย่อระยะ") · ช่วง z −150…−287 เว้นว่างไว้ให้ผู้ใช้วางตึกอพาร์ทเมนต์
 * ปั๊มบางจาก (ชนิด bangchak) ที่ตำแหน่งแนะนำ x 1 z −413.5 หมุน 0 (กว้าง 40 ม. — กึ่งกลางระหว่างทางเท้าซอย 40 x −19.3 กับซอยคุ้มเกล้าฯ x 21.55) = หน้าปั๊มชิดถนน 44 ด้านข้างชิดสองซอย
 */
const ROAD_Z0 = -540, ROAD_LEN = 680, ROAD_MID = ROAD_Z0 + ROAD_LEN / 2, ROAD44_Z = -545;
/**
 * กระบะตู้ทึบของบริษัท (TATA Xenon) ขนของระหว่าง 115 กับ 123 (ผู้ใช้แจ้ง 2569-10-14) — ขับชิดซ้าย
 * เที่ยวไป: ซอยคุ้มเกล้าฯ ลงใต้ → เลี้ยวขวาเข้าทางเชื่อม → ซอย 40 ลงใต้ → จอดหน้า 123 → ออกปลายซอย
 * เที่ยวกลับ: ซอย 40 ขึ้นเหนือ → ทางเชื่อม → ซอยคุ้มเกล้าฯ ขึ้นเหนือ → จอดหน้า 115 → ออกปลายซอย · ระหว่างเที่ยวหายจากฉาก TRUCK_GAP วินาที
 */
// เลนของทางเชื่อม (ถนนกว้าง z 12.35–16.85): ขาเข้าตะวันตก z 16.05 · ขาออกตะวันออก z 14.2 — คนเดินชิดขอบเหนือที่ z 13.0 จึงพ้นแนวรถ (ผู้ใช้แจ้ง 2569-10-14 ว่ารถทะลุคน)
const LANE_W = 16.05, LANE_E = 14.2;
// เลี้ยวขวาจากซอยคุ้มเกล้าฯ เข้าทางเชื่อม: ชิดเลนซ้ายเข้ามา 0.65 ม. ก่อนถึงปากทาง แล้วเลี้ยวที่ x 24.6 — ตัวรถหมุนรอบจุดกลางที่มุม ท้ายกระบะ (ยาว 5.6 ม.) กวาดออกไป 2.8 ม.
// เลี้ยวที่ x 25.25 เดิม ท้ายทับรถที่จอดในลานริมปากทาง (x ≥ 27.55) · ตัดมุม 45° ท้ายทับมุมร้าน (x 27.5, z 14.1) — จำลองแล้วทั้งคู่ (ผู้ใช้แจ้ง 2569-10-15: รถเลี้ยวทะลุ) · มุมอื่นคงแหลม (ด้านในมุมเป็นทางเท้า)
const TRUCK_LEGS: { path: Pt[]; stopAt: Pt; stay: number }[] = [
  { path: [[25.25, ROAD_Z0], [25.25, 9.5], [24.6, 12.5], [24.6, LANE_W], [SOI40 + 1.7, LANE_W], [SOI40 + 1.7, ROAD_Z0 + ROAD_LEN]], stopAt: [SOI40 + 1.7, 46.5], stay: 12 },
  { path: [[SOI40 - 1.7, ROAD_Z0 + ROAD_LEN], [SOI40 - 1.7, LANE_E], [22.75, LANE_E], [22.75, ROAD_Z0]], stopAt: [22.75, 0], stay: 12 },
];
const TRUCK_SPEED = 6, TRUCK_GAP = 30;
/** มอเตอร์ไซค์ส่งเอกสาร: เส้นทางเดียวกับกระบะ (เข้าจากปลายซอย ออกปลายซอย — เดิมโผล่และหายกลางทางเชื่อม) จอดหน้า 123 แล้วกลับมาจอดหน้า 115 */
const COURIER_LEGS = TRUCK_LEGS.map((l) => ({ ...l, stay: 8 })), COURIER_SPEED = 7, COURIER_GAP = 20;
/**
 * แถบที่รถวิ่งของถนน (คนที่จะก้าวเข้าแถบนี้ต้องดูรถก่อน) และทางม้าลายหน้า 115 (รถหยุดให้คนข้าม) — พิกัดแคมปัส
 * ขอบทางเท้าที่คนเดินเลียบถนน (ซอยคุ้มเกล้าฯ x 21.55 · ซอย 40 x SOI40 + 3.2 · ทางเชื่อม z 13.0 และ 17.35) อยู่นอกแถบ
 */
const BANDS: Rect[] = [
  { x0: 21.85, x1: 26.6, z0: ROAD_Z0, z1: ROAD_Z0 + ROAD_LEN },
  { x0: SOI40 - 3.0, x1: SOI40 + 3.0, z0: ROAD_Z0, z1: ROAD_Z0 + ROAD_LEN },
  { x0: SOI40 + 3.0, x1: 21.85, z0: 13.3, z1: 16.95 },
];
const CROSSWALKS: Rect[] = [{ x0: 21.7, x1: 26.4, z0: 8, z1: 11 }, { x0: 21.7, x1: 26.4, z0: -10, z1: -7 }];
/**
 * ทางรถเข้าออกลานจอดที่ตัดทางเท้าฝั่งตะวันออกของซอยคุ้มเกล้าฯ (CURB_E) — ทำงานแบบทางม้าลาย: รถหยุดก่อนทางเท้าเมื่อมีคนเดินมา คนบนทางเท้าเดินต่อ
 * parkingArrivals เติมตามเส้นทางรถของลานชุดปัจจุบัน (สร้างใหม่ทุกครั้งที่ของวางเปลี่ยน) · เดิมรถหยุดช้าจนตัวรถคร่อมทางเท้าแล้ว คนเดินผ่านไม่ได้ รอกันจนค้างทั้งซอย (จำลอง 30 นาที 2569-10-15)
 */
const DRIVEWAYS: Rect[] = [];
const crossings = () => (DRIVEWAYS.length ? [...CROSSWALKS, ...DRIVEWAYS] : CROSSWALKS);
/** ครึ่งความกว้างของพาหนะแต่ละชนิด (เมตร) */
const HALF: Record<string, number> = { car: 0.9, pickup: 0.95, van: 0.95, moto: 0.4, bicycle: 0.35 };
/** รถหนึ่งคันตามตำแหน่งที่วาดเฟรมนี้ (makeRotationY: ทิศหน้ารถ = คอลัมน์แกน z) — null = ซ่อนอยู่ */
function vehicleAt(id: number, m: THREE.Matrix4, half: number, len: number, speed: number, f: number): Vehicle | null {
  const e = m.elements; if (e[8] === 0 && e[10] === 0) return null;
  return { id, x: e[12], z: e[14], hx: e[8], hz: e[10], half, len, speed, f };
}
/** คนที่มองเห็นระดับพื้นทั้งแคมปัส (พิกัดแคมปัส) — เขียนไว้ใน walkerSensor เฟรมก่อน */
function campusWalkers(g: THREE.Vector3): Walker[] {
  const out: Walker[] = []; for (let i = 0; i < walkerSensor.n; i++) if (walkerSensor.shown[i] && walkerSensor.y[i] - g.y < 1) out.push({ x: walkerSensor.x[i] - g.x, z: walkerSensor.z[i] - g.z, hx: walkerSensor.hx[i] ?? 0, hz: walkerSensor.hz[i] ?? 0 }); return out;
}
/** ให้คนที่กำลังจะก้าวลงถนนยืนรอ (เพิ่มเวลาที่ถูกรั้งไว้ของคนนั้น) */
function crowdWaits(crowd: { pos: Float32Array; head: Float32Array; ahead: Float32Array; hold: Float32Array; shown: Uint8Array }, n: number, vehicles: Vehicle[], dt: number) {
  for (let i = 0; i < n; i++) {
    const hx = crowd.head[i * 2], hz = crowd.head[i * 2 + 1]; if (!crowd.shown[i] || (!hx && !hz)) continue;
    const x = crowd.pos[i * 2], z = crowd.pos[i * 2 + 1];
    // จุดข้างหน้าตามเส้นทางจริง (หัวเลี้ยวเลี้ยวตาม) — เดิมพุ่งตรงตามทิศที่หัน คนขับที่จะเลี้ยวเลียบขอบซอยในอีก 0.5 ม. จึงถูกนับว่าข้ามถนนตัดหน้ารถที่กำลังเลี้ยวเข้าลาน แล้วรอกันกับรถคันนั้น
    const ax = crowd.ahead[i * 2], az = crowd.ahead[i * 2 + 1];
    if (Math.hypot(ax - x, az - z) > 0.05 && pedWaits({ x, z }, { x: ax, z: az }, vehicles, BANDS, crossings())) crowd.hold[i] += dt;
  }
}
/** ตำแหน่งข้างหน้าตามเส้นทาง 0.3–1.2 วินาที (รถที่กำลังจะเลี้ยวต้องดูเลนที่จะเลี้ยวเข้าไป) — pose คืน matrix ที่ใช้ร่วมกัน จึงอ่านค่าทันที */
function probeOf(pose: (t: number) => THREE.Matrix4, t: number, x0: number, z0: number) {
  const out: { x: number; z: number; d: number }[] = [];
  for (const k of [0.3, 0.6, 0.9, 1.2]) { const e = pose(t + k).elements; if (e[8] === 0 && e[10] === 0) break; const d = Math.hypot(e[12] - x0, e[14] - z0); if (d > 0.3) out.push({ x: e[12], z: e[14], d }); }
  return out;
}
/** รถวิ่งตามขาเดินทาง (ไป → จอด stay วินาที → ไปต่อจนสุดถนน → หายไป gap วินาที → ขาถัดไป) */
function legRunner(defs: { path: Pt[]; stopAt: Pt; stay: number }[], speed: number, gap: number, mtx: THREE.Matrix4, zero: THREE.Matrix4) {
  const legs = defs.map((l) => {
    const len = [0]; let stop = 0, best = Infinity;
    for (let i = 1; i < l.path.length; i++) {
      const [ax, az] = l.path[i - 1], [bx, bz] = l.path[i], sl = Math.hypot(bx - ax, bz - az); len.push(len[i - 1] + sl);
      const t = Math.max(0, Math.min(1, ((l.stopAt[0] - ax) * (bx - ax) + (l.stopAt[1] - az) * (bz - az)) / (sl * sl || 1))), dd = Math.hypot(ax + (bx - ax) * t - l.stopAt[0], az + (bz - az) * t - l.stopAt[1]);
      if (dd < best) { best = dd; stop = len[i - 1] + t * sl; }
    }
    return { path: l.path, len, stop, stay: l.stay, total: len[len.length - 1], dur: len[len.length - 1] / speed + l.stay + gap };
  });
  const cycle = legs.reduce((a, l) => a + l.dur, 0);
  return (ts: number) => {
    let t = ((ts % cycle) + cycle) % cycle, leg = legs[0];
    for (const l of legs) { leg = l; if (t < l.dur) break; t -= l.dur; }
    const go = leg.stop / speed, d = t < go ? t * speed : t < go + leg.stay ? leg.stop : (t - leg.stay) * speed;
    if (d > leg.total) return zero;
    let k = 1; while (k < leg.len.length - 1 && leg.len[k] < d) k++;
    const p0 = leg.path[k - 1], p1 = leg.path[k], q = (d - leg.len[k - 1]) / (leg.len[k] - leg.len[k - 1] || 1);
    return mtx.makeRotationY(Math.atan2(p1[0] - p0[0], p1[1] - p0[1])).setPosition(p0[0] + (p1[0] - p0[0]) * q, -0.25, p0[1] + (p1[1] - p0[1]) * q);
  };
}
/** คนเดินระหว่างอาคารวาดใหญ่กว่าสัดส่วนจริง ให้เห็นได้เมื่อมองทั้งแคมปัส */
const WALKER_SCALE = 1;   // ขนาดจริง (ผู้ใช้แจ้ง 2569-10-15 ว่า 1.15 ยังสูงจนทะลุชายคาเตี้ย)   // ผู้ใช้แจ้ง 2569-10-14 ว่า 1.8 ใหญ่เกินเมื่อเทียบกับประตูและรถ

function colors(dark: boolean) {
  return dark
    ? { road: 0x1d2128, patch: 0x171a20, land: 0x141c18, mark: 0x7d838c, grass: 0x173322, lot: 0x232831, walk: 0x3a4049, hedge: 0x1e5a38, tree: 0x1f7a58, trunk: 0x5a4632, wall: 0x596170, roofGrey: 0x343a44, roofRed: 0x5e3128, pole: 0x4a4f58, wire: 0x6a7078, glass: 0x1a2330, white: 0x8f96a3, wood: 0x5a4332, tint: 0x8f96a3, cars: [0x8d939c, 0x5b616b, 0x7a2f2c, 0x2f4f86, 0x3a3f47] }
    : { road: 0x858b93, patch: 0x767c84, land: 0xdfe6d6, mark: 0xf4f4ee, grass: 0xa5cf96, lot: 0x9aa0a8, walk: 0xd3d8de, hedge: 0x4f9f60, tree: 0x35a87c, trunk: 0x8a6a48, wall: 0xf1eee8, roofGrey: 0x8e939b, roofRed: 0xa9584a, pole: 0x7b8088, wire: 0x4a4f58, glass: 0x33414f, white: 0xf7f7f4, wood: 0x8a6240, tint: 0xffffff, cars: [0xf2f3f5, 0xb9bec6, 0xc0413b, 0x3f6fc4, 0x40454d] };
}

/** สีผนังบ้านรอบ ๆ [กลางวัน, กลางคืน] */
const HOUSE_WALLS = [[0xf1eee8, 0xf3e6c8, 0xf6d9c4, 0xdfe9d6, 0xe3e6ea], [0x4a4f58, 0x4f4a3c, 0x54463e, 0x414a42, 0x454a52]];
/**
 * ชนิดผิวของวัสดุจากสี (โหมด Ultra ใช้เลือกลายผิว — scene/ultra.ts FINISH) · batch() รวมของเป็น mesh ตามสี จึงรู้ชนิดได้จากสีของชุด colors()
 * เพิ่มสีใหม่ใน colors() ที่เป็นผิวถนน หลังคา ผนัง ฯลฯ ให้เพิ่มที่นี่ด้วย ไม่งั้นโหมด Ultra เห็นเป็นสีเรียบไม่มีลาย
 */
const FINISH_BY_COLOR = (() => {
  const m = new Map<number, string>();
  for (const dark of [false, true]) {
    const K = colors(dark), put = (f: string, ...cs: number[]) => cs.forEach((c) => m.set(c, f));
    put("asphalt", K.road, K.patch, K.lot); put("paving", K.walk); put("grass", K.grass); put("land", K.land);
    put("plaster", K.wall, ...HOUSE_WALLS[dark ? 1 : 0]); put("roof", K.roofGrey, K.roofRed); put("glass", K.glass);
    // ปั๊มบางจาก (bangchak.ts) — สีที่ไม่ชนกับสีของฉากเดิมเท่านั้น (สีซ้ำใช้ผิวเดิม)
    const P = bangchakColors(dark); for (const [f, keys] of BANGCHAK_FINISH) for (const key of keys) if (!m.has(P[key])) m.set(P[key], f);
  }
  return m;
})();

/** ชนิดของในฉากที่ผู้ใช้ซ่อนได้จากเมนู "มุมมอง" — mesh ที่ติดป้าย userData.hide ตามชนิดนี้ (floor-scene.ts applyHideKinds) */
export type HideKind = "tree" | "house" | "car" | "people";
/**
 * กองรูปทรงตามสี แล้วรวมเป็น mesh เดียวต่อสี — flat = แผ่นราบบนพื้น (ไม่ทอดเงา)
 * layer(kind) = ชิ้นที่ใส่ต่อจากนี้แยกกองไว้ต่างหากและติดป้าย userData.hide (ซ่อนแยกได้) · layer(null) กลับกองรวม
 */
/**
 * ลายกระเบื้องหลังคา (ผู้ใช้ส่งรูปหลังคาบ้านทั่วไป 2569-10-15 "จะได้ไม่เป็นเรียบ ๆ"): หนึ่งช่องของภาพ = กระเบื้องลอนหนึ่งแผ่น
 * แถวขนานชายคา (UV ของหลังคาปั้นหยา: v ไล่จากชายคาขึ้นสัน) · ภาพเป็นสีเทาอ่อน คูณกับสีหลังคาของวัสดุ — ใช้กับทุกหลังคาที่สร้างด้วย hip()
 */
let roofTileTex: THREE.CanvasTexture | null = null;
function roofTiles(): THREE.CanvasTexture {
  if (roofTileTex) return roofTileTex;
  const W = 64, H = 64, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
  if (g) {
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      // ลอนโค้งตามแนวกว้าง (สว่างกลางลอน มืดที่ร่อง) · แต่ละแถวสว่างขึ้นไปทางสัน และมีเงาเข้มใต้ขอบแผ่นบน (ล่างสุดของช่อง = ชายคาของแถว)
      const u = x / W, v = 1 - y / H, wave = 0.8 + 0.2 * Math.sin(u * Math.PI * 2 - Math.PI / 2) * -1, lap = v < 0.12 ? 0.55 + 0.45 * (v / 0.12) : 1, grad = 0.86 + 0.14 * v;
      const k = Math.round(255 * Math.min(1, wave * lap * grad)), o = (y * W + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = k; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  roofTileTex = new THREE.CanvasTexture(cv); roofTileTex.colorSpace = THREE.SRGBColorSpace; roofTileTex.wrapS = roofTileTex.wrapT = THREE.RepeatWrapping; roofTileTex.anisotropy = 4;
  roofTileTex.repeat.set(44, 11); return roofTileTex;
}
/** สันหลังคา (ครอบสัน) ตามขอบของหลังคาปั้นหยาจากมุมชายคาถึงยอด */
function ridgeBeam(a: THREE.Vector3, c: THREE.Vector3, t: number) {
  const g = new THREE.BoxGeometry(t, t * 0.7, a.distanceTo(c)), o = new THREE.Object3D();
  o.position.copy(a).add(c).multiplyScalar(0.5); o.lookAt(c); o.updateMatrix(); return g.applyMatrix4(o.matrix);
}
function batch() {
  const layers = new Map<string, { kind: HideKind | null; swap: boolean; cast: Map<number, THREE.BufferGeometry[]>; flat: Map<number, THREE.BufferGeometry[]> }>();
  let cast!: Map<number, THREE.BufferGeometry[]>, flat!: Map<number, THREE.BufferGeometry[]>;
  /** สีที่ใช้เป็นหลังคาปั้นหยา — วัสดุของสีนี้ได้ลายกระเบื้อง */
  const tileColors = new Set<number>();
  /** swap = ของที่โหมด Ultra เปลี่ยนเป็นต้นไม้สมจริง (TreeSpot) — วัสดุแยกจากของชนิดเดียวกันที่ไม่เปลี่ยน */
  const layer = (kind: HideKind | null, swap = false) => { const key = `${kind}|${swap ? 1 : 0}`; let L = layers.get(key); if (!L) layers.set(key, (L = { kind, swap, cast: new Map(), flat: new Map() })); cast = L.cast; flat = L.flat; };
  layer(null);
  // รูปทรงที่มี index (กล่อง ทรงกระบอก) กับที่ไม่มี (ExtrudeGeometry) รวมกันไม่ได้ จึงใส่ index ให้ทุกชิ้น (withIndex — ไม่แตกจุดยอดเป็นต่อมุมสามเหลี่ยม)
  const put = (map: Map<number, THREE.BufferGeometry[]>, color: number, raw: THREE.BufferGeometry) => { const geo = withIndex(raw); const l = map.get(color); if (l) l.push(geo); else map.set(color, [geo]); };
  /**
   * รวมเป็นก้อนตามชนิดผิว (FINISH_BY_COLOR — ชุดที่ Ultra ใช้เลือกลายผิว) ไม่ใช่ตามสี: สีฝังเป็นสีจุดยอด (2569-10-16)
   * เดิมก้อนละสี ~120 ก้อน = 120 คำสั่งวาด × (ภาพหลัก + เงา + AO) ราวครึ่งหนึ่งของทั้งเฟรม — ชุดวัด GTX 1650 SUPER Ultra C เครื่องติดที่ CPU ส่งคำสั่งวาด
   * หลังคากระเบื้อง (มีลายผิวของตัวเอง) ยังแยกตามสี
   */
  const tint = new THREE.Color();
  const painted = (g: THREE.BufferGeometry, color: number) => { tint.setHex(color); const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = tint.r; c[i * 3 + 1] = tint.g; c[i * 3 + 2] = tint.b; } g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; };
  return {
    box(w: number, h: number, d: number, x: number, y0: number, z: number, color: number, rotY = 0, isFlat = false) {
      const geo = new THREE.BoxGeometry(w, h, d); if (rotY) geo.rotateY(rotY);
      put(isFlat ? flat : cast, color, geo.translate(x, y0 + h / 2, z));
    },
    cyl(r: number, h: number, x: number, y0: number, z: number, color: number, rTop = r) { put(cast, color, new THREE.CylinderGeometry(rTop, r, h, 12).translate(x, y0 + h / 2, z)); },
    ball(r: number, x: number, y: number, z: number, color: number) { put(cast, color, new THREE.SphereGeometry(r, 12, 9).translate(x, y, z)); },
    /** หลังคาปั้นหยา: ฐานสี่เหลี่ยม w × d ยอดสูง h */
    hip(w: number, h: number, d: number, x: number, y0: number, z: number, color: number) {
      put(cast, color, new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).scale(w, h, d).translate(x, y0 + h / 2, z)); tileColors.add(color);
      // ครอบสันสี่เส้นจากมุมชายคาถึงยอด (สีเข้มกว่าแผ่นหลังคาเล็กน้อย เหมือนรูปถ่าย)
      const top = new THREE.Vector3(x, y0 + h + 0.04, z), cap = new THREE.Color(color).multiplyScalar(0.78).getHex(), t = Math.min(0.26, Math.max(0.12, Math.min(w, d) * 0.02));
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(cast, cap, ridgeBeam(new THREE.Vector3(x + (sx * w) / 2, y0 + 0.02, z + (sz * d) / 2), top, t));
    },
    geo(color: number, g: THREE.BufferGeometry, isFlat = false) { put(isFlat ? flat : cast, color, g); },
    layer,
    build(part: EnvPart) {
      for (const L of layers.values()) for (const [map, shadow] of [[L.cast, true], [L.flat, false]] as const) {
        const kind = L.kind;
        // จัดกลุ่ม: หลังคากระเบื้องตามสี (มีลาย) · ที่เหลือตามชนิดผิว
        const groups = new Map<string, { tile: number | null; finish: string | undefined; list: THREE.BufferGeometry[] }>();
        for (const [color, list] of map) {
          const tile = tileColors.has(color), finish = FINISH_BY_COLOR.get(color), key = tile ? `t${color}` : `f${finish ?? ""}`;
          let G = groups.get(key); if (!G) groups.set(key, (G = { tile: tile ? color : null, finish, list: [] }));
          for (const g of list) G.list.push(tile ? g : painted(g, color));
        }
        for (const G of groups.values()) {
          // สองด้าน: ผิวรถจากไฟล์ที่ลดความละเอียดมีช่องบาง/หน้าคว่ำ — ด้านเดียวจะมองทะลุ (ผู้ใช้แจ้ง 2569-10-14 ว่ารถดูแตกและทะลุ)
          const mat = new THREE.MeshLambertMaterial(G.tile !== null ? { color: G.tile, side: THREE.DoubleSide, map: roofTiles() } : { color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
          mat.userData.base = 1; mat.userData.finish = G.finish; if (L.swap) mat.userData.ultraSwap = true; part.mats.push(mat as Mat);
          const m = new THREE.Mesh(mergeGeometries(G.list), mat); m.castShadow = shadow; m.receiveShadow = true; if (kind) m.userData.hide = kind; part.group.add(m); G.list.forEach((g) => g.dispose());
        }
      }
      // จุดต้นไม้ที่ Ultra เปลี่ยนเป็นต้นไม้สมจริง (ultra.ts หาจาก userData ของกลุ่ม)
      if (part.trees?.length) part.group.userData.trees = part.trees;
    },
  };
}

type Parts = Map<string, THREE.BufferGeometry[]>;
const DARK_PART = 0x1c1f24, LAMP = 0xfff3c4, TAIL = 0xd9302c;
/**
 * สีของรถบริษัทตามคันจริง [กลางวัน, กลางคืน] ต่อชื่อชิ้นในไฟล์ที่แปลงแล้ว (paint / roof / ...) — ชิ้นที่ไม่อยู่ในตารางใช้ COMPANY_PART
 * เพิ่มรถคันใหม่ = แปลงไฟล์ให้ใช้ชื่อชิ้นชุดเดียวกัน + เพิ่มแถวที่นี่ + FILES ใน campus-models.ts + ชนิดในคลัง
 */
const COMPANY_CARS: Record<string, Record<string, [number, number]>> = {
  // ไฟหน้าของ C-HR เป็นเลนส์ใสสีเทา ไม่ใช่สีเหลืองของ LAMP
  chr: { paint: [0xeeeeea, 0x8e8e8a], roof: [0x151619, 0x0c0d0f], lamp: [0xc9d0d8, 0x9aa2ab] },
  xenon: { paint: [0xf2f2ef, 0x8e8e8a], silver: [0xb9bcc0, 0x5c5e61] },
  hilux: { paint: [0xb5b5b1, 0x646461] },
  ventury: { paint: [0xf1f1ee, 0x8e8e8a] },
  coaster: { paint: [0xeee4c8, 0x8c8676] },
  mustang: { paint: [0xc8232c, 0x7a1f24], rim: [0x2c2e33, 0x17181b] },
  // Porsche Panamera Turbo S รถผู้บริหาร (ผู้ใช้ส่งไฟล์และภาพสีจริง 2569-10-15): ขาวมุก หลังคากระจกดำ — ไฟล์คมชัด hq/porsche-panamera.glb · ค่าตรงนี้ใช้กับรูปทรงสำรอง
  panamera: { paint: [0xdcdedb, 0x8e9092], rim: [0x3a3c40, 0x1c1d20] },
  // Mini Cooper SE (ผู้ใช้ส่งลิงก์รุ่นที่ต้องการ 2569-10-14): ขาว หลังคาดำ ฝาครอบกระจกมองข้างและแถบกระจังสีเหลือง ล้อเทา
  mini: { paint: [0xeceef0, 0x8e9092], accent: [0xf2c200, 0x7a6200], rim: [0x9a9da2, 0x4e5052] },
};
const COMPANY_PART: Record<string, [number, number]> = {
  roof: [0x151619, 0x0c0d0f], trim: [DARK_PART, 0x121418], tire: [0x16171a, 0x0e0f11], rim: [0xb4b6ba, 0x5a5b5e], chrome: [0xd4d5d8, 0x6a6b6e], silver: [0x8c8e92, 0x46474a], amber: [0xf0a020, 0x7a5418], accent: [0xf2c200, 0x7a6200],
};
/** สีของชิ้นรถทั่วไปจากไฟล์ .glb: paint = สีของคันนั้น · กระจก ไฟ ยาง สีกลาง · ชิ้นอื่น (k0..k5) ใช้สีเดิมของไฟล์ กลางคืนหรี่ลงครึ่ง */
function generalTone(mat: string, color: number, paint: number, dark: boolean, glass: number): number {
  return mat === "paint" ? paint : mat === "glass" ? glass : mat === "lamp" ? LAMP : mat === "tail" ? TAIL : mat === "amber" ? COMPANY_PART.amber[dark ? 1 : 0] : mat === "tire" ? COMPANY_PART.tire[dark ? 1 : 0]
    : dark ? new THREE.Color(color).multiplyScalar(0.5).getHex() : color;
}
/** สีของชิ้นรถบริษัทตามชื่อชิ้น (ใช้ทั้งไฟล์ .glb และรูปทรงสำรองที่ปั้นด้วยโค้ด) */
function companyTone(type: string, key: string, dark: boolean, glass: number, hub: number): number {
  const t = COMPANY_CARS[type]?.[key] ?? COMPANY_PART[key];
  return t ? t[dark ? 1 : 0] : key === "glass" ? glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? hub : DARK_PART;
}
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
/** รถสปอร์ตสองประตูทรงฟาสต์แบ็ก (Ford Mustang ของผู้บริหารที่จอดประจำหน้าอาคาร 115): ตัวถังเตี้ย ฝากระโปรงยาวมีโหนก หลังคาลาดลงท้าย ท้ายสั้นมีสปอยเลอร์ ไฟท้ายสามแท่ง */
function mustangParts(): Parts {
  const k = partKit();
  k.box("paint", 1.92, 0.4, 4.7, 0, 0.26, 0); k.box("paint", 1.84, 0.1, 2.0, 0, 0.66, 1.3); k.box("paint", 1.1, 0.05, 1.5, 0, 0.76, 1.35); k.box("paint", 1.84, 0.12, 0.62, 0, 0.66, -2.02);
  k.box("glass", 1.6, 0.34, 1.75, 0, 0.66, -0.62); k.box("paint", 1.5, 0.06, 0.95, 0, 1.0, -0.45);
  k.m.get("paint")!.push(new THREE.BoxGeometry(1.5, 0.06, 0.95).rotateX(-0.36).translate(0, 0.9, -1.33), new THREE.BoxGeometry(1.5, 0.05, 0.6).rotateX(0.62).translate(0, 0.86, 0.26));
  for (const x of [-0.77, 0.77]) k.box("paint", 0.07, 0.34, 0.09, x, 0.66, -0.5);
  k.box("dark", 1.96, 0.18, 0.14, 0, 0.2, 2.33); k.box("dark", 1.96, 0.18, 0.14, 0, 0.2, -2.33); k.box("dark", 1.25, 0.2, 0.05, 0, 0.42, 2.36); k.box("dark", 1.7, 0.05, 0.16, 0, 0.8, -2.26);
  for (const x of [-0.74, 0.74]) { k.box("lamp", 0.32, 0.12, 0.06, x, 0.5, 2.35); k.box("paint", 0.16, 0.09, 0.12, x * 1.34, 0.72, 0.3); }
  for (const x of [-0.8, -0.64, -0.48, 0.48, 0.64, 0.8]) k.box("tail", 0.1, 0.22, 0.06, x, 0.46, -2.35);
  for (const x of [-0.9, 0.9]) for (const z of [-1.5, 1.5]) k.wheel(0.36, 0.28, x, z);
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
/**
 * รถพยาบาลแบบรถตู้หลังคาสูง: ตัวถังขาว แถบแดงส้มคู่แถบเหลืองเขียวรอบคัน กากบาทแดงข้างตัวถัง แผงไฟฉุกเฉินน้ำเงิน-แดงบนหลังคา กระจกห้องผู้ป่วยทึบ
 * หน้ารถหัน +z พื้นล้ออยู่ที่ y = 0 · ชิ้นแยกตามสี paint glass dark hub lamp tail stripe stripe2 cross blue red
 */
function ambulanceParts(): Parts {
  const k = partKit();
  // ตัวถังล่างตลอดคัน · ห้องคนขับ (เตี้ยกว่า) · ห้องผู้ป่วยหลังคาสูง · ครอบหลังคาลาดหน้าห้องผู้ป่วย
  k.box("paint", 1.95, 0.95, 5.3, 0, 0.38, 0); k.box("paint", 1.88, 0.86, 1.3, 0, 1.33, 1.72); k.box("paint", 1.95, 1.12, 3.72, 0, 1.33, -0.79); k.box("paint", 1.7, 0.2, 0.7, 0, 2.19, 1.35);
  k.box("paint", 1.86, 0.34, 0.5, 0, 0.99, 2.42);
  // กระจกหน้าเอียง กระจกข้างห้องคนขับ กระจกทึบห้องผู้ป่วย กระจกประตูท้าย
  k.m.set("glass", [new THREE.BoxGeometry(1.7, 0.78, 0.05).rotateX(-0.42).translate(0, 1.7, 2.46)]);
  for (const x of [-0.95, 0.95]) { k.box("glass", 0.03, 0.52, 0.86, x, 1.5, 1.74); k.box("dark", 0.03, 0.44, 1.0, x * 1.035, 1.72, 0.25); k.box("dark", 0.03, 0.44, 1.0, x * 1.035, 1.72, -1.05); k.box("paint", 0.2, 0.16, 0.12, x * 1.12, 1.46, 2.2); }
  for (const x of [-0.46, 0.46]) k.box("dark", 0.7, 0.46, 0.03, x, 1.7, -2.66);
  // แถบสีรอบคัน และกากบาทแดงข้างตัวถัง
  for (const x of [-0.985, 0.985]) { k.box("stripe", 0.03, 0.24, 5.2, x, 0.98, 0); k.box("stripe2", 0.03, 0.1, 5.2, x, 0.86, 0); k.box("cross", 0.03, 0.66, 0.2, x, 1.5, -2.05); k.box("cross", 0.03, 0.2, 0.66, x, 1.73, -2.05); }
  k.box("stripe", 1.9, 0.24, 0.03, 0, 0.98, -2.66); k.box("stripe2", 1.9, 0.1, 0.03, 0, 0.86, -2.66); k.box("stripe", 1.86, 0.2, 0.03, 0, 1.02, 2.68);
  // ไฟฉุกเฉิน: แผงบนหลังคาหน้า (น้ำเงินซ้าย แดงขวา) และดวงเล็กมุมหลังคาท้าย
  k.box("dark", 1.6, 0.06, 0.4, 0, 2.45, 0.78); k.box("blue", 0.62, 0.17, 0.32, -0.46, 2.51, 0.78); k.box("red", 0.62, 0.17, 0.32, 0.46, 2.51, 0.78); k.box("lamp", 0.22, 0.15, 0.3, 0, 2.51, 0.78);
  for (const x of [-0.74, 0.74]) { k.box(x < 0 ? "blue" : "red", 0.32, 0.12, 0.14, x, 2.45, -2.5); k.box("lamp", 0.38, 0.18, 0.05, x * 0.98, 0.7, 2.67); k.box("tail", 0.14, 0.46, 0.05, x * 1.16, 0.95, -2.66); }
  // กันชน กระจังหน้า ล้อ
  k.box("dark", 1.98, 0.22, 0.16, 0, 0.3, 2.68); k.box("dark", 1.98, 0.22, 0.16, 0, 0.3, -2.68); k.box("dark", 1.0, 0.2, 0.04, 0, 0.66, 2.68); k.box("dark", 1.9, 0.1, 5.0, 0, 0.3, 0);
  for (const x of [-0.87, 0.87]) for (const z of [-1.6, 1.72]) k.wheel(0.37, 0.27, x, z);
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
/** กระบะตู้ทึบ TATA Xenon (รูปทรงสำรองเมื่อโหลดไฟล์ .glb ไม่ได้): หน้ารถหัน +z ยาว 5.6 ม. แค็บตอนเดียว ตู้ขาวสูง 2.7 ม. */
function xenonParts(): Parts {
  const k = partKit();
  k.box("paint", 1.78, 0.5, 1.15, 0, 0.6, 2.0); k.box("paint", 1.78, 1.28, 1.45, 0, 0.6, 0.72); k.box("glass", 1.66, 0.5, 0.05, 0, 1.28, 1.46);
  for (const s of [-1, 1]) k.box("glass", 0.05, 0.48, 1.0, s * 0.89, 1.28, 0.8);
  k.box("dark", 1.84, 0.32, 0.2, 0, 0.42, 2.52); k.box("paint", 1.98, 2.0, 2.6, 0, 0.66, -1.36); k.box("dark", 0.9, 0.2, 4.6, 0, 0.42, -0.2);
  for (const z of [1.72, -1.43]) for (const s of [-1, 1]) k.wheel(0.36, 0.24, s * 0.79, z);
  for (const s of [-1, 1]) { k.box("lamp", 0.3, 0.12, 0.05, s * 0.66, 0.85, 2.58); k.box("tail", 0.26, 0.12, 0.05, s * 0.72, 0.52, -2.68); k.box("amber", 0.02, 0.3, 0.05, s * 1.0, 2.2, -0.3); }
  return k.m;
}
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

/** คนขี่มอเตอร์ไซค์/จักรยาน (หน้าหัน +z ฐานที่พื้น) — ลำตัว แขนจับแฮนด์ ขา หัว และหมวกกันน็อก (มอเตอร์ไซค์) */
function riderParts(moto: boolean): Parts {
  const k = partKit(), y = moto ? 0.66 : 0.82, lean = moto ? 0 : 0.12;
  k.box("rider", 0.36, 0.52, 0.24, 0, y, -0.12 + lean); for (const s of [-1, 1]) { k.box("rider", 0.1, 0.1, 0.42, s * 0.2, y + 0.38, 0.12 + lean); k.box("pants", 0.14, 0.14, 0.4, s * 0.12, y - 0.04, 0.04); k.box("pants", 0.12, y - 0.1, 0.12, s * 0.14, 0.1, 0.24); }
  k.ball("skin", 0.11, 0, y + 0.66, -0.08 + lean); if (moto) k.ball("helmet", 0.15, 0, y + 0.7, -0.09);
  return k.m;
}
/** จักรยาน (รูปทรงสำรอง): ล้อสองล้อ โครง แฮนด์ — หน้าหัน +z */
function bicycleParts(): Parts {
  const k = partKit();
  k.wheel(0.34, 0.05, 0, 0.55); k.wheel(0.34, 0.05, 0, -0.55); k.box("paint", 0.05, 0.05, 1.0, 0, 0.62, 0); k.box("paint", 0.05, 0.45, 0.05, 0, 0.35, -0.2); k.box("dark", 0.5, 0.04, 0.04, 0, 0.98, 0.5); k.box("dark", 0.16, 0.05, 0.24, 0, 0.92, -0.25);
  return k.m;
}
/** สีของพาหนะที่วิ่ง: สีตัวรถ · ชิ้นคนขี่ (เสื้อ กางเกง ผิว หมวก) · ชิ้นของรูปทรงสำรอง (hub/dark) · ที่เหลือตาม generalTone */
function travelTone(dark: boolean, paint: number, K: { glass: number; mark: number; cars: number[] }, people: CrowdColors, look: number) {
  const pick = (l: number[]) => l[look % l.length];
  return (key: string, color = DARK_PART) => key === "rider" ? pick(people.shirt) : key === "pants" ? pick(people.pants) : key === "skin" ? pick(people.skin) : key === "helmet" ? K.cars[(look + 3) % K.cars.length]
    : key === "hub" ? K.mark : key === "dark" ? DARK_PART : generalTone(key, color, paint, dark, K.glass);
}
type Host = { group: THREE.Group; live?: THREE.Object3D[] };
/**
 * พาหนะที่ขยับได้ทุกคันของกลุ่มเดียวกัน (host + วัสดุ) วาดด้วย BatchedMesh ก้อนเดียว — หนึ่งคำสั่งวาด (+ หนึ่งในรอบเงา) แทนคันละ 5–10 คำสั่ง
 * แต่ละคันยังเป็นรุ่นและสีของตัวเอง (รูปทรงแยกต่อชิ้นสีในก้อน สีต่อชิ้นผ่าน setColorAt) · ความจุโตเองเมื่อรถเปลี่ยนเป็นโมเดลจากไฟล์
 */
const fleets = new WeakMap<Host, Map<THREE.Material, Fleet>>();
class Fleet {
  readonly mesh: THREE.BatchedMesh;
  private verts = 0; private idx = 0; private inst = 0; private maxV = 60000; private maxI = 120000; private maxN = 96;
  constructor(host: Host, mat: THREE.Material) {
    this.mesh = new THREE.BatchedMesh(this.maxN, this.maxV, this.maxI, mat);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.mesh.userData.hide = "car"; // ตัดนอกกรอบกล้องทีละคันอยู่ในตัว (perObjectFrustumCulled)
    host.group.add(this.mesh); host.live?.push(this.mesh);
  }
  /** รูปทรงหนึ่งชิ้น → id ของชิ้นในก้อน (เก็บเฉพาะ position/normal + index ให้ทุกชิ้นมีชุด attribute เดียวกัน) */
  add(g: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4 | null): number {
    withIndex(g); for (const n of Object.keys(g.attributes)) if (n !== "position" && n !== "normal") g.deleteAttribute(n);
    const v = g.attributes.position.count, i = g.index!.count;
    if (this.verts + v > this.maxV || this.idx + i > this.maxI) { this.maxV = Math.max(this.maxV * 2, this.verts + v); this.maxI = Math.max(this.maxI * 2, this.idx + i); this.mesh.setGeometrySize(this.maxV, this.maxI); }
    if (this.inst + 1 > this.maxN) { this.maxN *= 2; this.mesh.setInstanceCount(this.maxN); }
    const gid = this.mesh.addGeometry(g); this.verts += v; this.idx += i; this.inst++; g.dispose();
    const id = this.mesh.addInstance(gid); this.mesh.setColorAt(id, color); if (m) this.mesh.setMatrixAt(id, m);
    return id;
  }
  remove(id: number) { const gid = this.mesh.getGeometryIdAt(id); this.mesh.deleteInstance(id); this.mesh.deleteGeometry(gid); this.inst--; }
}
/**
 * ไฟของพาหนะที่วิ่ง (ผู้ใช้สั่ง 2569-10-15): ไฟหน้า + ลำแสงบนถนน และไฟท้าย (กลางคืน) · ไฟเบรก (ชะลอหรือหยุด ทั้งกลางวันกลางคืน) · ไฟเลี้ยวกะพริบ (ก่อนเลี้ยวเข้า-ออกซอยและลานจอด)
 * ทุกคันของกลุ่มเดียวกัน (host) ใช้ InstancedMesh ร่วมกันชนิดละก้อน — 4 คำสั่งวาดต่อกลุ่ม · ช่องที่ไม่ใช้ = สเกล 0
 * พิกัดของรถ: หน้ารถ +z · ซ้ายของคนขับ +x (vehicleRig) · สีเกิน 1 = สว่างจัด (โหมด Ultra เรืองด้วย bloom · โหมดปกติตัดที่ 1)
 */
export interface LightSpec { len: number; /** ระยะไฟซ้าย-ขวาจากกลางรถ (0 = ดวงเดียว เช่น มอเตอร์ไซค์) */ x: number; head: number; tail: number }
export const LIGHTS: Record<string, LightSpec> = {
  car: { len: 4.6, x: 0.62, head: 0.68, tail: 0.85 }, pickup: { len: 5.3, x: 0.7, head: 0.85, tail: 0.95 }, van: { len: 4.74, x: 0.7, head: 0.8, tail: 1.0 },
  truck: { len: 5.6, x: 0.72, head: 0.85, tail: 0.95 }, moto: { len: 1.95, x: 0, head: 1.0, tail: 0.8 },
};
const KIT_N = 96;
/**
 * แสงเรืองนุ่ม (ผู้ใช้ขอ 2569-10-15 "แสงไฟรถต้องนุ่มไม่แข็ง"): ทรงกลมที่ความสว่างจางลงตามมุมจากสายตา — กลางดวงสว่าง ขอบค่อย ๆ หายไป ไม่มีขอบคม
 * บวกแสง ไม่เขียนความลึก · สีต่อดวงจาก instanceColor (ไม่มี = color) · ใช้กับไฟหน้า ไฟท้าย/ไฟเบรก ไฟเลี้ยว
 */
function glowMaterial(color: THREE.Color, power: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color }, uOpacity: { value: 1 }, uPow: { value: power } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vC;
      void main() {
        vec4 wp = instanceMatrix * vec4(position, 1.0); vec4 mv = modelViewMatrix * wp;
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity, uPow; varying vec3 vN; varying vec3 vV; varying vec3 vC;
      void main() { float k = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), uPow); gl_FragColor = vec4(uColor * vC * k * uOpacity, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
/** ลำแสงไฟหน้าบนถนน: แผ่นภาพที่วาดทีละจุด — กว้างขึ้นและจางลงตามระยะ ขอบซ้ายขวาไล่แบบ gaussian (ไม่มีเส้นขอบ) ปลายจางหาย */
function beamTexture() {
  const W = 64, H = 128, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d"); if (!g) return new THREE.CanvasTexture(cv);
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = 1 - y / (H - 1), w = 3 + v * 26, I = Math.pow(1 - v, 1.4) * Math.min(1, v * 9 + 0.25);
    for (let x = 0; x < W; x++) { const d = (x - (W - 1) / 2) / w, a = I * Math.exp(-d * d * 1.6), o = (y * W + x) * 4; img.data[o] = 255; img.data[o + 1] = 236; img.data[o + 2] = 200; img.data[o + 3] = Math.round(a * 255); }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
class LightKit {
  private head: THREE.InstancedMesh; private beam: THREE.InstancedMesh; private tail: THREE.InstancedMesh; private turn: THREE.InstancedMesh;
  private used = 0;
  private readonly m = new THREE.Matrix4(); private readonly o = new THREE.Matrix4(); private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0); private readonly c = new THREE.Color();
  constructor(part: EnvPart, private dark: boolean) {
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, base = 1) => {
      // ShaderMaterial ไม่มี opacity ในตัว — ฉากจางของด้วย opacity (setAlpha) จึงต่อเข้า uniform
      if ((mat as THREE.ShaderMaterial).isShaderMaterial) { const sm = mat as THREE.ShaderMaterial; Object.defineProperty(sm, "opacity", { get: () => sm.uniforms.uOpacity.value as number, set: (v: number) => { sm.uniforms.uOpacity.value = v; }, configurable: true }); }
      mat.userData.base = base; part.mats.push(mat as Mat);
      const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false; im.userData.hide = "car"; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < n; i++) im.setMatrixAt(i, this.zero);
      part.group.add(im); (part.live ??= []).push(im); return im;
    };
    // ไฟหน้า: เลนส์สว่าง · ลำแสง: แผ่นไล่สีบนถนนหน้ารถ (บวกแสง) · ไฟท้าย/ไฟเบรก: แดง (สีต่อดวงผ่าน setColorAt) · ไฟเลี้ยว: ส้ม
    this.head = mk(new THREE.SphereGeometry(0.2, 14, 10), glowMaterial(new THREE.Color(1.9, 1.8, 1.5), 3), KIT_N * 2);
    const tex = beamTexture();
    // แผ่นยาวตามแกน z: ปลายแคบ (v = 0 ของภาพอยู่ล่าง) ติดหน้ารถ
    this.beam = mk(new THREE.PlaneGeometry(3.4, 7.5).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff0d0 }), KIT_N, 0.42);
    this.tail = mk(new THREE.SphereGeometry(0.16, 12, 8).scale(1.5, 0.8, 0.6), glowMaterial(new THREE.Color(1, 1, 1), 2.4), KIT_N * 2);
    this.turn = mk(new THREE.SphereGeometry(0.13, 12, 8), glowMaterial(new THREE.Color(2.4, 1.15, 0.15), 2.4), KIT_N * 4);
    for (let i = 0; i < KIT_N * 2; i++) this.tail.setColorAt(i, this.c.set(0x000000));
  }
  slot(): number | null { return this.used < KIT_N ? this.used++ : null; }
  /** วางไฟของคันที่ s ตามเมทริกซ์ของรถ (null = ไม่อยู่ในฉาก) · brake = ไฟเบรก · turn: 1 ซ้าย -1 ขวา 0 ไม่เลี้ยว */
  set(s: number, car: THREE.Matrix4 | null, L: LightSpec, brake: boolean, turn: number) {
    const { m, o, zero } = this, f = L.len / 2, xs = L.x ? [L.x, -L.x] : [0];
    const at = (x: number, y: number, z: number) => m.multiplyMatrices(car!, o.makeTranslation(x, y, z));
    const night = this.dark, blink = turn !== 0 && Math.floor(performance.now() / 380) % 2 === 0;
    for (let k = 0; k < 2; k++) {
      const x = xs[k], on = !!car && x !== undefined;
      this.head.setMatrixAt(s * 2 + k, on && night ? at(x * 0.95, L.head, f - 0.12) : zero);
      // ไฟท้าย: กลางคืนแดงหรี่ · เบรกแดงจัด (กลางวันเห็นเฉพาะตอนเบรก)
      const lit = on && (night || brake);
      this.tail.setMatrixAt(s * 2 + k, lit ? at(x, L.tail, -f + 0.03) : zero);
      if (lit) this.tail.setColorAt(s * 2 + k, brake ? this.c.setRGB(2.8, 0.18, 0.12) : this.c.setRGB(0.75, 0.06, 0.05));
    }
    this.beam.setMatrixAt(s, car && night ? at(0, 0.04, f + 3.7) : zero);
    // ไฟเลี้ยว: มุมหน้าและมุมหลังฝั่งที่จะเลี้ยว (มอเตอร์ไซค์ห่างจากกลางคัน 0.32)
    const tx = (L.x || 0.32) + 0.06;
    for (let k = 0; k < 4; k++) {
      const side = k < 2 ? 1 : -1, front = k % 2 === 0;
      this.turn.setMatrixAt(s * 4 + k, car && blink && side === turn ? at(side * tx, front ? L.head : L.tail, front ? f - 0.08 : -f + 0.08) : zero);
    }
    this.head.instanceMatrix.needsUpdate = this.beam.instanceMatrix.needsUpdate = this.tail.instanceMatrix.needsUpdate = this.turn.instanceMatrix.needsUpdate = true;
    if (this.tail.instanceColor) this.tail.instanceColor.needsUpdate = true;
  }
}
const kits = new WeakMap<THREE.Group, LightKit>();
/** สร้างชุดไฟของกลุ่มนี้ (เรียกก่อน vehicleRig ที่ส่ง light) */
function lightKit(part: EnvPart, dark: boolean) { let k = kits.get(part.group); if (!k) kits.set(part.group, (k = new LightKit(part, dark))); return k; }
/** ทิศเลี้ยวจากมุมหันตอนนี้กับมุมหันข้างหน้า (เรเดียน · atan2(dx, dz)) — 1 ซ้าย -1 ขวา 0 ตรงไป */
export function turnSign(yawNow: number, yawAhead: number): number {
  let d = yawAhead - yawNow; d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) < 0.35 ? 0 : d > 0 ? 1 : -1;
}
const yawOfM = (m: THREE.Matrix4) => Math.atan2(m.elements[8], m.elements[10]);
/**
 * พาหนะที่ขยับได้หนึ่งคัน (ชิ้นละสีอยู่ใน Fleet ร่วมของ host) — ใช้โมเดล .glb เมื่อโหลดเสร็จ ก่อนหน้านั้นใช้รูปทรงสำรอง
 * poll() สลับเป็นโมเดลเองเมื่อพร้อม · set(m) วางตำแหน่ง (เมทริกซ์สเกล 0 = ไม่อยู่ในฉาก → ซ่อนชิ้น ไม่ส่งให้การ์ดจอ) · โมเดลหันหน้า +x (ธรรมเนียมของของวาง) จึงหมุนให้หัน +z แบบรถวิ่ง · extra = ชิ้นเพิ่ม (คนขี่) ในกรอบเดียวกัน
 */
/**
 * รถใกล้กล้องเป็นแบบคมชัด (โหมด Ultra — ผู้ใช้สั่ง 2569-10-15): ทุก vehicleRig ที่มีไฟล์คมชัดลงทะเบียนที่นี่
 * ฉากเรียก tickVehicleLod ทุกเฟรม — เลือกได้ไม่เกิน LOD_MAX คันที่ใกล้กล้องที่สุดในรัศมี LOD_R (คันละ 1–4 แสนสามเหลี่ยม เปิดหมดลานจอดเครื่องไม่ไหว)
 * ระดับ (2569-10-16): ใกล้กว่า LOD_NEAR = แบบเต็ม (2) · ไกลกว่านั้น = แบบระยะกลางลดสามเหลี่ยม (1 — campus-models buildMid) · ยังไม่มีแบบกลาง = แบบเต็ม
 * rig ของฉากที่ถูกทิ้ง (host หลุดจากฉาก) ลบออกเองตอนเดินรายการ
 */
type LodRig = { at(): THREE.Matrix4 | null; canHQ: boolean; host: Host; setHQ(level: 0 | 1 | 2): void };
const lodRigs = new Set<LodRig>(), lodGone = new Map<LodRig, number>();
const LOD_MAX = 6, LOD_R = 40, LOD_NEAR = 12;
export function tickVehicleLod(on: boolean, cam: THREE.Vector3) {
  const near: [LodRig, number][] = [];
  for (const r of lodRigs) {
    // ไม่อยู่ในฉาก: ฉากใหม่ที่ยังไม่ถูกเพิ่มเข้าฉากก็หลุดชั่วคราวได้ — ลบออกเมื่อหลุดต่อเนื่องเกิน 120 ครั้ง (ฉากเก่าที่ถูกทิ้ง)
    let o: THREE.Object3D = r.host.group; while (o.parent) o = o.parent;
    if (!(o as THREE.Scene).isScene) { r.setHQ(0); const n = (lodGone.get(r) ?? 0) + 1; if (n > 120) { lodRigs.delete(r); lodGone.delete(r); } else lodGone.set(r, n); continue; }
    lodGone.delete(r);
    const m = on && r.canHQ ? r.at() : null;
    const d = m ? Math.hypot(m.elements[12] - cam.x, m.elements[13] - cam.y, m.elements[14] - cam.z) : Infinity;
    if (d <= LOD_R) near.push([r, d]); else r.setHQ(0);
  }
  near.sort((a, b) => a[1] - b[1]);
  near.forEach(([r, d], i) => r.setHQ(i >= LOD_MAX ? 0 : d <= LOD_NEAR ? 2 : 1));
}
export function vehicleRig(host: Host, mat: THREE.Material, key: string | null, fit: { len: number; wid?: number }, fallback: () => Parts, tone: (key: string, fileColor?: number) => number, extra?: () => Parts, light?: LightSpec) {
  let byMat = fleets.get(host); if (!byMat) fleets.set(host, (byMat = new Map()));
  let fleet = byMat.get(mat); if (!fleet) byMat.set(mat, (fleet = new Fleet(host, mat)));
  const F = fleet, col = new THREE.Color(), last = new THREE.Matrix4(); let ids: number[] = [], model = false, placed = false, shown = true;
  // แบบคมชัด (โหมด Ultra รถใกล้กล้อง — tickVehicleLod เลือก): วัตถุแยกตามเมทริกซ์เดียวกับใน Fleet (หลังเอียงตามโค้ง) · เปิดอยู่ = ซ่อนชิ้นใน Fleet
  // hqObjs[1] = แบบระยะกลาง · hqObjs[2] = แบบเต็ม (สร้างเมื่อใช้ครั้งแรก) · hq = ระดับที่แสดงอยู่ (0 = ชิ้นใน Fleet)
  const hqObjs: (THREE.Object3D | null)[] = [null, null, null]; let hq: 0 | 1 | 2 = 0;
  const vis = (on: boolean) => { for (const id of ids) F.mesh.setVisibleAt(id, on); };
  // ไฟ (light): ช่องในชุดไฟของกลุ่ม · เบรก = ความเร็วตอนนี้ต่ำกว่าความเร็วเฉลี่ยช่วงก่อนชัดเจน หรือแทบหยุด (คิดจากระยะที่ขยับต่อเวลา)
  const kit = light ? kits.get(host.group) : undefined, ls = kit?.slot() ?? null;
  let lx = NaN, lz = NaN, lt = 0, spd = 0, spdSlow = 0;
  // ตัวรถเอียงออกนอกโค้ง (รถยนต์/กระบะ/รถตู้ ยาว ≥ 3 ม. — มอเตอร์ไซค์และจักรยานไม่เอียง เพราะคนขี่เป็นชุดแยกที่ต้องเอียงพร้อมกัน)
  // มุมเอียง ∝ ความเร็ว × อัตราเลี้ยว (แรงเหวี่ยง) เพดาน 2.6° · ค่อย ๆ ขึ้นค่อย ๆ ลง (เข้าหาเป้าราว 0.3 วิ) — ใช้ทั้งสองโหมด (การเคลื่อนไหว ไม่ใช่เอฟเฟกต์ภาพ)
  const rolls = fit.len >= 3, rollM = new THREE.Matrix4(), rolled = new THREE.Matrix4();
  let ry = NaN, rx = 0, rz = 0, rt = 0, roll = 0;
  const build = () => {
    const parts = new Map<string, { list: THREE.BufferGeometry[]; color?: number }>(), add = (k: string, g: THREE.BufferGeometry, color?: number) => { const e = parts.get(k); const ng = withIndex(g); if (e) e.list.push(ng); else parts.set(k, { list: [ng], color }); };
    const m = key ? campusModel(key, fit) : null;
    if (m) for (const p of m) add(p.mat, p.geo.rotateY(-Math.PI / 2), p.color); else for (const [k, l] of fallback()) for (const g of l) add(k, g);
    if (extra) for (const [k, l] of extra()) for (const g of l) add(k, g);
    for (const id of ids) F.remove(id);
    ids = [...parts].map(([k, { list, color }]) => { const g = list.length > 1 ? mergeGeometries(list) : list[0]; if (list.length > 1) list.forEach((x) => x.dispose()); return F.add(g, col.setHex(tone(k, color)), placed ? last : null); });
    if (!shown || hq) vis(false);
    model = !!m;
  };
  build();
  const rig = {
    /** ตำแหน่งปัจจุบัน (null = ยังไม่วาง/ซ่อนอยู่) — tickVehicleLod ใช้เลือกคันใกล้กล้อง */
    at: () => (placed && shown ? last : null),
    canHQ: !!key && hasVehicleHQ(key), host,
    /** สลับแบบคมชัด — ไฟล์ยังไม่โหลด = คงแบบเดิม */
    setHQ(want: 0 | 1 | 2) {
      const make = (k: 1 | 2) => {
        if (hqObjs[k] || !key) return hqObjs[k];
        const o = vehicleHQ(key, fit.len, tone("paint"), k === 1);
        if (o) { o.userData.hide = F.mesh.userData.hide; o.visible = false; host.group.add(o); hqObjs[k] = o; }
        return o;
      };
      let lv = want;
      if (lv === 1 && !make(1)) lv = 2;   // ยังไม่มีแบบกลาง → แบบเต็ม
      if (lv === 2 && !make(2)) return;   // ไฟล์คมชัดยังไม่โหลด = คงแบบเดิม
      if (lv === hq) return;
      hq = lv;
      for (const k of [1, 2] as const) { const o = hqObjs[k]; if (!o) continue; o.visible = k === lv && shown; if (k === lv) { o.matrix.copy(last); o.matrixWorldNeedsUpdate = true; } }
      vis(shown && !lv);
    },
  };
  lodRigs.add(rig);
  return {
    poll() { if (!model && key && campusModelsReady()) build(); },
    /** turn = ทิศไฟเลี้ยว (turnSign) — ผู้เรียกที่รู้เส้นทางข้างหน้าเป็นคนบอก · parked = จอดดับเครื่อง (ไม่มีไฟ) */
    set(m: THREE.Matrix4, turn = 0, parked = false) {
      const e = m.elements, on = e[0] !== 0 || e[1] !== 0 || e[2] !== 0;
      if (rolls) {
        const now = performance.now() / 1000, dt = now - rt, yaw = Math.atan2(e[8], e[10]);
        // จอด/ซ่อน = ตั้งตรงทันที · ช่วงเฟรมแปลก (แท็บกลับมาจากเบื้องหลัง วาร์ปกลับต้นเส้นทาง) = คงมุมเดิม
        if (!on || parked) roll = 0;
        else if (Number.isFinite(ry) && dt > 0 && dt < 0.5) {
          let dy = yaw - ry; if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
          const v = Math.min(20, Math.hypot(e[12] - rx, e[14] - rz) / dt), want = THREE.MathUtils.clamp((dy / dt) * v * 0.015, -0.045, 0.045);
          roll += (want - roll) * Math.min(1, dt * 3.3);
        }
        ry = yaw; rx = e[12]; rz = e[14]; rt = now;
        // หน้ารถ +z · ซ้าย +x: เลี้ยวซ้าย (อัตราเลี้ยวบวก) → ตัวรถเอียงขวา = หมุนรอบแกน z ทางบวก
        if (on && Math.abs(roll) > 1e-4) m = rolled.multiplyMatrices(m, rollM.makeRotationZ(roll));
      }
      last.copy(m); placed = true;
      if (on !== shown) { shown = on; vis(on && !hq); const o = hqObjs[hq]; if (o) o.visible = on; }
      if (on) { if (!hq) for (const id of ids) F.mesh.setMatrixAt(id, m); else { const o = hqObjs[hq]; if (o) { o.matrix.copy(m); o.matrixWorldNeedsUpdate = true; } } }
      if (kit && ls !== null && light) {
        if (!on || parked) { lx = NaN; kit.set(ls, null, light, false, 0); return; }
        const now = performance.now() / 1000, x = e[12], z = e[14];
        if (Number.isFinite(lx) && now > lt) { const v = Math.min(20, Math.hypot(x - lx, z - lz) / (now - lt)); spd += (v - spd) * Math.min(1, (now - lt) * 6); spdSlow += (spd - spdSlow) * Math.min(1, (now - lt) * 1.2); }
        else spd = spdSlow = 6;
        lx = x; lz = z; lt = now;
        kit.set(ls, m, light, spd < 0.4 || spd < spdSlow * 0.72, turn);
      }
    },
  };
}
export function buildCampusEnv(dark: boolean, people: CrowdColors, still: boolean): EnvPart {
  const K = colors(dark), part: EnvPart = { group: new THREE.Group(), mats: [] }, b = batch();
  // ถนน: ซอยคุ้มเกล้าเจริญสุข 2 (ตะวันออกของ 115) · ซอยรังสิต-นครนายก 40 (ตะวันตก) · ทางเชื่อมด้านใต้ของ 115
  b.box(5.5, 0.05, ROAD_LEN, 24, -0.3, ROAD_MID, K.road, 0, true); b.box(7.5, 0.05, ROAD_LEN, SOI40, -0.3, ROAD_MID, K.road, 0, true); b.box(24 - SOI40, 0.05, 4.5, (24 + SOI40) / 2, -0.3, 14.6, K.road, 0, true);
  for (let z = ROAD_Z0 + 4; z < ROAD_Z0 + ROAD_LEN; z += 6) { b.box(0.16, 0.012, 2.4, 24, -0.245, z, K.mark, 0, true); b.box(0.16, 0.012, 2.4, SOI40, -0.245, z, K.mark, 0, true); }
  // ขอบทางและเส้นขอบถนน · ทางม้าลายที่ปากทางเชื่อมและหน้า 111 · ฝาท่อ · รอยปะผิวถนน
  for (const [cx, w] of [[24, 5.5], [SOI40, 7.5]] as const) for (const sgn of [-1, 1]) { b.box(0.45, 0.14, ROAD_LEN, cx + sgn * (w / 2 + 0.22), -0.3, ROAD_MID, K.walk, 0, true); b.box(0.1, 0.012, ROAD_LEN, cx + sgn * (w / 2 - 0.25), -0.245, ROAD_MID, K.mark, 0, true); }
  for (const sgn of [-1, 1]) b.box(24 - SOI40 - 6, 0.14, 0.45, (24 + SOI40) / 2, -0.3, 14.6 + sgn * 2.47, K.walk, 0, true);
  // ถนนรังสิต-นครนายก 44 (สองเลน เส้นกลางเหลือง) + ทางเท้าฝั่งใต้ + คลองรังสิตฝั่งเหนือ (ตลิ่งหญ้า) — ปากซอยทั้งสองต่อเข้าถนนนี้
  b.box(240, 0.05, 9, 0, -0.3, ROAD44_Z, K.road, 0, true); b.box(240, 0.012, 0.18, 0, -0.245, ROAD44_Z, 0xe2b93b, 0, true);
  for (const sgn of [-1, 1]) b.box(240, 0.012, 0.12, 0, -0.245, ROAD44_Z + sgn * 4.1, K.mark, 0, true);
  b.box(240, 0.14, 1.6, 0, -0.3, ROAD44_Z + 5.3, K.walk, 0, true); b.box(240, 0.06, 6, 0, -0.32, ROAD44_Z - 7.5, K.grass, 0, true);
  b.box(240, 0.02, 22, 0, -0.31, ROAD44_Z - 21.5, dark ? 0x10242a : 0x4a7f86, 0, true); for (const dz of [-10.2, -32.8]) b.box(240, 0.25, 1.6, 0, -0.31, ROAD44_Z + dz, K.hedge, 0, true);
  for (let i = 0; i < 6; i++) { b.box(0.45, 0.012, 3, 21.7 + i * 0.9, -0.243, 9.5 - 0.0, K.mark, 0, true); b.box(0.45, 0.012, 3, 21.7 + i * 0.9, -0.243, -8.5, K.mark, 0, true); }
  for (const [x, z] of [[24.4, -30], [23.3, 30], [SOI40 + 0.3, 20], [SOI40 - 0.5, -25], [-5, 14.9]] as const) b.cyl(0.42, 0.012, x, -0.25, z, K.pole);
  for (const [x, z, w, d] of [[24.9, 44, 1.6, 3.4], [23.1, -48, 1.4, 2.6], [SOI40 + 0.5, 58, 1.8, 3], [-14, 15.3, 3.2, 1.2]] as const) b.box(w, 0.006, d, x, -0.249, z, K.patch, 0, true);
  // ลานจอดใหญ่ทางใต้ (21.5 × 60 ม.) พร้อมป้อมยามและไม้กั้น เป็นของวางรอบแคมปัสแล้ว (migration 20261013170000) — ผู้ใช้ขยับ ปรับขนาด หรือลบเองได้
  // บ้านข้างเคียง: หมู่บ้านฝั่งตะวันตกของซอย 40 (หลังคาเทา) และฝั่งตะวันออก (หลังคาแดง/เทา)
  // บ้านข้างเคียง: สีผนังสลับกัน หน้าต่างสองชั้นรอบบ้าน ประตูหน้าบ้าน (ด้านใต้) · กลางคืนหน้าต่างบางบานสว่าง (litGeo → mesh เรืองแสงท้ายฟังก์ชัน)
  const WALLS = HOUSE_WALLS[dark ? 1 : 0], litGeo: THREE.BufferGeometry[] = []; let hn = 0;
  const house = (x: number, z: number, roof: number, w = 9, d = 9) => {
    const i = hn++; b.layer("house"); b.box(w, 5.2, d, x, -0.25, z, WALLS[(i * 7 + 3) % WALLS.length]); b.hip(w + 1.4, 2.6, d + 1.4, x, 4.95, z, roof); b.box(w + 0.1, 0.12, d + 0.1, x, 2.3, z, K.walk);
    let k = 0;
    const pane = (px: number, py: number, pz: number, alongX: boolean, pw: number) => {
      const lit = dark && (i * 5 + k++ * 3) % 4 === 0, gw = alongX ? pw : 0.07, gd = alongX ? 0.07 : pw;
      if (lit) litGeo.push(new THREE.BoxGeometry(gw, 1.2, gd).translate(px, py + 0.6, pz)); else b.box(gw, 1.2, gd, px, py, pz, K.glass);
      b.box(alongX ? pw + 0.16 : 0.05, 0.08, alongX ? 0.05 : pw + 0.16, px, py - 0.08, pz, K.white);
    };
    for (const y of [0.75, 3.15]) for (const sg of [-1, 1]) {
      for (const dx of [-w * 0.27, w * 0.27]) { if (y < 1 && sg > 0 && dx < 0) continue; pane(x + dx, y, z + sg * (d / 2 + 0.03), true, w * 0.2); }
      pane(x + sg * (w / 2 + 0.03), y, z, false, d * 0.24);
    }
    b.box(1.1, 2.1, 0.08, x - w * 0.27, -0.25, z + d / 2 + 0.04, K.wood); b.box(1.9, 0.1, 1.0, x - w * 0.27, 2.0, z + d / 2 + 0.5, roof);
    b.layer(null);
  };
  for (let i = 0; i < 21; i++) for (const x of [-35, -47.5, -60, -72.5]) house(x, -140 + i * 13.2, K.roofGrey, 9.5, 9);
  // ฝั่งตะวันออก: อาคารใหญ่ผนังเหลืองหลังคากระเบื้องน้ำตาล หลังกำแพงของลานกรวด (รูปถ่ายจากผู้ใช้ 2569-10-13) ติดกับ 111 ทางตะวันออกเฉียงเหนือ · บ้านเรียงแถวถัดลงมาทางใต้ และหมู่บ้านด้านเหนือของลานจอด
  { const yellow = dark ? 0x6f6642 : 0xead58c, brown = dark ? 0x3d2c24 : 0x6b4a3a; b.box(30, 7, 22, 67, -0.25, -66, yellow); b.hip(32, 3.4, 24, 67, 6.75, -66, brown); b.box(18, 7, 30, 61, -0.25, -40, yellow); b.hip(20, 3.2, 32, 61, 6.75, -40, brown); }
  for (let i = 0; i < 9; i++) for (const x of [56, 68.5, 81]) house(x, -11 + i * 15.5, (i + (x > 60 ? 1 : 0)) % 3 ? K.roofGrey : K.roofRed, 9.5, 10.5);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) house(32 + i * 11.5, -100 - r * 16, (i + r) % 4 ? K.roofGrey : K.roofRed, 9, 10);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) house(-12.5 + i * 11.5, -100 - r * 16, K.roofGrey, 9, 10);
  // ด้านใต้: บ้านสองฝั่งซอยถัดจากลานจอดและอาคาร 123
  for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) house(-12.5 + i * 11.5, 78 + r * 15, (i + r) % 3 ? K.roofGrey : K.roofRed, 9, 10);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 2; i++) house(33 + i * 11.5, 88 + r * 15, K.roofGrey, 9, 10);
  // รั้วและแนวไม้พุ่ม: 115 (รั้วโปร่ง + ไม้พุ่มริมถนน) · 111 (แนวไม้พุ่มหน้าอาคาร)
  // มุมตะวันออกเฉียงใต้ของ 115 เว้นไว้เป็นทางเข้าออก (เส้นทางเดินของคนผ่านตรงนี้)
  // รั้วรอบอาคาร 115 ไม่ได้วาดในสภาพแวดล้อมแล้ว — เป็นของวางรอบแคมปัสชนิด fence (ใส่ให้ด้วย migration 20261013090000) ผู้ใช้ลบหรือขยับเองได้จากหน้าเว็บ (ผู้ใช้สั่ง 2569-10-13)

  // ลานหน้าตึก (รถเข้ามาจอดและลงของได้): พื้นคอนกรีตพิมพ์ลายสีอิฐจากตัวตึกถึงขอบซอย · ศาลพระที่มุมใต้ริมรั้ว มีทางเดินข้างศาลไปประตูข้างตึก · สวนน้ำพุในกระบะสีเข้มหน้าโถง · ทางลาดรถเข็นด้านเหนือใต้เฉลียง
  // ลานหน้าตึก ทางเดินรอบ 115 ศาลพระ สวนน้ำพุ ทางลาด มอเตอร์ไซค์ แนวพุ่มไม้หน้า 111 หม้อแปลง ต้นไม้ เสาไฟฟ้า ป้ายโรงพยาบาล และสนามหญ้า เป็นของวางรอบแคมปัสแล้ว (migration 20261014110000 — ผู้ใช้สั่ง 2569-10-13: ของที่สร้างให้ต้องลบ ขยับ แก้เองได้)
  // ทางเข้าลานจอด: ป้อมยาม ไม้กั้น · รถพยาบาลจอดหน้าอาคาร 111 · หม้อแปลงบนเสาคู่หน้า 111 (เห็นใน Street View)
  // รถพยาบาลเป็นของวางรอบแคมปัสชนิด ambulance แล้ว (ผู้ใช้สั่ง 2569-10-13: เอาออกจากใต้หลังคาคลุมลาน ไปจอดลานกรวดข้างส่วนต่อเติม)
  b.build(part);
  if (litGeo.length) { const glow = new THREE.MeshBasicMaterial({ color: 0xf6d58a }); glow.userData.base = 1; part.mats.push(glow as Mat); const lit = new THREE.Mesh(mergeGeometries(litGeo), glow); lit.userData.hide = "house"; part.group.add(lit); litGeo.forEach((g) => g.dispose()); }
  if (still) return part;

  // รถ มอเตอร์ไซค์ จักรยาน: พาหนะละชุด InstancedMesh (vehicleRig) ย้ายตำแหน่งทุกเฟรม · คนเดินระหว่างตึก: buildCrowd
  const liveMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); liveMat.userData.base = 1; part.mats.push(liveMat as Mat);
  const specs: PersonSpec[] = WALKERS.map((w) => {
    const path = w.back ? [...w.route].reverse() : w.route, ys = w.ys && (w.back ? [...w.ys].reverse() : w.ys), len = [0];
    for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    return { path, len, seat: path[0], seatYaw: 0, sit: w.sit, stay: w.stay, ph: w.ph, look: w.look, ys, hideSeated: true, hideAway: !(w.route === ROUTE_115_LOT && !w.back) };
  });
  // คนยืนคุยกัน: ต่อท้ายคนเดิน (ดัชนีเกิน WALKERS.length) — reroute หลบของให้เหมือนคนเดินทั่วไป
  for (const c of CHATS) for (let k = 0; k < c.n; k++) {
    const path: Pt[] = [c.door, chatSpot(c, k)];
    specs.push({ path, len: [0, Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1])], seat: path[0], seatYaw: 0, sit: c.sit, stay: c.stay, ph: c.ph, look: c.look + k * 7, hideSeated: true, hideAway: false, faceAt: c.at });
  }
  const crowd = buildCrowd(specs, liveMat, people, WALKER_SCALE), mtx = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const bases = specs.map((sp) => sp.path);
  part.reroute = (props) => {
    const boxes = walkObstacles(props), toCar = lotWalkEnd(props);
    specs.forEach((sp, i) => {
      if (sp.ys) return;
      // คนเดินไปลานจอดใหญ่: ไปขึ้นรถคันที่จอดอยู่ (ซ่อนเมื่อถึงประตูรถ) — ไม่ไปยืนกลางทางวิ่งของลาน
      let base = bases[i];
      if (WALKERS[i]?.route === ROUTE_115_LOT) { const fwd = [...ROUTE_115_LOT.slice(0, LOT_CURB_IDX + 1), ...toCar]; base = WALKERS[i].back ? fwd.reverse() : fwd; sp.hideAway = sp.hideAway || !WALKERS[i].back; }
      const p = rerouteAvoiding(base, boxes, BANDS), len = [0]; for (let k = 1; k < p.length; k++) len.push(len[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])); sp.path = p; sp.len = len;
    });
  };
  part.live = [...crowd.meshes]; part.group.add(...part.live);
  const host = { group: part.group, live: part.live };
  lightKit(part, dark);
  const fallbackOf = (kind: (typeof TRAFFIC)[number]["kind"]): (() => Parts) => kind === "moto" ? () => { const m = bikeParts(); m.delete("rider"); m.delete("skin"); return m; } : kind === "bicycle" ? bicycleParts : VEHICLE[kind];
  const rigs = TRAFFIC.map((t, i) => vehicleRig(host, liveMat, t.model, { len: t.len }, fallbackOf(t.kind), travelTone(dark, K.cars[t.color % K.cars.length], K, people, i), t.kind === "moto" || t.kind === "bicycle" ? () => riderParts(t.kind === "moto") : undefined, t.kind === "bicycle" ? undefined : { ...LIGHTS[t.kind], len: t.len }));
  // มอเตอร์ไซค์ส่งเอกสาร (PCX + คนขี่) และกระบะตู้ทึบของบริษัท
  const courier = vehicleRig(host, liveMat, "moto-pcx", { len: 1.95 }, () => { const m = bikeParts(); m.delete("rider"); m.delete("skin"); return m; }, travelTone(dark, K.roofRed, K, people, 7), () => riderParts(true), LIGHTS.moto);
  const truck = vehicleRig(host, liveMat, "xenon", { len: 5.6, wid: 2.03 }, xenonParts, (k) => companyTone("xenon", k, dark, K.glass, K.mark), undefined, LIGHTS.truck);
  /** ไฟเลี้ยวของคันที่วิ่งตามเส้นทาง: เทียบมุมหันตอนนี้กับอีก 2.5 วินาทีข้างหน้า (pose คืนเมทริกซ์ตัวเดียวกันทุกครั้ง — อ่านมุมก่อนเรียกซ้ำ) */
  const turnOf = (pose: (t: number) => THREE.Matrix4, t: number) => { const a = pose(t), on = a.elements[0] !== 0 || a.elements[2] !== 0; if (!on) return 0; const y0 = yawOfM(a), b = pose(t + 2.5); return b.elements[0] !== 0 || b.elements[2] !== 0 ? turnSign(y0, yawOfM(b)) : 0; };
  const truckPose = legRunner(TRUCK_LEGS, TRUCK_SPEED, TRUCK_GAP, mtx, zero), courierPose = legRunner(COURIER_LEGS, COURIER_SPEED, COURIER_GAP, mtx, zero);
  /** วิ่งผ่านซอยตามรอบ: นอกช่วงที่อยู่บนถนนไม่วาด */
  const through = (t: (typeof TRAFFIC)[number], ts: number) => {
    // รอบในตารางตั้งไว้ตอนซอยยาว 145 หน่วย — ซอยยาวขึ้นเท่าตัว รอบจึงคูณสอง (ไม่งั้นรถวนกลับมาโผล่กลางซอย)
    const d = ((((ts + t.ph) % (t.period * 2)) + t.period * 2) % (t.period * 2)) * t.speed;
    return d < ROAD_LEN ? mtx.makeRotationY(t.dir > 0 ? 0 : Math.PI).setPosition(t.x, -0.25, t.dir > 0 ? ROAD_Z0 + d : ROAD_Z0 + ROAD_LEN - d) : zero;
  };
  /**
   * นาฬิกาของรถแต่ละคัน: ตำแหน่งยังคิดจากเวลาเหมือนเดิม แต่หักเวลาที่ต้องชะลอหรือหยุด (hold) — campus-traffic.pure.ts ตัดสินว่าเฟรมนี้เดินได้กี่ส่วน
   * f = ตัวคูณความเร็วของเฟรมก่อน (คนดูว่ารถคันนี้จอดให้แล้วหรือยัง)
   */
  const tHold = new Float64Array(TRAFFIC.length), tF = new Float64Array(TRAFFIC.length).fill(1), lead = { truck: 0, truckF: 1, courier: 0, courierF: 1 };
  part.update = (ts, dt) => {
    const g = part.group.position, walkers = campusWalkers(g), mine: Vehicle[] = [], apply: ((f: number) => void)[] = [];
    TRAFFIC.forEach((c, i) => {
      rigs[i].poll(); const m = through(c, ts - tHold[i]); rigs[i].set(m);
      const v = vehicleAt(i, m, HALF[c.kind], c.len, c.speed, tF[i]); if (v) { mine.push(v); apply.push((f) => { tF[i] = f; tHold[i] += dt * (1 - f); }); }
    });
    truck.poll(); { const t = ts - lead.truck, tn = turnOf(truckPose, t), m = truckPose(t); truck.set(m, tn); const v = vehicleAt(100, m, 1.02, 5.6, TRUCK_SPEED, lead.truckF); if (v) { v.probe = probeOf(truckPose, t, v.x, v.z); mine.push(v); apply.push((f) => { lead.truckF = f; lead.truck += dt * (1 - f); }); } }
    courier.poll(); { const t = ts + 40 - lead.courier, tn = turnOf(courierPose, t), m = courierPose(t); courier.set(m, tn); const v = vehicleAt(101, m, 0.4, 1.95, COURIER_SPEED, lead.courierF); if (v) { v.probe = probeOf(courierPose, t, v.x, v.z); mine.push(v); apply.push((f) => { lead.courierF = f; lead.courier += dt * (1 - f); }); } }
    const all = [...mine, ...trafficBoard.lots], f = speedFactors(all, walkers, crossings());
    apply.forEach((fn, k) => fn(f[k]));
    trafficBoard.env = mine.map((v, k) => ({ ...v, f: f[k] }));
    crowd.update(ts, dt, false);
    crowdWaits(crowd, specs.length, all, dt);
    walkerSensor.n = specs.length; for (let i = 0; i < specs.length; i++) { walkerSensor.x[i] = crowd.pos[i * 2] + g.x; walkerSensor.z[i] = crowd.pos[i * 2 + 1] + g.z; walkerSensor.y[i] = crowd.alt[i] + g.y; walkerSensor.shown[i] = crowd.shown[i] === 1; walkerSensor.hx[i] = crowd.head[i * 2]; walkerSensor.hz[i] = crowd.head[i * 2 + 1]; }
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
/** ตัวอักษรบนพื้นโปร่ง (ป้ายชื่ออาคารและเลขอาคาร) — lines = [ข้อความ, สี, ขนาดตัวอักษรเป็น px บนภาพกว้าง 1024] · aspect = กว้าง ÷ สูงของแผ่นจริง */
const textTex = (lines: (readonly [string, string, number])[], aspect: number, align: CanvasTextAlign) => {
  const W = 1024, Hh = Math.max(48, Math.round(W / aspect));
  return canvasTexture(W, Hh, (c) => {
    c.clearRect(0, 0, W, Hh); c.textBaseline = "middle"; c.textAlign = align;
    const font = (px: number) => `700 ${px}px "Noto Sans Thai", "Geist", system-ui, sans-serif`;
    // ย่อทั้งชุดให้พอดีแผ่น (ทั้งความสูงรวมและบรรทัดที่กว้างที่สุด) ตัวอักษรจึงไม่ถูกตัดขอบ
    const k = Math.min(1, (Hh * 0.78) / lines.reduce((s, l) => s + l[2] * 1.25, 0), ...lines.map((l) => { c.font = font(l[2]); return (W * 0.96) / c.measureText(l[0]).width; }));
    let y = (Hh - lines.reduce((s, l) => s + l[2] * k * 1.25, 0)) / 2;
    for (const [text, color, raw] of lines) { const px = raw * k; c.font = font(px); c.fillStyle = color; c.fillText(text, align === "right" ? W - 8 : align === "left" ? 8 : W / 2, y + px * 0.62); y += px * 1.25; }
  });
};
/** ผนังอิฐโชว์แนวของอาคาร 111 กับป้ายลายก้นหอยสีทอง */
/** ป้ายชื่อโรงพยาบาล */
const signTex = () => canvasTexture(1024, 256, (c) => {
  c.fillStyle = "#0f6f5c"; c.fillRect(0, 0, 1024, 256); c.fillStyle = "#f1e3c2"; c.fillRect(0, 236, 1024, 20);
  c.beginPath(); c.moveTo(70, 190); c.bezierCurveTo(74, 110, 130, 60, 200, 50); c.bezierCurveTo(186, 120, 150, 176, 70, 190); c.fill();
  c.textBaseline = "middle"; c.fillStyle = "#ffffff"; c.font = '600 76px "Geist", "Noto Sans Thai", system-ui, sans-serif'; c.fillText("SEMed Living Care", 240, 92);
  c.fillStyle = "#f1e3c2"; c.font = '500 50px "Noto Sans Thai", "Geist", system-ui, sans-serif'; c.fillText("โรงพยาบาลซีเมดลีฟวิ่งแคร์", 240, 176);
});
/** เลขไทย ๑๑๑ สีทองลายกนก (ตัวเลขใหญ่มีเปลวกนกสะบัดออกทางขวาล่างของแต่ละตัว) บนพื้นโปร่ง — สัดส่วน 7 : 2.4 ตามแผ่นบนผนังหินของอาคาร 111 */
const kanok111Tex = () => canvasTexture(1024, 352, (c) => {
  c.clearRect(0, 0, 1024, 352);
  const gold = c.createLinearGradient(0, 30, 0, 330); gold.addColorStop(0, "#f8e3a0"); gold.addColorStop(0.55, "#e3bd6f"); gold.addColorStop(1, "#c1933f");
  c.fillStyle = gold; c.strokeStyle = "#8a6426"; c.lineWidth = 5; c.lineJoin = "round";
  const flame = (x: number, y: number, len: number, ang: number) => {
    c.save(); c.translate(x, y); c.rotate(ang); c.beginPath(); c.moveTo(0, 0);
    c.bezierCurveTo(len * 0.3, -len * 0.42, len * 0.78, -len * 0.3, len, -len * 0.62); c.bezierCurveTo(len * 0.8, len * 0.02, len * 0.4, len * 0.24, 0, 0);
    c.closePath(); c.stroke(); c.fill(); c.restore();
  };
  c.font = '700 250px "Noto Sans Thai", "Geist", system-ui, sans-serif'; c.textAlign = "center"; c.textBaseline = "middle";
  for (let i = 0; i < 3; i++) {
    const x = 170 + i * 300;
    flame(x + 30, 250, 190, 0.1); flame(x + 70, 214, 130, -0.5); flame(x + 20, 286, 120, 0.62); flame(x + 120, 262, 90, 0.34);
    c.strokeText("๑", x, 150); c.fillText("๑", x, 150);
  }
});
/** ผนังหินกาบสีน้ำตาลทองของอาคาร 111 (ด้านที่หันเข้าซอย) — เลข ๑๑๑ วางเป็นแผ่นตัวอักษรแยก */
const brickTex = () => canvasTexture(512, 512, (c) => {
  c.fillStyle = "#a67c4c"; c.fillRect(0, 0, 512, 512);
  let seed = 111; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < 512; y += 12) for (let x = (y / 12) % 2 ? -30 : 0; x < 512;) { const len = 40 + rnd() * 60, v = rnd(); c.fillStyle = v < 0.33 ? "#b78a56" : v < 0.66 ? "#9c7245" : "#ad8150"; c.fillRect(x + 1, y + 1, len - 2, 10); x += len; }
});

/**
 * ผิวนอกของอาคารที่ระดับแคมปัส (ผนังมีหน้าต่าง หลังคา และจุดเด่นที่จำได้ของแต่ละหลัง) — พิกัดของแผ่นชั้น 26 × 15
 * floors = จำนวนชั้น · gap = ระยะซ้อนชั้นที่ระดับแคมปัส · wallH = ความสูงผนังของชั้น · null = ไม่มีแบบของอาคารนี้
 */
export function buildBuildingSkin(code: string, floors: number, gap: number, wallH: number, dark: boolean): EnvPart | null {
  if (code !== "111s" || floors < 1) return null;
  const K = colors(dark), part: EnvPart = { group: new THREE.Group(), mats: [] }, b = batch(), H = (floors - 1) * gap + wallH;
  const tex = (map: THREE.Texture, lit?: THREE.Texture) => { const m = new THREE.MeshLambertMaterial({ map, color: K.tint, ...(dark && lit ? { emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0.85 } : {}) }); m.userData.base = 1; part.mats.push(m as Mat); return m; };
  /** แผ่นผนังหันออกนอกอาคาร: จุดกลาง (x, z) กว้าง w หันตามมุม rotY */
  const face = (mat: THREE.Material, w: number, x: number, z: number, rotY: number, y0 = 0, h = H - y0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y0 + h / 2, z); m.rotation.y = rotY; m.receiveShadow = true; part.group.add(m);
  };
  const O = 0.16;
  // สีเฉพาะของผิวนอก (นอกเหนือจากชุดสีของสภาพแวดล้อม)
  const P = dark
    ? { wall: 0x596170, band: 0x4a515c, gold: 0x8a6d3a, cream: 0x9c8f74, teal: 0x2f7a6c, red: 0x7a2a2a, steel: 0x4c525a, plant: 0x1c1f24, awning: 0x1f5a48, shutter: 0x4a4f58, frame: 0x8f96a3, stone: 0x6b5236 }
    : { wall: 0xf1eee8, band: 0xc9ccd0, gold: 0xd1a95f, cream: 0xead9b5, teal: 0x58b5a4, red: 0xc23a3a, steel: 0x8b9197, plant: 0x3c4046, awning: 0x2f7f63, shutter: 0x9aa0a6, frame: 0xf7f7f4, stone: 0xa67c4c };
  const flat = (color: number) => { const m = new THREE.MeshLambertMaterial({ color }); m.userData.base = 1; part.mats.push(m as Mat); return m; };
  /**
   * หน้าต่างมีกรอบจริงบนผนัง: จุดกลาง (x, z) ผนังหันตาม yaw (0 = หัน +z · π/2 = หัน +x) ขอบล่างของกระจกสูง y0 กว้าง w สูง h แบ่ง panes บาน
   * ka / ko = ตัวหารของความกว้างตามแนวผนัง / ความหนาที่ยื่นจากผนัง (ใช้กับอาคารที่กลุ่มถูกยืดตามขนาดจริง) · กลางคืนบางบานสว่าง (lit บังคับได้)
   */
  const lits: THREE.BufferGeometry[] = []; let winNo = 0;
  const win = (x: number, z: number, yaw: number, y0: number, w: number, h: number, panes = 2, ka = 1, ko = 1, lit?: boolean) => {
    const put = (color: number, wd: number, hh: number, dx: number, yy: number, out: number, t: number) => b.geo(color, new THREE.BoxGeometry(wd / ka, hh, t / ko).translate(dx / ka, yy + hh / 2, out / ko).rotateY(yaw).translate(x, 0, z));
    put(K.glass, w, h, 0, y0, 0.03, 0.04); put(P.frame, w + 0.12, 0.06, 0, y0 + h, 0.05, 0.1); put(P.frame, w + 0.12, 0.06, 0, y0 - 0.06, 0.05, 0.1);
    for (let i = 0; i <= panes; i++) put(P.frame, 0.06, h, -w / 2 + (w * i) / panes, y0, 0.05, 0.1);
    if (dark && (lit ?? (winNo++ * 7 + 3) % 5 < 2)) lits.push(new THREE.PlaneGeometry((w - 0.1) / ka, h - 0.04).translate(0, y0 + h / 2, 0.075 / ko).rotateY(yaw).translate(x, 0, z));
  };
  /** แผ่นตัวอักษรบนผนัง: กว้างจริง w สูง h จุดกลาง (x, y, z) หันตาม yaw · k = ตัวหารความกว้างเมื่อกลุ่มถูกยืด */
  const label = (lines: (readonly [string, string, number])[] | THREE.Texture, w: number, h: number, x: number, y: number, z: number, yaw: number, align: CanvasTextAlign = "center", k = 1) => {
    const mat = new THREE.MeshLambertMaterial({ map: lines instanceof THREE.Texture ? lines : textTex(lines, w / h, align), color: K.tint, alphaTest: 0.5 }); mat.userData.base = 1; part.mats.push(mat as Mat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w / k, h), mat); m.position.set(x, y, z); m.rotation.y = yaw; part.group.add(m);
  };
  {
    // ตัวอาคารเดิมก้อนเดียว (ข้อมูลอาคารยังไม่รวมส่วนต่อเติม — floor-view.pure.ts is111Merged): 2 ชั้น ยาวตามแนวเหนือ-ใต้ ผนังขาว หลังคาเมทัลชีทเทา ผนังอิฐโชว์แนวสูงเลยหลังคาพร้อมป้ายสีทองด้านที่หันเข้าซอย และส่วนต่อเติมหลังคาแดงด้านใต้
    const wall = tex(windowsTex(floors, 10, dark ? "#69707c" : "#f3f1ec", dark ? "#1a2330" : "#4a5866", dark ? "#525966" : "#d9d6cf"), litTex(floors, 10)), brick = tex(brickTex());
    face(flat(P.wall), 26, 0, -7.5 - O, Math.PI); face(wall, 26, 0, 7.5 + O, 0); face(wall, 15, -13 - O, 0, -Math.PI / 2); face(flat(P.wall), 15, 13 + O, 0, Math.PI / 2);
    // ด้านซอย (ตะวันตก) ตามของจริง: เลข ๑๑๑ สีทองบนผนังหิน หน้าต่างชั้นบนไม่กี่บาน มุขหน้าต่างกรอบทองที่ปลายเหนือ · ปลายเหนือ: กระจกชั้นบน กันสาดกล่องทอง ประตูกระจกชั้นล่าง
    // ปลายใต้ (ติดบ้านข้างเคียง): ขั้นบันไดกับทางเดินแคบเข้าประตูหลัง (ผู้ใช้แจ้ง 2569-10-12) · ตัวหาร 30/26 คงความกว้างจริงเมื่อกลุ่มถูกยืดตามขนาดอาคาร
    const k1 = 30 / 26, sx = (m: number) => -13 + m / k1;
    label(kanok111Tex(), 7, 2.4, -6.5, H + 1.1, -8.27, Math.PI, "center", k1);
    if (floors > 1) {
      for (const [m, w, n] of [[23.3, 2.2, 2], [12.6, 1.6, 2], [10.6, 1.2, 1]] as const) win(sx(m), -7.5 - O, Math.PI, gap + 0.45, w, m > 15 ? 0.8 : 0.45, n, k1);
      for (const y of [gap + 0.25, gap + 1.25]) b.box(5.2 / k1, 0.12, 0.35, sx(27.4), y, -7.68, P.gold); for (const m of [24.8, 30]) b.box(0.12 / k1, 1.12, 0.35, sx(m), gap + 0.25, -7.68, P.gold);
      win(sx(27.4), -7.8, Math.PI, gap + 0.4, 4.9, 0.82, 5, k1); b.box(5.6 / k1, 0.05, 1.1, sx(27.3), H - 0.12, -8.05, K.wood);
      win(13 + O, -3.6, Math.PI / 2, gap + 0.3, 5.4, 0.95, 3, 1, k1); for (let i = 0; i < 4; i++) b.box(0.4 / k1, 1.15, 0.1, 13 + O + 0.2 / k1, gap + 0.2, -6 + i * 1.6, P.gold);
    }
    b.box(2.4 / k1, 0.4, 6, 13 + 1.2 / k1, gap - 0.45, -3.6, P.gold); b.box(0.06 / k1, 1.3, 4.4, 13 + O + 0.03 / k1, -0.2, -3.6, K.glass);
    for (let i = 0; i < 4; i++) b.box(1 / k1, 0.1 * (i + 1), 0.5, -13 - 0.6 / k1, -0.25, -7.5 - (1.7 - i * 0.5), K.walk);
    b.box(1 / k1, 0.4, 4.4, -13 - 0.6 / k1, -0.25, -5.3, K.walk); b.box(0.06 / k1, 1.2, 0.9, -13 - O - 0.03 / k1, 0.15, -4.1, K.wood); b.box(0.5 / k1, 0.06, 1.3, -13 - O - 0.25 / k1, 1.42, -4.1, K.white);
    const fw = new THREE.Mesh(new THREE.BoxGeometry(8, H + 2.6, 0.6), brick); fw.position.set(-6.5, (H + 2.6) / 2, -7.95); fw.castShadow = true; part.group.add(fw);
    b.box(26.8, 0.22, 15.8, 0, H, 0, K.roofGrey); b.box(26.8, 0.5, 7, 0, H + 0.22, 0, K.roofGrey); b.box(26.8, 0.3, 2, 0, H + 0.72, 0, K.roofGrey);
    for (const x of [1.5, 3.3, 5.1, 6.9]) b.box(1.1, 0.8, 0.5, x, 1.1, -7.95, K.white);
    b.box(7, 2.9, 9.5, -17.7, 0, 1.5, K.wall); b.hip(8.4, 1.3, 10.9, -17.7, 2.9, 1.5, K.roofRed);
  }
  if (lits.length) { const glow = new THREE.MeshBasicMaterial({ color: 0xf6d58a }); glow.userData.base = 1; part.mats.push(glow as Mat); part.group.add(new THREE.Mesh(mergeGeometries(lits), glow)); }
  b.build(part);
  // อาคาร 111 หมุน -90° ตามทิศของผังชั้น (ปลายด้านห้องโถงหันเหนือ) แต่ผิวนอกเขียนไว้ในแกน x = ใต้ → เหนือ จึงหมุนกลับ 180° ในกลุ่มครอบ
  { const wrap = new THREE.Group(); part.group.rotation.y = Math.PI; wrap.add(part.group); part.group = wrap; }
  return part;
}

/**
 * ของวางระดับแคมปัสที่ผู้ใช้วางเอง (../campus-props.pure.ts) — รวมเป็น mesh เดียวต่อสีเหมือนสภาพแวดล้อม · hits = กล่องล่องหนสำหรับกดเลือก (userData.campus = id)
 * พิกัดของชิ้นงานเป็นเมตรบนพื้นแคมปัส กลุ่มนี้ถูกวางที่จุดกำเนิดของแคมปัสโดย floor-scene.ts
 */
/**
 * live = สีคนและการเคลื่อนไหว (ฉากจริงส่งมา · ภาพย่อในคลังไม่ส่ง) — มีแล้วลานจอดที่อยู่ติดซอยคุ้มเกล้าฯ จะมีรถขับเข้ามาจอดในช่องว่าง คนลงเดินเข้าโถงหน้า 115 แล้วกลับมาขับออก (parkingArrivals)
 */
export function buildCampusProps(list: CampusProp[], dark: boolean, live?: { people: CrowdColors; still?: boolean; /** กล่องกันทางเพิ่ม (ตัวอาคาร — ไม่ใช่ของวาง) พิกัดแคมปัส · ตอนนี้ใช้กับทางเดินเล่นของสุนัข */ blockers?: WalkBox[] }): EnvPart & { hits: THREE.Mesh[] } {
  const K = colors(dark), part: EnvPart & { hits: THREE.Mesh[] } = { group: new THREE.Group(), mats: [], hits: [] }, b = batch();
  const hitMat = new THREE.MeshBasicMaterial(), poleTops: THREE.Vector3[] = [];
  /** วัสดุร่วมของรถจอดในลานที่เป็นคันแยก (vehicleRig) — สร้างเมื่อมีคันแรก */
  let lotMat: THREE.MeshLambertMaterial | null = null;
  /** ช่องที่เว้นว่างในแถวมอเตอร์ไซค์/จักรยาน ให้คันที่ขี่เข้ามาจอด (parkingArrivals) — ภาพย่อในคลังและโหมดลดการเคลื่อนไหวจอดเต็มแถว */
  const moving = !!live && !live.still, freeSlot = (p: CampusProp, n: number) => (moving ? Math.abs(p.id) % n : -1);
  /** กลางคืน: วงแสงบนพื้น [x, z, รัศมี] และตำแหน่งดวงไฟ — รวมเป็น mesh เรืองแสงท้ายฟังก์ชัน (ไม่ใช้ไฟจริงต่อดวง เพราะจำนวนมากทำให้ช้า) */
  const pools: [number, number, number][] = [], glows: THREE.Vector3[] = [], glowR: number[] = [];
  /** บานประตูที่ขยับเองเมื่อพนักงานเดินมาถึง (ประตูรั้วบานเลื่อนเล็ก) — slide เลื่อนตามแกน x ของชิ้น */
  const gates: { holder: THREE.Group; slide: THREE.Group; open: number }[] = [];
  /** ประตูกระจกบานเลื่อนคู่หน้าร้านขายของชำ (ชนิด mart แบบไฟล์) — เปิดเมื่อมีคนเดินมาถึง (martLife) */
  const martDoors: MartDoor[] = [];
  /** สุนัขประจำตึก (ชนิด dog) — โมเดลมีโครงกระดูก เล่นคลิปท่าตามเวลาของฉาก (dogLife ท้ายฟังก์ชัน) */
  const dogs: DogRig[] = [];
  /** ผิวน้ำของบึง (ชนิด swamp) — กระเพื่อมตามเวลาของฉาก (update ท้ายฟังก์ชัน) */
  const waters: THREE.MeshStandardMaterial[] = [];
  for (const p of list) {
    const def = CAMPUS_PROP_BY_TYPE[p.type]; if (!def) continue;
    // ซ่อนแยกได้จากเมนูมุมมอง: ต้นไม้/ป่า/พื้นที่รก = "tree" · ร้านค้าหน้าบ้าน (บ้านข้างเคียง) = "house"
    b.layer(p.type === "tree" || p.type === "forest" || p.type === "wild" || p.type === "swamp" ? "tree" : p.type === "shop" ? "house" : null, p.type === "tree");
    if (p.type === "tree") (part.trees ??= []).push({ x: p.x, z: p.z, h: p.h ?? CAMPUS_PROP_BY_TYPE.tree?.h ?? 6, spin: p.id * 1.3, kind: "real" });
    const m = new THREE.Matrix4().makeTranslation(p.x, -0.25, p.z).multiply(new THREE.Matrix4().makeRotationY((p.rotation * Math.PI) / 180)), m0 = m;
    // ความสูงที่ผู้ใช้ตั้ง (ชนิดที่ def.tall): ยืดทั้งชิ้นตามแกนตั้ง
    const sy = def.tall && p.h ? p.h / def.h : 1; if (sy !== 1) m.multiply(new THREE.Matrix4().makeScale(1, sy, 1));
    // ตัวปั้นในกรอบของชิ้นงาน (กลางชิ้นอยู่ที่จุดกำเนิด ยาวตามแกน x) แล้วย้ายไปตำแหน่งจริง
    const box = (w: number, h: number, d: number, x: number, y0: number, z: number, color: number, flat = false) => b.geo(color, new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z).applyMatrix4(m), flat);
    const cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop = r) => b.geo(color, new THREE.CylinderGeometry(rTop, r, h, 10).translate(x, y0 + h / 2, z).applyMatrix4(m));
    const ball = (r: number, x: number, y: number, z: number, color: number) => b.geo(color, new THREE.SphereGeometry(r, 12, 9).translate(x, y, z).applyMatrix4(m));
    const w = p.w, d = p.d;
    const lightAt = (lx: number, ly: number, lz: number, r: number) => { if (!dark) return; const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(m); pools.push([v.x, v.z, r]); if (ly > 0.5) { glows.push(v); glowR.push(r); } };
    const fromModel = (): boolean => {
      const company = COMPANY_CARS[p.type], car = !!company;
      if (!car && p.type !== "tree") return false;
      // รถบริษัทแบบคมชัด (ลายผิว + วัสดุของไฟล์): วาดเป็นวัตถุของมันเอง ไม่ผ่าน batch · วัสดุเข้า part.mats ให้จางตามสภาพแวดล้อม
      const hq = car ? campusModelHQ(p.type, def.w) : null;
      if (hq) { hq.obj.applyMatrix4(m); part.group.add(hq.obj); for (const mt of hq.mats) if (!part.mats.includes(mt as Mat)) part.mats.push(mt as Mat); return true; }
      const parts = car ? campusModel(p.type, { len: def.w, wid: def.d }) : campusModel(`tree${p.id % TREE_MODELS}`, { height: def.h }); if (!parts) return false;
      const dim = new THREE.Color();
      for (const { mat, color, geo } of parts) {
        const tone = company && (company[mat] ?? COMPANY_PART[mat]);
        const c = !car ? (mat === "woodBark" ? K.trunk : K.tree)
          : tone ? tone[dark ? 1 : 0]
          : mat === "glass" ? K.glass
          : mat === "lamp" ? LAMP
          : mat === "tail" ? TAIL
          : dark ? dim.setHex(color).multiplyScalar(0.5).getHex() : color;
        // ต้นไม้หมุนต่างกันตามรหัสของชิ้น ให้แต่ละต้นไม่หันหน้าเดียวกัน
        b.geo(c, (car ? geo : geo.rotateY(p.id * 1.3)).applyMatrix4(m));
      }
      return true;
    };
    /**
     * ป่า: พื้นป่ามีใบไม้ร่วงและมอส ไม้ใหญ่สูง 5–11 ม. (มีปาล์มแซมบ้าง) ไม้พุ่ม เฟิร์น กอหญ้า ขอนไม้ ตอไม้ หิน เห็ด — ตำแหน่งสุ่มแบบคงที่ตามรหัสของชิ้น
     * ขอบป่าไม้ใหญ่บางและเตี้ยลง ไม้พุ่มหนาขึ้น · ใช้โมเดลชุด Kenney (campus-models.ts) ยังโหลดไม่เสร็จ = ไม้ใหญ่และพุ่มเป็นทรงกลมแบบเดิม ของชิ้นเล็กไม่วาด
     */
    const forest = () => {
      let sd = (p.id * 2246822519 + 977) >>> 0; const rnd = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
      const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length) % a.length];
      // ความหนาแน่น (p.fill): ตัดสินต่อจุดด้วยค่าสุ่มคงที่ของ (ชิ้น, จุด, ชั้น) หลังสุ่มตำแหน่งครบแล้ว — ลำดับ rnd() ไม่ขึ้นกับ % ต้นที่เหลือจึงอยู่ที่เดิมเสมอ
      const dens = p.fill ?? FOREST_FILL_DEFAULT; let cell = 0; const keep = (layer: number) => parkingBayFilled(p.id, cell++, layer, dens);
      const C = dark
        ? { floor: 0x16261a, litter: 0x2b2a1c, moss: 0x18361f, leaf: [0x1a4a2e, 0x21542c, 0x173f2a, 0x2c5a26], bush: [0x1d4a2a, 0x24552a, 0x2d5a22], bark: 0x3e3226, inner: 0x6a5a44, rock: 0x4a4e52, cap: 0x6a5642, stem: 0x8a867e }
        : { floor: 0x5f8a4e, litter: 0x8a7a4e, moss: 0x4f7f3e, leaf: [0x2f8a52, 0x3e9a48, 0x2a7444, 0x5aa448], bush: [0x3f8f4a, 0x4fa04e, 0x6aa848], bark: 0x6e5238, inner: 0xd8b98a, rock: 0x8d9096, cap: 0xd9b38c, stem: 0xf1ece2 };
      box(w, 0.06, d, 0, -0.04, 0, C.floor, true);
      for (let i = 0, n = Math.round((w * d) / 30); i < n; i++) { const r = 0.8 + rnd() * 1.9; b.geo(rnd() < 0.55 ? C.litter : C.moss, new THREE.CircleGeometry(r, 10).rotateX(-Math.PI / 2).translate((rnd() - 0.5) * Math.max(0, w - 2 * r), 0.01 + i * 0.0004, (rnd() - 0.5) * Math.max(0, d - 2 * r)).applyMatrix4(m), true); }
      const edge = (x: number, z: number) => Math.min(1, Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)) / 3.5);
      const tint = (parts: ModelPart[], f: (mat: string) => number, x: number, z: number, spin: number) => { for (const { mat, geo } of parts) b.geo(f(mat), geo.rotateY(spin).translate(x, 0, z).applyMatrix4(m)); };
      const wood = (mat: string) => (mat === "woodInner" ? C.inner : C.bark);
      // ไม้ใหญ่: ตารางช่องละ 4.4 ม. เขย่าตำแหน่ง
      const TREES = ["tree0", "tree1", "tree2", "forest/tree_fat", "forest/tree_plateau", "forest/tree_tall", "forest/tree_thin", "forest/tree_small"];
      for (let gx = -w / 2 + 2.2; gx < w / 2; gx += 4.4) for (let gz = -d / 2 + 2.2; gz < d / 2; gz += 4.4) {
        const x = Math.max(-w / 2 + 0.8, Math.min(w / 2 - 0.8, gx + (rnd() - 0.5) * 3.4)), z = Math.max(-d / 2 + 0.8, Math.min(d / 2 - 0.8, gz + (rnd() - 0.5) * 3.4)), e = edge(x, z);
        if (rnd() > 0.4 + 0.55 * e) continue;
        const hgt = (5 + rnd() * 6) * (0.7 + 0.3 * e), palm = rnd() < 0.08, key = palm ? pick(["forest/tree_palmShort", "forest/tree_palmTall"]) : pick(TREES), leaf = pick(C.leaf), spin = rnd() * 6.28;
        if (!keep(11)) continue;
        const parts = campusModel(key, { height: hgt });
        b.layer("tree", true); { const v = new THREE.Vector3(x, 0, z).applyMatrix4(m); (part.trees ??= []).push({ x: v.x, z: v.z, h: hgt, spin, kind: "forest" }); }
        if (parts) tint(parts, (mat) => (mat === "woodBark" ? C.bark : leaf), x, z, spin);
        else { cyl((0.22 * hgt) / 6, hgt * 0.45, x, 0, z, C.bark, (0.16 * hgt) / 6); ball(hgt * 0.32, x, hgt * 0.68, z, leaf); }
        b.layer("tree");
      }
      // ไม้พุ่ม เฟิร์น กอหญ้า: ตารางช่องละ 1.8 ม. ขอบป่าหนากว่ากลางป่า
      const BUSH = ["forest/plant_bush", "forest/plant_bushDetailed", "forest/plant_bushLarge", "forest/plant_bushSmall"], FERN = ["forest/plant_flatTall", "forest/plant_flatShort"], GRASS = ["forest/grass_leafs", "forest/grass_leafsLarge", "forest/grass_large"];
      for (let gx = -w / 2 + 0.9; gx < w / 2; gx += 1.8) for (let gz = -d / 2 + 0.9; gz < d / 2; gz += 1.8) {
        const x = gx + (rnd() - 0.5) * 1.4, z = gz + (rnd() - 0.5) * 1.4, e = edge(x, z), k = rnd();
        if (rnd() > 0.75 - 0.3 * e || Math.abs(x) > w / 2 - 0.3 || Math.abs(z) > d / 2 - 0.3) continue;
        const list = k < 0.45 ? BUSH : k < 0.7 ? FERN : GRASS, hgt = list === BUSH ? 0.7 + rnd() * 1.1 : list === FERN ? 0.6 + rnd() * 0.6 : 0.4 + rnd() * 0.5;
        const col = pick(C.bush), mk = pick(list), sp = rnd() * 6.28; if (!keep(12)) continue; const parts = campusModel(mk, { height: hgt });
        // ไม้พุ่ม (ไม่รวมเฟิร์นและกอหญ้า) เปลี่ยนเป็นพุ่มไม้สมจริงในโหมด Ultra
        if (list === BUSH) { b.layer("tree", true); const v = new THREE.Vector3(x, 0, z).applyMatrix4(m); (part.trees ??= []).push({ x: v.x, z: v.z, h: hgt * 1.2, spin: sp, kind: "bush" }); }
        if (parts) tint(parts, () => col, x, z, sp); else if (list === BUSH) ball(hgt * 0.6, x, hgt * 0.35, z, col);
        if (list === BUSH) b.layer("tree");
      }
      // ขอนไม้ ตอไม้ หิน เห็ด กระจายบนพื้นป่า
      const area = w * d;
      const scatter = (n: number, keys: string[], h0: number, h1: number, f: (mat: string) => number) => { for (let i = 0; i < n; i++) { const k = pick(keys), hh = h0 + rnd() * (h1 - h0), x = (rnd() - 0.5) * Math.max(0, w - 1.5), z = (rnd() - 0.5) * Math.max(0, d - 1.5), s = rnd() * 6.28; if (!keep(13)) continue; const parts = campusModel(k, { height: hh }); if (parts) tint(parts, f, x, z, s); } };
      scatter(Math.round(area / 90), ["forest/log"], 0.35, 0.5, wood);
      scatter(Math.round(area / 80), ["forest/stump_old", "forest/stump_round"], 0.3, 0.55, wood);
      scatter(Math.round(area / 60), ["forest/rock_smallA", "forest/rock_largeA"], 0.25, 0.6, (mat) => (mat === "grass" ? C.moss : C.rock));
      scatter(Math.round(area / 110), ["forest/mushroom_tanGroup"], 0.15, 0.25, (mat) => (mat === "colorTan" ? C.cap : C.stem));
    };
    // เฟอร์นิเจอร์ของในอาคารที่วางนอกอาคาร (ชนิด f:<ชนิด>) ใช้รูปทรงชุดเดียวกับในชั้น
    if (def.furniture) { for (const [pm, list] of propGeometries(def.furniture)) for (const g of list) b.geo(PROP_COLORS[pm], g.applyMatrix4(m)); }
    else if (p.type === "wall") { box(w, 2.2, 0.3, 0, 0, 0, K.wall); box(w + 0.1, 0.12, 0.42, 0, 2.2, 0, K.walk); for (let x = -w / 2; x <= w / 2 + 0.01; x += Math.max(3, w / Math.max(1, Math.round(w / 3.5)))) box(0.42, 2.34, 0.42, x, 0, 0, K.walk); }
    else if (p.type === "fence") { box(w, 0.35, 0.2, 0, 0, 0, K.walk); box(w, 0.06, 0.06, 0, 1.5, 0, K.pole); box(w, 0.06, 0.06, 0, 0.85, 0, K.pole); for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.45) box(0.05, 1.25, 0.05, x, 0.35, 0, K.pole); }
    else if (p.type === "hedge") box(w, 1.2, 1, 0, 0, 0, K.hedge);
    else if (p.type === "parking" || p.type === "lotempty") {
      box(w, 0.06, d, 0, -0.04, 0, K.lot, true);
      const { perRow, rows } = parkingBays(w, d), x0 = -(perRow * 2.6) / 2;
      for (let r = 0; r < rows; r++) {
        const edge = (r === 0 ? -1 : 1) * (d / 2 - 0.2), inward = r === 0 ? 1 : -1;
        for (let i = 0; i <= perRow; i++) box(0.12, 0.012, 4.8, x0 + i * 2.6, 0.02, edge + inward * 2.4, K.mark, true);
        for (let i = 0; i < perRow; i++) {
          // รถจอดบางช่อง (เลือกจากเลขของชิ้นและลำดับช่อง ให้คงที่ทุกครั้งที่วาด)
          // ช่องว่าง: ตามจำนวนรถที่ผู้ใช้ตั้ง (ลานเปล่าไม่มีรถเลย) — ช่องว่างของลานจอดคือช่องที่รถขับเข้ามาจอด (parkingArrivals)
          if (p.type === "lotempty" || !parkingBayFilled(p.id, i, r, p.fill)) continue;
          const kind = (i + r + Math.abs(p.id)) % 6 === 1 ? "pickup" : (i + Math.abs(p.id)) % 9 === 4 ? "van" : "car", paint = K.cars[(i * 3 + r + Math.abs(p.id)) % K.cars.length];
          const cm = new THREE.Matrix4().makeTranslation(x0 + i * 2.6 + 1.3, 0.02, edge + inward * 2.5).multiply(new THREE.Matrix4().makeRotationY(inward > 0 ? Math.PI : 0)).premultiply(m);
          // โมเดลจากไฟล์ (หน้ารถหัน +x → หมุนให้หัน +z แบบตัวปั้นเดิม) · ยังโหลดไม่เสร็จ = ตัวปั้นเดิม
          const mKey = kind === "car" ? GENERAL_CARS[(i * 7 + r * 3 + Math.abs(p.id)) % GENERAL_CARS.length] : kind === "pickup" ? "hilux" : "ventury", mLen = kind === "car" ? 4.6 : kind === "pickup" ? 5.18 : 4.74;
          const model = campusModel(mKey, { len: mLen });
          // รุ่นที่มีแบบคมชัด: เป็นคันแยก (vehicleRig) ซ่อนทีละคันได้ — โหมด Ultra สลับคันใกล้กล้องเป็นแบบคมชัด (tickVehicleLod) · ตำแหน่ง/ทิศเดิมเป๊ะ (parkedCarBoxes ใช้ช่องชุดเดียวกัน)
          if (model && hasVehicleHQ(mKey)) {
            model.forEach((x) => x.geo.dispose());
            if (!lotMat) { lotMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); lotMat.userData.base = 1; part.mats.push(lotMat as Mat); }
            vehicleRig(part, lotMat, mKey, { len: mLen }, VEHICLE[kind], (k, c) => generalTone(k, c ?? DARK_PART, paint, dark, K.glass)).set(cm, 0, true);
            // รถจอดไม่ใช่ "รถที่วิ่ง" — สวิตช์ซ่อนรถในเมนูมุมมองไม่ซ่อนคันที่จอดในลาน (เหมือนตอนรวมอยู่ในก้อนเดิม)
            const lf = fleets.get(part)?.get(lotMat); if (lf) lf.mesh.userData.hide = undefined;
          }
          else if (model) for (const { mat, color, geo } of model) b.geo(generalTone(mat, color, paint, dark, K.glass), geo.rotateY(-Math.PI / 2).applyMatrix4(cm));
          else for (const [key, parts] of VEHICLE[kind]()) for (const g of parts) b.geo(key === "paint" ? paint : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.applyMatrix4(cm));
        }
      }
    }
    else if (p.type === "canopy") { box(w, 0.14, d, 0, 2.6, 0, K.roofGrey); for (const sx of [-1, 1]) for (let i = 0, n = Math.max(2, Math.round(w / 5) + 1); i < n; i++) cyl(0.09, 2.6, -w / 2 + 0.3 + (i * (w - 0.6)) / (n - 1), 0, sx * (d / 2 - 0.3), K.pole); }
    else if (p.type === "road") { box(w, 0.05, d, 0, -0.05, 0, K.road, true); for (let z = -d / 2 + 2; z < d / 2 - 1; z += 6) box(0.16, 0.012, 2.4, 0, 0.005, z, K.mark, true); }
    else if (p.type === "walkway") box(w, 0.08, d, 0, -0.03, 0, K.walk, true);
    else if (p.type === "lawn") box(w, 0.05, d, 0, -0.04, 0, K.grass, true);
    else if (p.type === "gravel") box(w, 0.06, d, 0, -0.04, 0, dark ? 0x3a3d43 : 0x8d9095, true);
    else if (p.type === "bangchak" || p.type === "cockpit" || BANGCHAK_PIECE[p.type]) {
      // Cockpit (ชนิด cockpit — แยกจากท้ายปั๊ม 2569-10-16 รอบ 9) และชิ้นร้านของปั๊ม (bc-* — แยก 2569-10-16 รอบ 10) ใช้ชุดตัวช่วยเดียวกัน
      // ปั๊มบางจาก (scene/bangchak.ts) — ป้ายเป็นแผ่นลายผิวของมันเอง (ไม่ผ่าน batch) วัสดุเข้า part.mats ให้จางตามสภาพแวดล้อม
      // ชิ้นร้าน: ตัวปั้นเขียนด้วยพิกัดในปั๊ม → เลื่อนทั้งชิ้นให้กึ่งกลางของช่วงร้านอยู่ที่จุดกำเนิดของชิ้น (กรอบเลือก/ลากตรงกับตัวร้าน)
      const pc = BANGCHAK_PIECE[p.type], [pcx, pcz] = pc ? pieceCenter(pc) : [0, 0], m = pcx || pcz ? m0.clone().multiply(new THREE.Matrix4().makeTranslation(-pcx, 0, -pcz)) : m0;
      const box = (bw: number, h: number, bd: number, x: number, y0: number, z: number, color: number, flat = false) => b.geo(color, new THREE.BoxGeometry(bw, h, bd).translate(x, y0 + h / 2, z).applyMatrix4(m), flat);
      const cyl = (r: number, h: number, x: number, y0: number, z: number, color: number, rTop = r) => b.geo(color, new THREE.CylinderGeometry(rTop, r, h, 10).translate(x, y0 + h / 2, z).applyMatrix4(m));
      const lightAt = (lx: number, ly: number, lz: number, r: number) => { if (!dark) return; const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(m); pools.push([v.x, v.z, r]); if (ly > 0.5) { glows.push(v); glowR.push(r); } };
      const plane = (map: THREE.Texture, pw: number, ph: number, x: number, y: number, z: number, rotY: number) => { const sm = new THREE.MeshLambertMaterial({ map, color: K.tint }); sm.userData.base = 1; part.mats.push(sm as Mat); part.group.add(new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).rotateY(rotY).translate(x, y, z).applyMatrix4(m), sm)); };
      // จอ LED ป้ายราคา: วัสดุไม่รับแสง (สว่างเองทั้งกลางวันกลางคืน · Ultra ไม่เปลี่ยนวัสดุชนิดนี้) — กลางคืน bloom จับเป็นไฟเรือง
      const glow = (map: THREE.Texture, pw: number, ph: number, x: number, y: number, z: number, rotY: number) => { const gm = new THREE.MeshBasicMaterial({ map }); gm.userData.base = 1; part.mats.push(gm as Mat); part.group.add(new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).rotateY(rotY).translate(x, y, z).applyMatrix4(m), gm)); };
      // รถจอดนิ่งหน้าร้าน: ตัวปั้นรถทั่วไปของฉาก (VEHICLE.car หน้ารถ +z → หมุนให้หน้ารถ +x ของชิ้น) สีจากชุดรถของฉาก · มอเตอร์ไซค์ไม่มีคนขี่
      const parked = (parts: Parts, x: number, z: number, rotY: number, tone: number) => { const paint = K.cars[tone % K.cars.length]; for (const [key, list] of parts) for (const g of list) b.geo(key === "paint" ? paint : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.rotateY(Math.PI / 2 + rotY).translate(x, 0, z).applyMatrix4(m)); };
      const line = (color: number, g: THREE.BufferGeometry) => { const lm = new THREE.LineBasicMaterial({ color }); lm.userData.base = 1; part.mats.push(lm as Mat); part.group.add(new THREE.Line(g.applyMatrix4(m), lm)); };
      const pane = (pw: number, ph: number, x: number, y0: number, z: number, rotY: number) => { const gm = new THREE.MeshLambertMaterial({ color: K.glass, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }); gm.userData.base = 0.22; gm.userData.finish = "glass"; part.mats.push(gm as Mat); part.group.add(new THREE.Mesh(new THREE.PlaneGeometry(pw, ph).rotateY(rotY).translate(x, y0 + ph / 2, z).applyMatrix4(m), gm)); };
      // แผงไฟสว่างเอง: เก็บรูปทรงต่อสีแล้วรวมเป็น mesh เดียวหลังปั้นเสร็จ (แยกชิ้นละ mesh = หลายร้อยคำสั่งวาด fps ที่ปั๊มตก ~40%)
      const litGeo = new Map<number, THREE.BufferGeometry[]>();
      const lit = (lw: number, lh: number, ld: number, x: number, y0: number, z: number, color: number) => { const g = new THREE.BoxGeometry(lw, lh, ld).translate(x, y0 + lh / 2, z).applyMatrix4(m); const l = litGeo.get(color); if (l) l.push(g); else litGeo.set(color, [g]); };
      // รถจอดนิ่ง: โมเดลรถทั่วไปจากไฟล์แบบเดียวกับลานจอด (GENERAL_CARS — ผู้ใช้ขอ 2569-10-16) · ยังโหลดไม่เสร็จ = ตัวปั้นเดิม
      const realCar = (x: number, z: number, rotY: number, tone: number, y = 0) => {
        const mKey = GENERAL_CARS[tone % GENERAL_CARS.length], paint = K.cars[(tone * 3) % K.cars.length], model = campusModel(mKey, { len: 4.6 });
        const cm = new THREE.Matrix4().makeTranslation(x, 0.02 + y, z).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2 + rotY)).premultiply(m);
        if (model && hasVehicleHQ(mKey)) { model.forEach((q) => q.geo.dispose()); if (!lotMat) { lotMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); lotMat.userData.base = 1; part.mats.push(lotMat as Mat); } vehicleRig(part, lotMat, mKey, { len: 4.6 }, VEHICLE.car, (kk, c) => generalTone(kk, c ?? DARK_PART, paint, dark, K.glass)).set(cm, 0, true); return; }
        model?.forEach((q) => q.geo.dispose()); parked(VEHICLE.car(), x, z, rotY, tone);
      };
      const kit: BangchakKit = { box, cyl, geo: (color, g) => b.geo(color, g.applyMatrix4(m)), line, lightAt, plane, glow, pane, lit, dark, glass: K.glass,
        car: realCar, moto: (x, z, rotY, tone) => { const mp = bikeParts(); mp.delete("rider"); mp.delete("skin"); parked(mp, x, z, rotY, tone + 2); },
        filled: (r, i) => parkingBayFilled(p.id, i, r, p.fill ?? fillDefault(p.type)) };
      if (p.type === "cockpit") buildCockpit(kit); else buildBangchak(kit, p.type, { w, d });
      for (const [color, list] of litGeo) { const lm = new THREE.MeshBasicMaterial({ color }); lm.userData.base = 1; part.mats.push(lm as Mat); part.group.add(new THREE.Mesh(mergeGeometries(list), lm)); list.forEach((g) => g.dispose()); }
    }
    else if (p.type === "block") { box(w, 3.6, d, 0, 0, 0, K.wall); box(w + 0.6, 0.3, d + 0.6, 0, 3.6, 0, K.roofGrey); box(1.1, 2.1, 0.08, 0, 0, d / 2 + 0.04, K.wood); }
    // โมเดลสำเร็จรูป (campus-models.ts): รถสปอร์ต รถมินิ ต้นไม้ — ยังโหลดไม่เสร็จหรือโหลดไม่ได้ = ตกไปใช้รูปทรงที่ปั้นด้วยโค้ดในกิ่งถัดไป
    else if (p.type === "cafe" || p.type === "mart") {
      // อาคารสำเร็จรูปจากไฟล์ (campus-models.ts): ร้านกาแฟ Caffè Bernini (อบแสงไว้ — prepBaked) รวมหัวมุมถนนที่ติดมา (ผู้ใช้เลือกเก็บไว้ 2569-10-15)
      // · ร้านขายของชำ และปั๊มน้ำมัน (วัสดุปกติ รับแสงฉาก) — ขนาดตามคลัง (ย่อ/ขยายทั้งชิ้นตามความกว้าง def.w)
      // ยังโหลดไม่เสร็จ/โหลดไม่ได้ = กล่องแทนที่ชั่วคราว
      const hq = campusModelHQ(p.type, def.w);
      if (hq) {
        hq.obj.applyMatrix4(m); part.group.add(hq.obj); for (const mt of hq.mats) if (!part.mats.includes(mt as Mat)) part.mats.push(mt as Mat);
        if (p.type === "mart") martDoors.push(martDoor(part, hq.obj, m, dark, p));
      }
      else if (p.type === "cafe") { box(w * 0.55, 4.2, d * 0.55, -w * 0.08, 0, -d * 0.08, dark ? 0x7a5f5c : 0xe7c6bd); box(w * 0.57, 0.25, d * 0.57, -w * 0.08, 4.2, -d * 0.08, dark ? 0x23305a : 0x3a55c8); }
      else if (p.type === "mart") { box(w, 4.2, d, 0, 0, 0, dark ? 0x6f7270 : 0xe8e6e1); box(w + 0.4, 0.5, d + 0.4, 0, 4.2, 0, dark ? 0x5a2a26 : 0xb2392f); }
      else box(w, 0.05, d, 0, -0.03, 0, dark ? 0x22252a : 0x3b3d42, true);
    }
    else if (fromModel()) { /* รวมเข้า batch แล้ว */ }
    else if (p.type === "tree") { cyl(0.32, 2.6, 0, 0, 0, K.trunk, 0.24); ball(2.3, 0, 3.85, 0, K.tree); ball(1.5, 1.1, 3.15, 0.6, K.tree); }
    else if (p.type === "shop") {
      // ร้านค้าหน้าบ้าน (แบบร้าน BE HAPPY บ้านเลขที่ 117 ข้างประตูหลังของ 111 — รูปถ่ายและ Street View จากผู้ใช้ 2569-10-13) · หน้าร้านอยู่ด้าน +z ของชิ้นงาน
      // ชิ้นเล็ก (กว้างไม่เกิน 12 ม.) = ตัวร้านอย่างเดียว · ชิ้นใหญ่ = ทั้งแปลง: ตัวร้านที่มุมซ้ายหน้า กำแพงขาวริมถนนกับประตูเหล็กสีน้ำตาล ต้นไม้ใหญ่ในลานหน้าบ้าน ตัวบ้านถอยเข้าไปด้านหลัง
      const cream = dark ? 0x7d7355 : 0xe9dcae, iron = dark ? 0x7a4a30 : 0xb5613a, tile = dark ? 0x5a3a30 : 0xa5523c, fz = d / 2;
      const front = (sw: number, sd: number, cx: number, cz: number) => {
        const z1 = cz + sd / 2, ow = Math.min(sw * 0.64, 6.5), ox = cx + Math.min(sw * 0.16, sw / 2 - ow / 2 - 0.5);
        box(sw, 2.7, sd, cx, 0, cz, cream); box(sw + 0.9, 0.12, sd + 1.5, cx, 3.42, cz + 0.35, K.roofGrey); box(sw + 0.3, 0.72, 0.5, cx, 2.7, z1 + 0.1, cream);
        for (let i = 0; i < 3; i++) box(sw + 0.32, 0.07, 0.52, cx, 2.82 + i * 0.22, z1 + 0.1, K.white);
        box(ow, 2.3, 0.08, ox, 0, z1 + 0.02, dark ? 0x1f1a17 : 0x4a3a30); box(0.32, 2.4, 0.32, ox - ow / 2 - 0.16, 0, z1 + 0.3, K.white);
        for (let x = ox - ow / 2 + 0.14; x < ox + ow / 2; x += 0.28) box(0.05, 1.1, 0.05, x, 1.0, z1 + 0.4, iron);
        box(ow, 0.07, 0.07, ox, 2.1, z1 + 0.4, iron); box(ow * 0.6, 0.07, 0.07, ox, 2.3, z1 + 0.4, iron);
        box(ow, 0.85, 0.05, ox, 0.15, z1 + 0.44, K.white);
        [0x8a6a4a, 0x6fbf5a, 0xe9c94a, 0xd98a3a].forEach((col, i) => box(ow * 0.13, 0.36, 0.055, ox - ow * 0.33 + i * ow * 0.16, 0.6, z1 + 0.44, col));
        box(ow * 0.4, 0.62, 0.04, ox + ow * 0.24, 1.15, z1 + 0.48, K.white); box(ow * 0.4, 0.15, 0.045, ox + ow * 0.24, 1.17, z1 + 0.48, 0xd9342c);
        for (let i = 0; i < 3; i++) { const px = ox - ow / 2 - 0.7 - i * 0.5; cyl(0.2, 0.32, px, 0, z1 + 0.6, 0x9a5a3a, 0.27); ball(0.36, px, 0.66, z1 + 0.6, K.hedge); }
        const tm = new THREE.MeshLambertMaterial({ map: textTex([["BE HAPPY", "#e8742c", 170]], (ow * 0.62) / 0.36, "center"), color: K.tint, alphaTest: 0.5 }); tm.userData.base = 1; part.mats.push(tm as Mat);
        part.group.add(new THREE.Mesh(new THREE.PlaneGeometry(ow * 0.62, 0.36).translate(ox - ow * 0.12, 0.36, z1 + 0.47).applyMatrix4(m), tm));
      };
      lightAt(0, 0, fz + 1.2, 5);
      if (w <= 12) front(w, d, 0, 0);
      else {
        const sw = 7, sd = Math.min(5, d * 0.35), gx = -w / 2 + 10.6, wallX0 = -w / 2 + sw + 0.8;
        box(w, 0.04, d, 0, -0.03, 0, K.walk, true); front(sw, sd, -w / 2 + sw / 2 + 0.5, fz - sd / 2 - 1.0);
        // กำแพงขาวริมถนน (มีช่องลมด้านบน) เว้นช่องประตูเหล็กบานเลื่อนสีน้ำตาล · กำแพงข้างสองฝั่ง
        for (const [x0, x1] of [[wallX0, gx - 1.9], [gx + 1.9, w / 2]] as const) { box(x1 - x0, 1.45, 0.2, (x0 + x1) / 2, 0, fz - 0.1, K.white); box(x1 - x0, 0.3, 0.1, (x0 + x1) / 2, 1.45, fz - 0.1, K.walk); }
        for (const s of [-1, 1]) box(0.34, 1.95, 0.34, gx + s * 1.9, 0, fz - 0.1, K.white);
        box(3.5, 1.3, 0.07, gx, 0.12, fz - 0.1, iron); for (let x = gx - 1.6; x < gx + 1.7; x += 0.4) box(0.05, 1.5, 0.09, x, 0.12, fz - 0.1, iron);
        box(0.2, 1.8, d, w / 2 - 0.1, 0, 0, K.white); box(0.2, 1.8, d - sd - 1.2, -w / 2 + 0.1, 0, -(sd + 1.2) / 2, K.white);
        // ตัวบ้านถอยเข้าไปด้านหลัง หลังคากระเบื้อง
        const hw = w * 0.62, hd = d * 0.45, hx = w * 0.12, hz = -d / 2 + hd / 2 + 1.2;
        box(hw, 3.2, hd, hx, 0, hz, cream); box(hw + 1.2, 0.22, hd + 1.2, hx, 3.2, hz, tile); box(hw * 0.62, 0.5, hd * 0.62, hx, 3.42, hz, tile); box(hw * 0.26, 0.4, hd * 0.26, hx, 3.92, hz, tile);
        for (let i = 0; i < 3; i++) box(1.3, 1.1, 0.06, hx - hw * 0.3 + i * hw * 0.3, 1.1, hz + hd / 2 + 0.03, K.glass);
        // ต้นไม้ใหญ่ในลานหน้าบ้าน: มะม่วงหลังประตู และต้นดอกเหลืองฝั่งลานจอด · กระจกโค้งริมถนน กระถางหน้ากำแพง
        cyl(0.24, 2.8, gx + 2.7, 0, fz - 1.7, K.trunk, 0.17); ball(2.5, gx + 2.7, 4.4, fz - 1.7, K.tree); ball(1.8, gx + 1.2, 3.6, fz - 2.8, K.tree);
        const tx = w / 2 - 4.2; cyl(0.2, 2.3, tx, 0, fz - 2.1, K.trunk, 0.15); ball(2.7, tx, 4.1, fz - 2.1, K.tree); ball(1.9, tx - 1.7, 3.3, fz - 1.2, K.tree);
        for (let i = 0; i < 9; i++) { const an = i * 0.7; ball(0.34, tx + Math.cos(an) * 2.2, 4.3 + Math.sin(an * 1.7) * 1.3, fz - 2.1 + Math.sin(an) * 2.2, 0xe8c53a); }
        cyl(0.03, 2.1, gx + 4.4, 0, fz + 0.45, K.pole); ball(0.3, gx + 4.4, 2.25, fz + 0.45, 0xd9a54a);
        for (const x of [gx + 3.6, gx + 5.2, gx + 6.0]) { cyl(0.24, 0.34, x, 0, fz + 0.4, 0x9a5a3a, 0.3); ball(0.4, x, 0.7, fz + 0.4, K.hedge); }
      }
    }
    // มอเตอร์ไซค์จอดเรียง: โมเดลคละแบบจากไฟล์ จอดเคียงกันหันหน้าไปทาง +z ของชิ้น · ยังโหลดไม่เสร็จ = ตัวปั้นเดิม
    else if (p.type === "bikes" && campusModelsReady()) { for (let i = 0; i < 4; i++) { if (i === freeSlot(p, 4)) continue; const parts = campusModel(GENERAL_MOTOS[(i + Math.abs(p.id)) % GENERAL_MOTOS.length], { len: 1.9 }); for (const { mat, color, geo } of parts ?? []) b.geo(generalTone(mat, color, K.cars[(i + 2) % K.cars.length], dark, K.glass), geo.rotateY(-Math.PI / 2).translate(-1.35 + i * 0.9, 0, 0).applyMatrix4(m)); } }
    else if (p.type === "bicycles") {
      // จักรยานจอดเรียง 3 คัน (เคียงกัน) · ยังโหลดไม่เสร็จ = โครงเส้นบาง ๆ
      for (let i = 0; i < 3; i++) {
        if (i === freeSlot(p, 3)) continue;
        const x = -0.8 + i * 0.8, parts = campusModel(GENERAL_BICYCLES[(i + Math.abs(p.id)) % GENERAL_BICYCLES.length], { len: 1.72 });
        if (parts) for (const { mat, color, geo } of parts) b.geo(generalTone(mat, color, K.cars[(i + Math.abs(p.id)) % K.cars.length], dark, K.glass), geo.rotateY(-Math.PI / 2).translate(x, 0, 0).applyMatrix4(m));
        else { for (const z of [-0.55, 0.55]) cyl(0.33, 0.04, x, 0, z, DARK_PART); box(0.04, 0.05, 1.1, x, 0.55, 0, K.cars[i % K.cars.length]); box(0.04, 0.5, 0.04, x, 0.4, -0.2, K.cars[i % K.cars.length]); }
      }
    }
    else if (p.type === "bikes") { for (let i = 0; i < 4; i++) if (i !== freeSlot(p, 4)) for (const [key, list] of bikeParts()) { if (key === "rider" || key === "skin") continue; for (const g of list) b.geo(key === "paint" ? K.cars[(i + 2) % K.cars.length] : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.rotateY(Math.PI / 2).translate(-1.275 + i * 0.85, 0, 0).applyMatrix4(m)); } }
    else if (p.type === "fountain") { box(1.9, 0.55, 5.6, 0, 0, 0, dark ? 0x1c1f24 : 0x3c4046); box(1.6, 0.45, 5.2, 0, 0.55, 0, K.hedge); cyl(0.14, 1.5, 0, 0.55, -1.6, K.trunk, 0.1); ball(1.1, 0, 2.55, -1.6, K.tree); ball(0.8, 0.35, 1.85, -0.6, K.tree); cyl(0.55, 0.5, 0, 0.55, 1.9, K.white); cyl(0.46, 0.04, 0, 1.05, 1.9, K.glass); cyl(0.07, 0.5, 0, 1.05, 1.9, K.white, 0.03); }
    else if (p.type === "shrine") { box(1.5, 0.45, 1.5, 0, 0, 0, K.walk); cyl(0.16, 0.9, 0, 0.45, 0, K.white, 0.12); box(1.1, 0.1, 1.1, 0, 1.35, 0, K.white); box(0.7, 0.45, 0.7, 0, 1.45, 0, K.white); box(1.2, 0.12, 1.2, 0, 1.9, 0, K.roofGrey); box(0.7, 0.2, 0.7, 0, 2.02, 0, K.roofGrey); box(0.25, 0.2, 0.25, 0, 2.22, 0, K.roofGrey); }
    else if (p.type === "ramp") { box(4.4, 0.16, 1.3, 0, 0, 0, K.walk); for (const z of [-0.7, 0.7]) { box(4.4, 0.08, 0.06, 0, 0.8, z, K.pole); for (const x of [-2.1, 0, 2.1]) box(0.06, 0.62, 0.06, x, 0.2, z, K.pole); } }
    else if (p.type === "transformer") { for (const z of [-1.1, 1.1]) cyl(0.2, 8, 0, 0, z, K.pole, 0.15); box(0.3, 0.2, 2.6, 0, 4.85, 0, K.pole); box(1.2, 1.5, 1.4, 0, 5.05, 0, K.walk); box(0.3, 0.16, 2.6, 0, 7.25, 0, K.pole); }
    else if (p.type === "paved") box(w, 0.05, d, 0, -0.04, 0, dark ? 0x5a4636 : 0xb98a62, true);
    else if (p.type === "pole") { cyl(0.2, 9, 0, 0, 0, K.pole, 0.14); box(2.3, 0.14, 0.14, 0, 8.15, 0, K.pole); box(1.5, 0.12, 0.12, 0, 7.25, 0, K.pole); box(0.5, 0.12, 0.25, 1.5, 6.75, 0, dark ? LAMP : K.white); lightAt(1.6, 6.6, 0, 9); poleTops.push(new THREE.Vector3(p.x, 8.05 * sy, p.z)); }
    else if (p.type === "hospsign") {
      box(6.5, 1.7, 0.1, 0, 1.7, 0, K.pole); for (const x of [-2.4, 2.4]) cyl(0.1, 1.7, x, 0, 0, K.pole); lightAt(0, 0, 1.2, 4); lightAt(0, 0, -1.2, 4);
      const sm = new THREE.MeshLambertMaterial({ map: signTex(), color: K.tint }); sm.userData.base = 1; part.mats.push(sm as Mat);
      for (const [z, ry] of [[0.06, 0], [-0.06, Math.PI]] as const) part.group.add(new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6).rotateY(ry).translate(0, 2.55, z).applyMatrix4(m), sm));
    }
    else if (p.type === "ambulance") { const AC: Record<string, number> = { paint: dark ? 0xb9bcc2 : 0xf6f7f8, glass: K.glass, lamp: LAMP, tail: TAIL, hub: K.mark, stripe: 0xe2452a, stripe2: 0xd8e23a, cross: 0xd42a2a, blue: 0x2f7fd6, red: 0xe0342c }; for (const [key, list] of ambulanceParts()) for (const g of list) b.geo(AC[key] ?? DARK_PART, g.rotateY(Math.PI / 2).applyMatrix4(m)); }
    else if (p.type === "mustang") { for (const [key, list] of mustangParts()) for (const g of list) b.geo(key === "paint" ? (dark ? 0x7a1f24 : 0xc8232c) : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.rotateY(Math.PI / 2).applyMatrix4(m)); }
    else if (p.type === "dog") {
      // สุนัขประจำตึก (campus-models campusAnimated) — ยังโหลดไม่เสร็จ = ก้อนสีดำรูปตัวนอนหมอบ
      const an = campusAnimated("dog", def.w);
      if (an) { an.obj.applyMatrix4(m); an.obj.userData.hide = "people"; part.group.add(an.obj); for (const mt of an.mats) if (!part.mats.includes(mt as Mat)) part.mats.push(mt as Mat); dogs.push({ ...an, id: p.id }); }
      else { box(w * 0.75, 0.32, d * 0.75, -w * 0.05, 0, 0, dark ? 0x141314 : 0x1e1c1c); ball(0.14, w * 0.36, 0.2, 0, dark ? 0x141314 : 0x1e1c1c); }
    }
    else if (DECOR_FILES[p.type]) {
      // ของตกแต่งคมชัด (campus-models.ts DECOR_FILES): รถ supercar มอเตอร์ไซค์ แบบบ้าน — ยังโหลดไม่เสร็จ = รูปทรงสำรอง
      const dc = campusDecor(p.type, def.w);
      if (dc) { dc.obj.applyMatrix4(m); part.group.add(dc.obj); for (const mt of dc.mats) if (!part.mats.includes(mt as Mat)) part.mats.push(mt as Mat); }
      else if (p.type.startsWith("sc-")) { const paint = dark ? 0x6a6d72 : 0xc9ccd1; for (const [key, list] of VEHICLE.car()) for (const g of list) b.geo(key === "paint" ? paint : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.rotateY(Math.PI / 2).applyMatrix4(m)); }
      else if (p.type.startsWith("mt-")) { box(w * 0.9, 0.55, 0.3, 0, 0.25, 0, DARK_PART); box(w * 0.4, 0.15, 0.32, -w * 0.1, 0.8, 0, K.roofGrey); }
      else { box(w, def.h * 0.62, d, 0, 0, 0, K.wall); box(w + 0.4, 0.3, d + 0.4, 0, def.h * 0.62, 0, K.roofGrey); }
    }
    else if (p.type === "panamera") { const paint = COMPANY_CARS.panamera.paint[dark ? 1 : 0]; for (const [key, list] of VEHICLE.car()) for (const g of list) b.geo(key === "paint" ? paint : key === "glass" ? K.glass : key === "lamp" ? LAMP : key === "tail" ? TAIL : key === "hub" ? K.mark : DARK_PART, g.rotateY(Math.PI / 2).applyMatrix4(m)); }
    else if (p.type === "guard") {
      // ป้อมยาม (รูปถ่ายผู้ใช้ 2569-10-14): ตัวป้อมขาวมุมหนึ่งโค้งมน แถบทองแนวตั้ง ตั้งบนฐานกระเบื้องเทา · หลังคาแบนยื่นกว้างกว่าตัวป้อม ขอบบนขาว ขอบล่างและฝ้าสีทอง
      const gold = dark ? 0x8a6d3a : 0xd1a95f;
      lightAt(0, 0, 2.0, 3.5); box(2.6, 0.3, 2.6, 0, 0, 0, K.walk);
      box(2.2, 2.3, 1.4, 0, 0.3, -0.4, K.white); box(1.4, 2.3, 0.8, -0.4, 0.3, 0.7, K.white); cyl(0.8, 2.3, 0.3, 0.3, 0.3, K.white);
      for (const x of [-1.04, -0.02]) box(0.2, 2.3, 0.04, x, 0.3, 1.12, gold);
      box(0.04, 2.3, 0.2, -1.12, 0.3, 1.0, gold);
      box(0.9, 1.0, 0.05, -0.53, 1.25, 1.12, K.glass); box(0.05, 1.0, 1.0, -1.12, 1.25, 0.2, K.glass);
      box(3.4, 0.3, 3.4, 0, 2.6, 0, gold); box(3.4, 0.36, 3.4, 0, 2.9, 0, K.white);
    }
    else if (p.type === "gate") { cyl(0.14, 1.1, -2.4, 0, 0, K.pole); for (let i = 0; i < 7; i++) box(0.7, 0.12, 0.12, -2.0 + i * 0.7, 1.0, 0, i % 2 ? K.white : K.roofRed); }
    else if (p.type === "lamp") { lightAt(1.6, 6.5, 0, 8); cyl(0.16, 7, 0, 0, 0, K.pole, 0.11); box(1.8, 0.12, 0.12, 0.8, 6.8, 0, K.pole); box(0.6, 0.14, 0.3, 1.6, 6.66, 0, dark ? LAMP : K.white); }
    else if (p.type === "parklamp") { lightAt(0, 6.4, 0, 11); cyl(0.1, 6.5, 0, 0, 0, K.pole, 0.07); box(1.6, 0.1, 0.3, 0, 6.5, 0, dark ? LAMP : K.white); }
    else if (p.type === "spotlight") { lightAt(0, 7.5, 0.8, 10); cyl(0.14, 8, 0, 0, 0, K.pole, 0.1); box(1.8, 0.12, 0.12, 0, 7.95, 0, K.pole); for (const x of [-0.7, 0, 0.7]) { box(0.5, 0.42, 0.34, x, 7.5, 0.2, dark ? LAMP : K.white); box(0.54, 0.1, 0.38, x, 7.92, 0.2, K.pole); } }
    else if (p.type === "solar") { lightAt(0, 4.3, 0.4, 7); cyl(0.09, 4.5, 0, 0, 0, K.pole, 0.07); box(1.3, 0.05, 0.9, 0, 4.55, -0.1, K.glass); box(1.3, 0.05, 0.9, 0, 4.6, 0.05, K.glass); box(1.34, 0.05, 0.04, 0, 4.64, 0.45, K.pole); box(0.5, 0.12, 0.28, 0, 4.2, 0.35, dark ? LAMP : K.white); box(0.3, 0.42, 0.2, 0, 3.0, 0.15, K.white); }
    else if (p.type === "bollard") { lightAt(0, 0.85, 0, 2.6); cyl(0.12, 0.8, 0, 0, 0, K.pole, 0.1); box(0.3, 0.1, 0.3, 0, 0.8, 0, dark ? LAMP : K.white); }
    else if (p.type === "cctv") { cyl(0.09, 4.5, 0, 0, 0, K.pole, 0.07); box(0.12, 0.1, 0.5, 0, 4.25, 0.25, K.pole); box(0.24, 0.22, 0.6, 0, 4.4, 0.55, K.white); box(0.17, 0.15, 0.05, 0, 4.43, 0.86, K.glass); box(0.3, 0.04, 0.66, 0, 4.62, 0.55, K.roofGrey); }
    else if (p.type === "meshfence") {
      // รั้วตาข่ายเหล็กชุบบนฐานปูนขาว มีค้ำยันปูนลาดเอียงด้านใน (+z ของชิ้น) ทุก ~2.5 ม. (รูปถ่ายผู้ใช้ 2569-10-14)
      const st = dark ? 0x70777f : 0xaab0b6, n = Math.max(1, Math.round(w / 2.5)), step = w / n;
      // ค้ำยันปูนทรงลาด (รูปถ่าย 902646 · ผู้ใช้ยืนยัน 2569-10-15 ว่าเป็นฐานรั้ว): สูง 0.5 ม. ชิดฐานรั้ว ลาดลงถึงพื้นที่ระยะ 0.95 ม. กว้าง 0.5 ม.
      const buttress = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0.14, 0), new THREE.Vector2(1.09, 0), new THREE.Vector2(0.14, 0.5)]), { depth: 0.5, bevelEnabled: false }).rotateY(-Math.PI / 2);
      box(w, 0.5, 0.28, 0, 0, 0, K.wall); for (const y of [0.62, 1.2, 1.78, 2.0]) box(w, 0.03, 0.03, 0, y, 0, st);
      for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.2) box(0.02, 1.52, 0.02, x, 0.5, 0, st);
      for (let i = 0; i <= n; i++) { const x = -w / 2 + i * step; box(0.07, 1.65, 0.07, x, 0.5, 0, st); if (i < n) b.geo(K.wall, buttress.clone().translate(x + step / 2 + 0.25, 0, 0).applyMatrix4(m)); }
    }
    else if (p.type === "covidbooth") {
      // ตู้ตรวจโควิดเคลื่อนที่: ตู้ขาวบนล้อ ประตูด้านหน้า (+z) มีฝาครอบช่องลมและกล่องควบคุม ท่อร้อยสายกับปลั๊กฟ้าด้านข้าง
      box(1.5, 2.05, 1.0, 0, 0.12, 0, K.white); for (const x of [-0.6, 0.6]) for (const z of [-0.38, 0.38]) cyl(0.06, 0.12, x, 0, z, K.pole);
      box(0.72, 1.7, 0.03, 0.3, 0.2, 0.51, dark ? 0x7d838c : 0xe4e6e3); box(0.4, 0.36, 0.14, 0.3, 1.72, 0.56, K.white); box(0.2, 0.26, 0.08, -0.45, 1.05, 0.54, dark ? 0x8a7a45 : 0xd9c98a);
      box(0.03, 1.0, 0.03, 0.76, 0.75, 0.2, K.white); box(0.07, 0.12, 0.07, 0.78, 0.7, 0.2, 0x2f7fd6);
    }
    else if (p.type === "woodshed") { const wd = dark ? 0x5a3327 : 0x9a4f3a; box(w, 2.3, d, 0, 0, 0, wd); box(w + 0.4, 0.1, d + 0.4, 0, 2.3, 0, K.roofGrey); box(0.8, 1.9, 0.05, 0, 0, d / 2 + 0.01, K.white); for (let x = -w / 2 + 0.4; x < w / 2; x += 0.4) box(0.03, 2.3, 0.02, x, 0, d / 2 + 0.005, dark ? 0x40241c : 0x7a3c2c); }
    else if (p.type === "slope") {
      // ทางลาดเทปูนเรียบ ไม่มีราว (ผู้ใช้แจ้ง 2569-10-14): ลิ่มสูงด้าน −x ลาดลงถึงพื้นด้าน +x
      const hh = def.h, g = new THREE.BoxGeometry(w, hh, d).translate(0, hh / 2, 0), pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) > hh / 2 && pos.getX(i) > 0) pos.setY(i, 0.02);
      g.computeVertexNormals(); b.geo(K.walk, g.applyMatrix4(m));
    }
    else if (p.type === "mini") {
      // Mini Cooper SE (รูปทรงสำรองเมื่อโหลดไฟล์ .glb ไม่ได้): ตัวถังขาว หลังคาดำ หน้ารถหันไปทาง +x ของชิ้น
      const paint = COMPANY_CARS.mini.paint[dark ? 1 : 0];
      box(3.8, 0.55, 1.7, 0, 0.28, 0, paint); box(2.1, 0.5, 1.56, -0.25, 0.83, 0, K.glass); box(2.2, 0.08, 1.62, -0.25, 1.33, 0, COMPANY_PART.roof[dark ? 1 : 0]);
      for (const x of [-1.3, 0.78]) box(0.08, 0.5, 1.6, x, 0.83, 0, paint); box(0.9, 0.1, 1.66, 1.4, 0.83, 0, paint);
      for (const x of [-1.25, 1.25]) for (const z of [-0.82, 0.82]) { box(0.6, 0.6, 0.16, x, 0, z, DARK_PART); box(0.3, 0.3, 0.17, x, 0.15, z, K.mark); }
      for (const z of [-0.6, 0.6]) { box(0.06, 0.2, 0.26, 1.9, 0.5, z, LAMP); box(0.06, 0.2, 0.2, -1.9, 0.5, z, TAIL); }
    }
    // รถตู้และมินิบัสของบริษัท (รูปทรงสำรองเมื่อโหลดไฟล์ .glb ไม่ได้): รถตู้ใช้ตัวปั้นรถตู้ทั่วไป · มินิบัสขยายตัวปั้นรถตู้ตามความยาว
    else if (p.type === "ventury" || p.type === "coaster") { const sz = p.type === "coaster" ? new THREE.Matrix4().makeScale(1.25, 1.2, 1.45) : new THREE.Matrix4(); for (const [key, list] of vanParts()) for (const g of list) b.geo(companyTone(p.type, key, dark, K.glass, K.mark), g.applyMatrix4(sz).rotateY(Math.PI / 2).applyMatrix4(m)); }
    else if (p.type === "hilux") { for (const [key, list] of pickupParts()) for (const g of list) b.geo(companyTone("hilux", key, dark, K.glass, K.mark), g.rotateY(Math.PI / 2).applyMatrix4(m)); }
    else if (p.type === "xenon") { for (const [key, list] of xenonParts()) for (const g of list) b.geo(companyTone("xenon", key, dark, K.glass, K.mark), g.rotateY(Math.PI / 2).applyMatrix4(m)); }
    else if (p.type === "chr") {
      // Toyota C-HR (รูปทรงสำรองเมื่อโหลดไฟล์ .glb ไม่ได้): ตัวถังขาวมุก หลังคาดำ ชายล่างดำ หน้ารถหันไปทาง +x ของชิ้น
      const [paint, roof] = [COMPANY_CARS.chr.paint[dark ? 1 : 0], COMPANY_CARS.chr.roof[dark ? 1 : 0]];
      box(4.3, 0.22, 1.98, 0, 0.22, 0, DARK_PART); box(4.3, 0.5, 2, 0, 0.42, 0, paint); box(2.3, 0.44, 1.7, -0.3, 0.92, 0, K.glass); box(2.2, 0.1, 1.74, -0.35, 1.36, 0, roof);
      for (const x of [-1.38, 1.26]) for (const z of [-0.88, 0.88]) { box(0.68, 0.68, 0.2, x, 0, z, DARK_PART); box(0.36, 0.36, 0.21, x, 0.16, z, COMPANY_PART.rim[dark ? 1 : 0]); }
      for (const z of [-0.65, 0.65]) { box(0.06, 0.14, 0.4, 2.15, 0.66, z, LAMP); box(0.06, 0.16, 0.36, -2.15, 0.72, z, TAIL); }
    }
    else if (p.type === "forest") forest();
    else if (p.type === "swamp") {
      // บึงน้ำข้างอาคาร 115 (รูปถ่ายผู้ใช้ 2569-10-15): ผิวน้ำมีแหนเขียวสดคลุมเป็นหย่อม กอกกสูง หญ้าแห้งสีฟางเป็นกอ ต้นไม้ขึ้นตามตลิ่งไม่กี่ต้น
      // ผิวน้ำเป็นวัสดุ PBR ของมันเอง (swampWater — ไม่ผ่าน batch): แหนด้าน น้ำโล่งเงาและกระเพื่อม → Ultra สะท้อนท้องฟ้าเองผ่าน scene.environment
      let sd = (p.id * 2246822519 + 4441) >>> 0; const rnd = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
      const C = dark ? { bank: 0x1d2a18, mud: 0x2a2418, reed: [0x23401f, 0x2c4a22, 0x31461d], dry: [0x5a4f33, 0x4d4430], head: 0x3a2a1c, leaf: [0x1a4a2e, 0x21542c, 0x2c5a26], bark: 0x3e3226 }
        : { bank: 0x6f8f4f, mud: 0x7a6a48, reed: [0x4f8a3a, 0x63973f, 0x76a24a], dry: [0xc2ac74, 0xb39b62, 0xd2bd86], head: 0x6b4a2c, leaf: [0x2f8a52, 0x3e9a48, 0x2a7444], bark: 0x6e5238 };
      box(w, 0.06, d, 0, -0.04, 0, C.bank, true);
      const inset = Math.min(2.2, Math.min(w, d) * 0.12), ww = w - inset * 2, wd = d - inset * 2;
      if (ww > 1 && wd > 1) { const wm = swampWater(ww, wd, p.id, dark); wm.position.y = 0.025; wm.updateMatrix(); wm.applyMatrix4(m); part.group.add(wm); part.mats.push(wm.material as Mat); waters.push(wm.material as THREE.MeshStandardMaterial); }
      // กอกก: ใบเรียวยาวเอนต่างทิศ บางกอมีหัวธูปฤาษีสีน้ำตาล · หญ้าแห้ง: กอเตี้ยกว่า ใบหนาแน่น สีฟาง
      const blade = (x: number, z: number, h: number, lean: number, ang: number, wid: number, color: number) => {
        const tip = new THREE.Vector3(x + Math.sin(ang) * lean, h, z + Math.cos(ang) * lean), px = Math.cos(ang) * wid, pz = -Math.sin(ang) * wid;
        const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([x - px, 0, z - pz, x + px, 0, z + pz, tip.x, tip.y, tip.z, x + px, 0, z + pz, x - px, 0, z - pz, tip.x, tip.y, tip.z], 3)).setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1, 1, 0, 0, 0, 0.5, 1], 2)); g.computeVertexNormals();
        b.geo(color, g.applyMatrix4(m));
      };
      const clump = (x: number, z: number, dry: boolean) => {
        const n = dry ? 18 : 14, hh = dry ? 0.7 + rnd() * 0.6 : 1.5 + rnd() * 1.2, col = dry ? C.dry[Math.floor(rnd() * C.dry.length)] : C.reed[Math.floor(rnd() * C.reed.length)];
        for (let i = 0; i < n; i++) { const a = rnd() * 6.28, r = rnd() * (dry ? 0.7 : 0.45); blade(x + Math.cos(a) * r, z + Math.sin(a) * r, hh * (0.7 + rnd() * 0.4), (dry ? 0.35 : 0.25) * hh * rnd(), rnd() * 6.28, dry ? 0.05 : 0.035, col); }
        if (!dry && rnd() < 0.35) for (let k = 0; k < 2; k++) { const hx = x + (rnd() - 0.5) * 0.3, hz = z + (rnd() - 0.5) * 0.3, top = hh * 1.05; cyl(0.012, top, hx, 0, hz, C.reed[0]); cyl(0.045, 0.22, hx, top - 0.3, hz, C.head); }
      };
      // ริมบึง: กอกกและหญ้าแห้งถี่ตามตลิ่ง · กลางน้ำ: กอกกเป็นแพ ๆ (ตามรูป) · ตลิ่ง: หย่อมโคลน
      const per = 2 * (ww + wd), nEdge = Math.round(per / 0.6);
      for (let i = 0; i < nEdge; i++) {
        let t = (i / nEdge) * per + rnd() * 0.6, x: number, z: number;
        if (t < ww) { x = -ww / 2 + t; z = -wd / 2; } else if ((t -= ww) < wd) { x = ww / 2; z = -wd / 2 + t; } else if ((t -= wd) < ww) { x = ww / 2 - t; z = wd / 2; } else { t -= ww; x = -ww / 2; z = wd / 2 - t; }
        x += (rnd() - 0.5) * 1.6; z += (rnd() - 0.5) * 1.6; clump(x, z, rnd() < 0.4);
      }
      for (let i = 0, n = Math.round((ww * wd) / 22); i < n; i++) { const cx = (rnd() - 0.5) * ww * 0.85, cz = (rnd() - 0.5) * wd * 0.85, k = 5 + Math.floor(rnd() * 8), dryPatch = rnd() < 0.35; for (let j = 0; j < k; j++) clump(cx + (rnd() - 0.5) * 3, cz + (rnd() - 0.5) * 3, dryPatch ? rnd() < 0.85 : rnd() < 0.2); }
      for (let i = 0, n = Math.round(per / 6); i < n; i++) b.geo(C.mud, new THREE.CircleGeometry(0.6 + rnd() * 1.1, 10).rotateX(-Math.PI / 2).translate((rnd() - 0.5) * (w - 1.5), 0.012 + i * 0.0004, (rnd() < 0.5 ? -1 : 1) * (d / 2 - 0.9)).applyMatrix4(m), true);
      // ต้นไม้ประปรายบนตลิ่ง (3–6 ต้น) — Ultra เป็นภาพหลายมุม/ต้นจริงแบบไม้ป่า
      const TREES = ["tree0", "tree1", "tree2", "forest/tree_fat", "forest/tree_tall"];
      for (let i = 0, n = 3 + Math.floor(rnd() * 4); i < n; i++) {
        const side = Math.floor(rnd() * 4), u = rnd() - 0.5, x = side < 2 ? u * (w - 2) : (side === 2 ? -1 : 1) * (w / 2 - 1.1), z = side < 2 ? (side === 0 ? -1 : 1) * (d / 2 - 1.1) : u * (d - 2);
        const hgt = 5 + rnd() * 5, spin = rnd() * 6.28, leaf = C.leaf[Math.floor(rnd() * C.leaf.length)], key = TREES[Math.floor(rnd() * TREES.length)], parts = campusModel(key, { height: hgt });
        b.layer("tree", true); { const v = new THREE.Vector3(x, 0, z).applyMatrix4(m); (part.trees ??= []).push({ x: v.x, z: v.z, h: hgt, spin, kind: "forest" }); }
        if (parts) for (const { mat, geo } of parts) b.geo(mat === "woodBark" ? C.bark : leaf, geo.rotateY(spin).translate(x, 0, z).applyMatrix4(m));
        else { cyl((0.22 * hgt) / 6, hgt * 0.45, x, 0, z, C.bark, (0.16 * hgt) / 6); ball(hgt * 0.32, x, hgt * 0.68, z, leaf); }
        b.layer("tree");
      }
    }
    else if (p.type === "wild") {
      // ที่ดินรกร้าง (รูปถ่ายผู้ใช้ 2569-10-14): พื้นหญ้ารก พงหญ้าสูง ไม้พุ่ม และไม้ต้นเล็กขึ้นกระจาย — ตำแหน่งสุ่มแบบคงที่ตามรหัสของชิ้น
      let sd = (p.id * 2654435761 + 12345) >>> 0; const rnd = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
      box(w, 0.06, d, 0, -0.04, 0, dark ? 0x16301f : 0x8fb77c, true);
      const n = Math.min(240, Math.round((w * d) / 7));
      for (let i = 0; i < n; i++) {
        const x = (rnd() - 0.5) * (w - 1.6), z = (rnd() - 0.5) * (d - 1.6), k = rnd(), s = 0.7 + rnd() * 0.7;
        if (k < 0.5) cyl(0.5 * s, 1.5 * s + 0.6, x, 0, z, dark ? 0x2a5a34 : 0x7fae5e, 0.12);                       // กอหญ้าสูง
        else if (k < 0.85) ball(0.9 * s, x, 0.55 * s, z, K.hedge);                                                  // ไม้พุ่ม
        else { cyl(0.09, 1.6 * s, x, 0, z, K.trunk); ball(1.25 * s, x, 1.6 * s + 0.8 * s, z, K.tree); }              // ไม้ต้นเล็ก
      }
    }
    else if (p.type === "bins") {
      // ถังขยะล้อลาก 4 ใบเรียงกันริมซอย (รูปถ่ายผู้ใช้ 2569-10-14): เหลือง เทา เขียว เหลือง
      [dark ? 0x8a7420 : 0xe8b820, dark ? 0x4a4f55 : 0x7b8086, dark ? 0x1d4a2c : 0x2f7a43, dark ? 0x8a7420 : 0xe8b820].forEach((c, i) => { const x = -1.05 + i * 0.7; box(0.56, 0.9, 0.66, x, 0.08, 0, c); box(0.62, 0.08, 0.74, x, 0.98, 0, c); for (const dx of [-0.2, 0.2]) box(0.06, 0.16, 0.16, x + dx, 0, -0.3, DARK_PART); });
    }
    else if (p.type === "sgate") { const st = dark ? 0x7b828b : 0xc6ccd3; box(w, 0.06, 0.1, 0, -0.02, 0, K.pole); for (const y of [0.18, 1.62]) box(w, 0.07, 0.07, 0, y, 0, st); box(w, 0.05, 0.05, 0, 0.95, 0, st); for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.16) box(0.035, 1.5, 0.035, x, 0.18, 0, st); for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) box(0.08, 0.16, 0.2, x, 0.02, 0, K.pole); }
    else if (p.type === "wicket") {
      // ประตูรั้วบานเลื่อนเล็ก (ผู้ใช้แก้ 2569-10-14 เดิมเป็นบานเปิดอ้า): เสาสองต้นที่ x = ±0.6 · บานเลื่อนซ้าย-ขวาตามแนวรั้ว วิ่งบนรางพื้นด้านหน้าแนวเสา (+z)
      // รางยาวไปทาง -x ให้บานเลื่อนเก็บได้ · ตัวบานแยกเป็นกลุ่มของตัวเอง (ไม่รวมเข้า batch) ปิดอยู่ตรงช่อง แล้วเลื่อนเปิดเมื่อพนักงานเดินมาถึง (gates ท้ายฟังก์ชัน)
      const st = dark ? 0x7b828b : 0xc6ccd3, zr = 0.14;
      for (const x of [-0.6, 0.6]) box(0.08, 1.7, 0.08, x, 0, 0, st);
      box(2.5, 0.04, 0.06, -0.6, -0.02, zr, K.pole); box(0.06, 1.7, 0.06, -1.85, 0, zr + 0.08, st);           // รางพื้น · เสากันบานหลุดปลายราง
      const lg = new Map<number, THREE.BufferGeometry[]>(), lb = (bw: number, bh: number, bd: number, x: number, y0: number, z: number, c: number) => { const g = new THREE.BoxGeometry(bw, bh, bd).translate(x, y0 + bh / 2, z).toNonIndexed(); const l = lg.get(c); if (l) l.push(g); else lg.set(c, [g]); };
      lb(1.16, 0.06, 0.05, 0, 0.12, zr, st); lb(1.16, 0.06, 0.05, 0, 1.56, zr, st);                                  // คานล่าง คานบนของบาน
      for (let x = -0.56; x <= 0.57; x += 0.14) lb(0.03, 1.4, 0.03, x, 0.16, zr, st);                                // ซี่บาน
      for (const x of [-0.45, 0.45]) lb(0.1, 0.1, 0.08, x, 0.02, zr, K.pole);                                        // ล้อบนราง
      lb(0.04, 0.16, 0.08, 0.56, 0.85, zr + 0.06, K.pole);                                                           // มือจับ
      const slide = new THREE.Group(), holder = new THREE.Group();
      for (const [c, list] of lg) { const mat = new THREE.MeshLambertMaterial({ color: c }); mat.userData.base = 1; part.mats.push(mat as Mat); const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = true; mesh.receiveShadow = true; slide.add(mesh); list.forEach((g) => g.dispose()); }
      holder.add(slide); holder.applyMatrix4(m); part.group.add(holder); gates.push({ holder, slide, open: 0 });
    }
    else if (p.type === "bench") {
      // ม้านั่งสวน: ไม้ระแนงที่นั่งสามแผ่น พนักพิงสองแผ่น ขาเหล็กหล่อสองข้าง — ยาวตามแกน x ของชิ้น นั่งหันไปทาง +z
      const wd = dark ? 0x5a4332 : 0x9a6b45, leg = dark ? 0x2a2e33 : 0x3d4248;
      for (const z of [-0.16, 0, 0.16]) box(w, 0.04, 0.13, 0, 0.42, z, wd);
      for (const y of [0.55, 0.72]) box(w, 0.11, 0.035, 0, y, -0.25, wd);
      for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) { box(0.05, 0.42, 0.5, x, 0, 0, leg); box(0.05, 0.42, 0.05, x, 0.42, -0.24, leg); }
    }
    else if (p.type === "golfcart") {
      // รถกอล์ฟสองแถว (รูปอาคาร 123): ตัวถังขาว หลังคาขาวบนเสาสี่ต้น เบาะสีแทนสองแถว (แถวหลังหันหลัง) ล้อดำ ไฟท้ายแดง — หน้ารถหัน +x
      const wh = dark ? 0x8f949b : 0xf2f2ef, seat = dark ? 0x5e4a36 : 0xb98a62;
      box(2.7, 0.35, 1.2, 0, 0.25, 0, wh); box(0.55, 0.45, 1.2, 1.1, 0.55, 0, wh);
      box(2.6, 0.05, 1.25, -0.05, 1.82, 0, wh); for (const x of [-1.2, 1.05]) for (const z of [-0.55, 0.55]) box(0.05, 1.25, 0.05, x, 0.6, z, K.pole);
      box(0.55, 0.12, 1.1, 0.25, 0.75, 0, seat); box(0.12, 0.5, 1.1, 0.0, 0.85, 0, seat); box(0.55, 0.12, 1.1, -0.55, 0.75, 0, seat); box(0.12, 0.5, 1.1, -0.3, 0.85, 0, seat);
      box(0.08, 0.45, 0.05, 0.95, 0.8, -0.35, K.pole);
      for (const x of [-0.95, 0.95]) for (const z of [-0.6, 0.6]) cyl(0.24, 0.16, x, 0.0, z, DARK_PART);
      box(0.04, 0.12, 0.12, -1.36, 0.45, -0.45, TAIL); box(0.04, 0.12, 0.12, -1.36, 0.45, 0.45, TAIL);
    }
    else if (p.type === "gardenset") {
      // โต๊ะหินอ่อนสี่เหลี่ยมขาเดียว ม้านั่งหินสองตัว และร่มสนามแบบแขวน (เสาอยู่ข้างโต๊ะ) — ซอกทางเดินด้านเหนือของอาคาร 123
      const st = dark ? 0x8d8a84 : 0xe6e2da, um = dark ? 0x3a3d2e : 0x6b6f52;
      box(0.35, 0.68, 0.35, 0, 0, 0, st); box(1.0, 0.07, 0.9, 0, 0.68, 0, st);
      for (const z of [-0.72, 0.72]) { box(1.0, 0.06, 0.32, 0, 0.42, z, st); box(0.22, 0.42, 0.22, 0, 0, z, st); }
      cyl(0.04, 2.55, -0.75, 0, 0, K.pole); box(0.9, 0.04, 0.04, -0.3, 2.55, 0, K.pole);
      b.geo(um, new THREE.ConeGeometry(1.35, 0.4, 4).rotateY(Math.PI / 4).translate(0.1, 2.5, 0).applyMatrix4(m));
    }
    else if (p.type === "stools") {
      // กองเก้าอี้พลาสติกซ้อนสูงเรียงตามความยาว: ขาว แดงขาว น้ำเงิน เทา สลับ (โรงจอดของอาคาร 123)
      const cols = dark ? [0x9a9a96, 0x7a2a28, 0x22397a, 0x6c7076] : [0xf2f2ee, 0xd23a32, 0x2c4fbf, 0xa9adb3], n = Math.max(1, Math.floor(w / 0.55));
      for (let i = 0; i < n; i++) { const x = -w / 2 + 0.275 + i * (w / n), hh = 1.1 + ((p.id * 7 + i * 3) % 5) * 0.16, c = cols[(i + p.id) % cols.length]; cyl(0.26, hh, x, 0, 0, c, 0.19); if (c === cols[1]) for (let y = 0.2; y < hh; y += 0.32) box(0.5, 0.07, 0.5, x, y, 0, cols[0]); }
    }
    else if (p.type === "foambox") {
      // กล่องโฟมขาวซ้อน 3 ชั้นเรียงตามความยาว (โรงจอดของอาคาร 123)
      const fw = dark ? 0xa3a6aa : 0xf6f6f2, n = Math.max(1, Math.round(w / 0.62));
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) box(w / n - 0.04, 0.4, 0.6, -w / 2 + (i + 0.5) * (w / n), j * 0.42, 0, fw);
    }
    else if (p.type === "signpost") {
      // ป้ายบอกทาง: เสาเหล็กกลาง แผ่นป้ายเขียวขอบขาวหันสองด้าน (ไม่มีตัวอักษร)
      const sg = dark ? 0x1f5a44 : 0x2f7f63;
      cyl(0.05, def.h, 0, 0, 0, K.pole); box(w + 0.06, 0.62, 0.06, 0, def.h - 0.95, 0, K.white); box(w, 0.54, 0.08, 0, def.h - 0.91, 0, sg);
    }
    else if (p.type === "hydrant") {
      // หัวดับเพลิงริมทาง: ตัวแดง ฝาบนโค้ง หัวต่อสายสองข้าง ฐานปูน
      const rd = dark ? 0x7a1f24 : 0xc8232c;
      box(0.42, 0.06, 0.42, 0, 0, 0, K.walk); cyl(0.12, 0.55, 0, 0.06, 0, rd); ball(0.13, 0, 0.62, 0, rd); cyl(0.05, 0.08, 0, 0.72, 0, rd);
      for (const s of [-1, 1]) box(0.12, 0.08, 0.08, s * 0.16, 0.42, 0, rd);
    }
    else if (p.type === "flag") { cyl(0.5, 0.3, 0, 0, 0, K.walk); cyl(0.07, 8.6, 0, 0.3, 0, K.pole, 0.05); box(1.3, 0.8, 0.04, 0.7, 7.9, 0, K.roofRed); }
    // กล่องรับการกด: ของที่ตั้งบนพื้นสูงอย่างน้อย 1.2 ม. ให้กดติดง่าย · พื้นราบบางเท่าตัวจริง ไม่งั้นกล่องของพื้นจะกลืนของเตี้ยที่วางอยู่บนมัน (รถสปอร์ตสูง 1.1 ม. เคยกดไม่ติดเลย)
    const hh = isCampusGround(p.type) ? Math.max(def.h, 0.12) : Math.max(def.h * sy, 1.2), hit = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.8), hh, Math.max(d, 0.8)), hitMat);
    hit.position.set(0, hh / 2, 0); hit.applyMatrix4(m); hit.visible = false; hit.userData.campus = p.id; part.group.add(hit);
    // ชิ้นที่ล็อกไม่รับการกดในฉาก (เลือกได้จากรายการเท่านั้น) — กล่องยังอยู่ในกลุ่มให้ถูกเก็บกวาดพร้อมกัน
    if (!p.locked) part.hits.push(hit);
  }
  if (pools.length) {
    // วงแสง: แผ่นราบลายไล่จางจากกลาง ผสมแบบบวกสี · ดวงไฟ: ทรงกลมเรือง
    const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g2 = cv.getContext("2d")!, gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.45, "rgba(255,255,255,.42)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
    const pm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), color: 0xffdc96, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }); pm.userData.base = 0.6; part.mats.push(pm as Mat);
    const pg = pools.map(([x, z, r], i) => new THREE.PlaneGeometry(2 * r, 2 * r).rotateX(-Math.PI / 2).translate(x, -0.2 + i * 0.0006, z)), pmesh = new THREE.Mesh(mergeGeometries(pg), pm); pmesh.renderOrder = 2; part.group.add(pmesh); pg.forEach((x) => x.dispose());
    if (glows.length) { const gm = new THREE.MeshBasicMaterial({ color: 0xfff0c0 }); gm.userData.base = 1; part.mats.push(gm as Mat); const gg = glows.map((v) => new THREE.SphereGeometry(0.34, 10, 8).translate(v.x, v.y, v.z)), gmesh = new THREE.Mesh(mergeGeometries(gg), gm); gg.forEach((x) => x.dispose());
      // ดวงไฟ [x, y, z, รัศมีวงแสง] — Extreme กลางคืนวาดลำแสงจากดวงไฟลงพื้น (ultra.ts beams)
      gmesh.userData.lampBeams = glows.map((v, i) => [v.x, v.y, v.z, glowR[i]]); part.group.add(gmesh); }
  }
  if (gates.length) {
    // เปิดเมื่อมีพนักงานที่มองเห็นอยู่ในระยะ 2.6 ม. ระดับพื้นเดียวกัน (door-sensors.ts เขียนจากคนเดินระดับแคมปัส) — ฉากเรียก update เฉพาะระดับแคมปัส
    const wp = new THREE.Vector3(), dummy = new THREE.Object3D(); dummy.visible = false; part.group.add(dummy); part.live = [dummy];
    part.update = (_ts, dt) => {
      for (const gt of gates) {
        wp.set(0, 0, 0.14).applyMatrix4(gt.holder.matrixWorld);
        let near = false; for (let i = 0; i < walkerSensor.n && !near; i++) near = walkerSensor.shown[i] && Math.abs(walkerSensor.y[i] - wp.y) < 1.5 && Math.hypot(walkerSensor.x[i] - wp.x, walkerSensor.z[i] - wp.z) < 2.6;
        gt.open += ((near ? 1 : 0) - gt.open) * Math.min(1, dt * 2.5);
        gt.slide.position.x = -1.16 * gt.open;
      }
    };
  }
  // สายไฟ: โยงเสาไฟฟ้าที่เรียงถัดกัน (เรียงตามแนวเหนือ-ใต้) ถ้าห่างกันไม่เกิน 32 ม. — ขยับหรือลบเสาแล้วสายโยงใหม่เอง
  if (poleTops.length > 1) {
    poleTops.sort((a, c) => a.z - c.z || a.x - c.x); const pts: THREE.Vector3[] = [];
    for (let i = 0; i < poleTops.length - 1; i++) { if (poleTops[i].distanceTo(poleTops[i + 1]) > 32) continue; for (const [dx, dy] of [[-1, 0], [0, 0], [1, 0], [-0.6, -0.9], [0.6, -0.9]]) { const a = poleTops[i].clone().add(new THREE.Vector3(dx, dy - 0.25, 0)), c = poleTops[i + 1].clone().add(new THREE.Vector3(dx, dy - 0.25, 0)), mid = a.clone().lerp(c, 0.5); mid.y -= 0.7; pts.push(a, mid, mid, c); } }
    if (pts.length) { const wire = new THREE.LineBasicMaterial({ color: K.wire }); wire.userData.base = 0.8; part.mats.push(wire as Mat); part.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), wire)); }
  }
  if (dogs.length) dogLife(part, dogs, !!live && !live.still, list, live?.blockers ?? []);
  if (live && !live.still) parkingArrivals(part, list, dark, K, live.people);
  if (live && !live.still) martLife(part, list, martDoors, live.people);
  if (waters.length && live && !live.still) { part.live ??= []; if (!part.live.length) { const d0 = new THREE.Object3D(); d0.visible = false; part.group.add(d0); part.live.push(d0); } const prevW = part.update; part.update = (ts, dt) => { prevW?.(ts, dt); for (const wm of waters) (wm.userData.time as { value: number }).value = ts; }; }
  b.build(part);
  return part;
}
type DogRig = { obj: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Record<string, THREE.AnimationClip>; id: number };
/**
 * ชีวิตของสุนัขประจำตึก (ผู้ใช้สั่ง 2569-10-16): นอนประจำจุดที่วาง (ท่าในรูปตัวจริง หลับตา หายใจ) → ลุกยืน → เดินเล่นแล้วกลับมาที่เดิม → นั่ง → นอน
 * เดินเล่น (2569-10-17): ไปจุดสุ่ม 2–3 จุดรอบตัวไม่เกิน DOG_R ม. หลบของวาง อาคาร ถนน บึง ป่า และลานจอด (dogWanderRoute) แวะยืนดมจุดละ DOG_SNIFF วิ
 * หาทางไม่ได้ (วางในที่แคบ) = ไม่ออกเดิน แค่ลุกยืนแล้วนั่ง · ทุกตัวเริ่มคนละจังหวะและได้ทางเดินคนละแบบ (ตามรหัสของชิ้น)
 * ความเร็วเดินตรงกับคลิป (ก้าวละ ~0.18 ม. ต่อรอบ 1.1 วิ × timeScale) เท้าไม่ไถล · หันตัวนุ่มตอนเลี้ยว · ลดการเคลื่อนไหว/ภาพย่อในคลัง = นอนนิ่ง
 */
const DOG_R = 5, DOG_WALK_RATE = 1.6, DOG_SPEED = 0.26, DOG_SNIFF = 2.5;
/** ชนิดพื้นราบที่สุนัขไม่เดินเข้า (พื้นราบอื่นไม่นับเป็นของกันทางใน walkObstacles) */
const DOG_AVOID_GROUND = new Set(["road", "swamp", "forest", "wild", "parking"]);
type DogLeg = { kind: "walk"; a: Pt; b: Pt; dur: number } | { kind: "stand"; at: Pt; dur: number };
function dogLife(part: EnvPart, dogs: DogRig[], moving: boolean, list: CampusProp[], blockers: WalkBox[]) {
  part.live ??= [];
  const boxes: WalkBox[] = moving ? [
    ...walkObstacles(list.filter((p) => p.type !== "dog"), 0.35),
    ...list.filter((p) => DOG_AVOID_GROUND.has(p.type)).map((p) => { const t = (p.rotation * Math.PI) / 180; return { x: p.x, z: p.z, hw: p.w / 2 + 0.3, hd: p.d / 2 + 0.3, c: Math.cos(t), s: Math.sin(t) }; }),
    ...BANDS.map((r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, hw: (r.x1 - r.x0) / 2 + 0.3, hd: (r.z1 - r.z0) / 2 + 0.3, c: 1, s: 0 })),
    ...blockers,
  ] : [];
  const st = dogs.map((dg) => {
    const act = (n: string) => (dg.clips[n] ? dg.mixer.clipAction(dg.clips[n]) : null);
    const A: Record<string, THREE.AnimationAction | null> = { lie: act("lie"), stand: act("stand"), sit: act("sit"), walk: act("walk") };
    A.lie?.play(); if (A.walk) A.walk.timeScale = DOG_WALK_RATE;
    part.live!.push(dg.obj); dg.mixer.update(0.01);
    const home = dg.obj.position.clone(), yaw0 = dg.obj.rotation.y, seed = Math.abs(dg.id);
    const route = moving && A.walk ? dogWanderRoute([home.x, home.z], seed + 1, boxes, DOG_R) : null, legs: DogLeg[] = [];
    if (route) for (let k = 1; k < route.length; k++) {
      legs.push({ kind: "walk", a: route[k - 1], b: route[k], dur: Math.hypot(route[k][0] - route[k - 1][0], route[k][1] - route[k - 1][1]) / DOG_SPEED });
      if (k < route.length - 1) legs.push({ kind: "stand", at: route[k], dur: DOG_SNIFF });
    }
    const out = legs.reduce((n, l) => n + l.dur, 0);
    return { dg, A, cur: "lie", home, yaw0, seed, legs, out, yaw: yaw0 };
  });
  if (!moving) return;
  const prev = part.update;
  part.update = (ts, dt) => {
    prev?.(ts, dt);
    for (const s of st) {
      const L = 50 + (s.seed % 5) * 11, T = L + 3 + s.out + 6, t = (ts + s.seed * 17) % T, o = s.dg.obj;
      let want = t < L ? "lie" : t < L + 3 ? "stand" : t < L + 3 + s.out ? "walk" : "sit", face = s.yaw0;
      o.position.copy(s.home);
      if (want === "walk") {
        let u = t - L - 3, leg = s.legs[0];
        for (const l of s.legs) { leg = l; if (u < l.dur) break; u -= l.dur; }
        if (leg.kind === "stand") { want = "stand"; o.position.set(leg.at[0], s.home.y, leg.at[1]); face = s.yaw; }
        else {
          const f = Math.min(1, u / leg.dur), dx = leg.b[0] - leg.a[0], dz = leg.b[1] - leg.a[1];
          o.position.set(leg.a[0] + dx * f, s.home.y, leg.a[1] + dz * f); face = Math.atan2(-dz, dx);
        }
      }
      if (want !== s.cur && s.A[want]) { const to = s.A[want]!; to.reset().play(); s.A[s.cur]?.crossFadeTo(to, 0.7, false); s.cur = want; }
      // หันตัวนุ่ม: ระหว่างเดินค่อย ๆ หมุนเข้าหาทิศของช่วง · นอน/นั่งที่บ้านกลับทิศที่วาง
      const diff = Math.atan2(Math.sin(face - s.yaw), Math.cos(face - s.yaw));
      s.yaw += diff * Math.min(1, dt * (want === "walk" ? 5 : 2.5));
      o.rotation.y = s.yaw;
      s.dg.mixer.update(dt);
    }
  };
}
/** ทางเข้าโถงหน้าอาคาร 115 (ทางเท้าริมซอย → ประตูกระจกอัตโนมัติ) — ปลายทางของคนที่ขับรถมาจอด */
const TO_115: Pt[] = [[SOI, 3.2], [20.2, 3.2], [16, 4.2], [11.6, 4.4]];
/** ขอบทางฝั่งตะวันออกของซอยคุ้มเกล้าฯ (นอกแถบถนน x 26.6 ก่อนเข้าลาน) */
const CURB_E = 27.0;
/**
 * คนที่จอดรถฝั่งตะวันออกของซอยคุ้มเกล้าฯ เดินเลียบขอบทางไปข้ามที่ทางม้าลายที่ใกล้ที่สุด แล้วมาขึ้นทางเท้าฝั่ง 115
 * (ผู้ใช้แจ้ง 2569-10-15: คนยืนค้างกลางลาน/ข้างถนน รถติดยาว) — เดิมเดินออกทางรถเข้าลานแล้วข้ามถนนตรงปากทาง: รถที่กำลังเลี้ยวเข้าลานรอคนที่ยืนบนทางเลี้ยว
 * คนนั้นรอรถคันเดียวกันที่ขวางแนวข้าม รอกันเองไม่จบ แล้วคิวลามทั้งซอย (จำลอง 30 นาทีเจอที่ปากลานใหญ่) · ทางม้าลายห่างเกิน 35 ม. = ข้ามตรงเหมือนเดิม
 */
function crossToSoi(A: Pt): Pt[] {
  if (A[0] < 24) return [[SOI, A[1]]];
  const cw = CROSSWALKS.map((c) => (c.z0 + c.z1) / 2).sort((a, b) => Math.abs(a - A[1]) - Math.abs(b - A[1]))[0];
  if (cw === undefined || Math.abs(cw - A[1]) > 35) return [[SOI, A[1]]];
  return [[CURB_E, A[1]], [CURB_E, cw], [SOI, cw]];
}
const ARRIVE_SPEED = 5;
/**
 * รถขับเข้ามาจอดในลานจอด (ผู้ใช้สั่ง 2569-10-14): ใช้ช่องที่ลานจอดเว้นว่างไว้ (ไม่ทับรถที่จอดนิ่ง) ลานละไม่เกิน 3 คัน เฉพาะลานที่อยู่ใกล้ซอยคุ้มเกล้าฯ (ฝั่งโรงพยาบาล)
 * วงจรผูกกับคนขับ (buildCrowd: นั่ง → เดิน → อยู่ในอาคาร → เดินกลับ): ช่วง "นั่ง" = รถถอยออกแล้วขับไป → หายไปพักหนึ่ง → ขับเข้ามาจอด · ช่วงอื่น = จอดอยู่ในช่อง
 * เส้นทางรถ: ปลายซอย → เลนซ้ายหน้าลาน → ปลายทางวิ่งของลาน → หน้าช่อง → เข้าช่อง (หัวเข้า) · คนเดิน: ข้างรถ → ทางวิ่ง → ทางเท้าริมซอย → โถง 115
 */
function parkingArrivals(part: EnvPart & { hits: THREE.Mesh[] }, list: CampusProp[], dark: boolean, K: ReturnType<typeof colors>, people: CrowdColors) {
  const liveMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); liveMat.userData.base = 1; part.mats.push(liveMat as Mat);
  part.live ??= []; const host = { group: part.group, live: part.live }, mtx = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  lightKit(part, dark);
  const lens = (p: Pt[]) => { const l = [0]; for (let i = 1; i < p.length; i++) l.push(l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return l; };
  const at = (p: Pt[], l: number[], d: number): [number, number, number] => { let k = 1; while (k < l.length - 1 && l[k] < d) k++; const a = p[k - 1], c = p[k], q = Math.max(0, Math.min(1, (d - l[k - 1]) / (l[k] - l[k - 1] || 1))); return [a[0] + (c[0] - a[0]) * q, a[1] + (c[1] - a[1]) * q, Math.atan2(c[0] - a[0], c[1] - a[1])]; };
  type Car = { rig: ReturnType<typeof vehicleRig>; rider?: ReturnType<typeof vehicleRig>; v: number; half: number; len: number; f: number; inP: Pt[]; inL: number[]; backP: Pt[]; backL: number[]; outP: Pt[]; outL: number[]; park: [number, number, number]; Ta: number; Tb: number; S: number; total: number; ph: number };
  const cars: Car[] = [], specs: PersonSpec[] = [], boxes = walkObstacles(list);
  DRIVEWAYS.length = 0;
  /** จุดที่เส้นทางรถตัดแนวทางเท้า x = CURB_E → แถบทางเท้ายาว 5.6 ม. รอบจุดนั้น (กว้างพอรับคนที่เดินเฉียง x 26.7–27.6) */
  const driveway = (path: Pt[]) => {
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i];
      if ((ax - CURB_E) * (bx - CURB_E) > 0 || ax === bx) continue;
      const z = az + ((CURB_E - ax) / (bx - ax)) * (bz - az), r = { x0: CURB_E - 0.35, x1: CURB_E + 0.6, z0: z - 2.8, z1: z + 2.8 };
      const o = DRIVEWAYS.find((d) => d.z0 <= r.z1 && r.z0 <= d.z1);
      if (o) { o.z0 = Math.min(o.z0, r.z0); o.z1 = Math.max(o.z1, r.z1); } else DRIVEWAYS.push(r);
    }
  };
  /**
   * ทางรถจากเลนถึงช่องจอดหลบของวาง (ผู้ใช้แจ้ง 2569-10-14: รถขับทะลุกำแพง ทะลุรถที่จอด) — ของกันทางขยายเท่าครึ่งความกว้างรถ รวมรถที่จอดนิ่งในลาน
   * เข้าจากปลายซอยตามทิศของเลน (ขับชิดซ้าย: เลน 25.25 ลงใต้มาจากเหนือ · เลน 22.75 ขึ้นเหนือมาจากใต้) และออกไปจนสุดซอย — เดิมโผล่และหายห่างลาน 40 ม.
   */
  // รถยนต์หลบหลังคาจอดรถด้วย (vehicleObstacles) · มอเตอร์ไซค์/จักรยานขี่เข้าใต้หลังคาได้ (walkObstacles)
  const carBoxes = (half: number) => (half >= 0.8 ? vehicleObstacles : walkObstacles)(list, half + 0.25), bayBlock = vehicleObstacles(list, 0.1);
  const roadEnds = (lane: number): [Pt, Pt] => (lane > 24 ? [[lane, ROAD_Z0], [lane, ROAD_Z0 + ROAD_LEN]] : [[lane, ROAD_Z0 + ROAD_LEN], [lane, ROAD_Z0]]);
  for (const p of list) {
    if (p.type !== "parking") continue;
    const { perRow, rows } = parkingBays(p.w, p.d), x0 = -(perRow * 2.6) / 2, th = (p.rotation * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th);
    const W = (lx: number, lz: number): Pt => [p.x + lx * c + lz * sn, p.z - lx * sn + lz * c];
    const aisle = rows === 2 ? 0 : -(p.d / 2 - 0.2) + 7.5;
    // ปลายทางวิ่งที่ใกล้โถง 115 กว่า · ถนนที่ใช้ = ซอยคุ้มเกล้าฯ (x 24) เท่านั้น — ลานที่ไกลซอยเกิน 40 ม. ไม่มีรถมาจอด
    // ปลายที่มีของขวาง (ผู้ใช้วางกำแพงปิดขอบลาน ร้านค้าชิดขอบลาน) ใช้ไม่ได้ — จำลอง 2569-10-15: ปลายใต้ของลานใหญ่ตกในกำแพง id 121/122 และร้านขายของชำ รถขับทะลุทั้งสอง · ปิดทั้งสองปลาย = ไม่มีรถมาจอดลานนี้
    const endBlock = carBoxes(0.9), ends = [W(-p.w / 2 - 1, aisle), W(p.w / 2 + 1, aisle)].filter((e) => !endBlock.some((o) => inBox(o, e[0], e[1])));
    if (!ends.length) continue;
    const A = ends.sort((u, v) => Math.hypot(u[0] - 24, u[1]) - Math.hypot(v[0] - 24, v[1]))[0];
    if (Math.abs(A[0] - 24) > 40) continue;
    const empty: { i: number; r: number }[] = [];
    // ช่องที่ขับไปไม่ถึงจากปลายทางวิ่ง (จำลอง 2569-10-15: หลังคาจอดรถ id 107 คร่อมทางวิ่งเต็มความกว้าง ช่องด้านหลังหลังคาหาทางเลี่ยงไม่เจอ
    // rerouteAvoiding จึงคืนเส้นตรง รถวิ่งทะลุหลังคาและเสาไฟกลางทางวิ่ง แล้วค้างกับคนเดิน) — ไม่ใช้เป็นที่จอด
    const reach = (bx: number) => {
      const path = rerouteAvoiding([A, nudgeOut(endBlock, W(bx, aisle))], endBlock), f = path[0], l = path[path.length - 1], bx2 = endBlock.filter((o) => !inBox(o, f[0], f[1]) && !inBox(o, l[0], l[1]));
      return path.every((q, k) => k === 0 || !segmentBlocked(bx2, path[k - 1], q));
    };
    // ช่องว่างที่ผู้ใช้วางของทับไว้ (แถวมอเตอร์ไซค์ในลาน ฯลฯ) ไม่ใช้เป็นที่จอด — รถเคยขับเข้าไปจอดทับของ
    // ทั้งช่อง (กว้าง 2.4 ยาว 4.8 ม.) ต้องว่างจากของ — เดิมดูแค่จุดกลาง รถจึงขับเข้าช่องใต้หลังคาที่มีมอเตอร์ไซค์จอด หรือช่องที่กำแพงกินท้ายช่อง
    for (let r = 0; r < rows; r++) for (let i = 0; i < perRow; i++) if (!parkingBayFilled(p.id, i, r, p.fill)) { const [cx, cz] = W(x0 + i * 2.6 + 1.3, (r === 0 ? -1 : 1) * (p.d / 2 - 0.2) + (r === 0 ? 1 : -1) * 2.5); if (areaClear({ x: cx, z: cz, hw: 1.2, hd: 2.4, c, s: sn }, bayBlock) && reach(x0 + i * 2.6 + 1.3)) empty.push({ i, r }); }
    const pickN = Math.min(3, empty.length);
    for (let j = 0; j < pickN; j++) {
      const { i, r } = empty[Math.floor(((j + 0.5) * empty.length) / pickN)], edge = (r === 0 ? -1 : 1) * (p.d / 2 - 0.2), inward = r === 0 ? 1 : -1, bx = x0 + i * 2.6 + 1.3;
      // จุดหน้าช่องและปลายทางวิ่งที่ตกในของ (เสาไฟกลางทางวิ่งของลาน) ถูกเลื่อนออกขอบก่อน — ของที่ครอบจุดต้น/ปลายของเส้นทางไม่ถูกนับเป็นของกันทาง รถจึงเคยวิ่งทับเสาไฟ
      // เส้นทางมนมุม (roundCorners) ตรวจโค้งกับของจริงขยายเท่าครึ่งตัวรถ — มุมแหลมทำให้มุมรถกวาดทะลุกำแพงตอนเลี้ยว
      const vb = carBoxes(0.9), body = vehicleObstacles(list, 0.1), car = { half: 0.9, len: 4.6 }, B = nudgeOut(vb, W(bx, aisle)), C = W(bx, edge + inward * 2.5), lane = 25.25, A2 = nudgeOut(vb, A), Rn: Pt = [lane, A2[1]], [from, to] = roadEnds(lane);
      const inP: Pt[] = roundCorners([from, ...rerouteAvoiding([Rn, A2, B, C], vb)], 3.5, body, 0.6, car), backP: Pt[] = [C, B], outP: Pt[] = roundCorners([...rerouteAvoiding([B, A2, Rn], vb), to], 3.5, body, 0.6, car);
      const inL = lens(inP), backL = lens(backP), outL = lens(outP), Ta = inL[inL.length - 1] / ARRIVE_SPEED, Tb = backL[1] / 1.5 + outL[outL.length - 1] / ARRIVE_SPEED;
      // คนขับ: ลงฝั่งขวาของรถ → ทางวิ่ง → ปลายลาน → ข้ามไปทางเท้าริมซอย → โถง 115
      const side = W(bx + 1.3, edge + inward * 2.5), walk = rerouteAvoiding([side, W(bx + 1.3, aisle), ...(A[0] < 24 ? [A] : []), ...crossToSoi(A), ...TO_115], boxes, BANDS), wl = lens(walk);
      const gap = 18 + 14 * j, S = Tb + gap + Ta, stay = 40 + 25 * j, total = S + (2 * wl[wl.length - 1]) / WALK_SPEED + stay, ph = j * 37 + Math.abs(p.id) * 13;
      const look = Math.abs(p.id) * 3 + j * 5, model = GENERAL_CARS[(look + j) % GENERAL_CARS.length];
      const rig = vehicleRig(host, liveMat, model, { len: 4.6 }, VEHICLE.car, travelTone(dark, K.cars[(look + 1) % K.cars.length], K, people, look), undefined, LIGHTS.car);
      cars.push({ rig, v: ARRIVE_SPEED, half: 0.9, len: 4.6, f: 1, inP, inL, backP, backL, outP, outL, park: [C[0], C[1], Math.atan2(C[0] - B[0], C[1] - B[1])], Ta, Tb, S, total, ph });
      driveway(inP); driveway(outP);
      specs.push({ path: walk, len: wl, seat: walk[0], seatYaw: 0, sit: S, stay, ph, look, hideSeated: true, hideAway: true });
    }
  }
  // มอเตอร์ไซค์/จักรยาน: ขี่จากซอยเข้ามาจอดช่องที่เว้นไว้ (หัวไปทาง +z ของชิ้น) คนขี่ลงเดินเข้าโถง 115 แล้วกลับมาถอยออกขี่ไป
  for (const p of list) {
    if (p.type !== "bikes" && p.type !== "bicycles") continue;
    const moto = p.type === "bikes", n = moto ? 4 : 3, i = Math.abs(p.id) % n, th = (p.rotation * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th);
    const W = (lx: number, lz: number): Pt => [p.x + lx * c + lz * sn, p.z - lx * sn + lz * c];
    // เข้าช่องจากด้านที่ว่าง: แถวที่หันหน้าชนผนัง (แถวใต้หลังคาติดผนังร้าน) จุดหน้าช่องตกในตัวร้าน รถเคยขี่ทะลุผนังเข้าไปจอด — ใช้อีกด้านแทน
    const sx = moto ? -1.35 + i * 0.9 : -0.8 + i * 0.8, vb = carBoxes(moto ? 0.4 : 0.35), fz = vb.some((o) => inBox(o, ...W(sx, -2.8))) && !vb.some((o) => inBox(o, ...W(sx, 2.8))) ? 2.8 : -2.8;
    const C = W(sx, 0), A = W(sx, fz), lane = A[0] > 24 ? 25.25 : 22.75, Rn: Pt = [lane, A[1]];
    if (Math.abs(A[0] - 24) > 40) continue;
    const [from, to] = roadEnds(lane);
    const v = moto ? 4.5 : 3, inP: Pt[] = roundCorners([from, ...rerouteAvoiding([Rn, A, C], vb)], 1.5, vb), backP: Pt[] = [C, A], outP: Pt[] = roundCorners([...rerouteAvoiding([A, Rn], vb), to], 1.5, vb);
    const inL = lens(inP), backL = lens(backP), outL = lens(outP), Ta = inL[inL.length - 1] / v, Tb = backL[1] / 1.5 + outL[outL.length - 1] / v;
    const walk = rerouteAvoiding([W(sx + 0.55, 0.2 * Math.sign(fz)), W(sx + 0.55, fz), ...crossToSoi(A), ...TO_115], boxes, BANDS), wl = lens(walk);
    const look = Math.abs(p.id) * 5 + 2, gap = 25 + (Math.abs(p.id) % 3) * 9, S = Tb + gap + Ta, stay = 50 + (Math.abs(p.id) % 4) * 12, total = S + (2 * wl[wl.length - 1]) / WALK_SPEED + stay, ph = Math.abs(p.id) * 17;
    const key = moto ? GENERAL_MOTOS[(i + Math.abs(p.id)) % GENERAL_MOTOS.length] : GENERAL_BICYCLES[(i + Math.abs(p.id)) % GENERAL_BICYCLES.length], tone = travelTone(dark, K.cars[(i + 2) % K.cars.length], K, people, look);
    const rig = vehicleRig(host, liveMat, key, { len: moto ? 1.9 : 1.72 }, moto ? () => { const m = bikeParts(); m.delete("rider"); m.delete("skin"); return m; } : bicycleParts, tone, undefined, moto ? { ...LIGHTS.moto, len: 1.9 } : undefined);
    const rider = vehicleRig(host, liveMat, null, { len: 1 }, () => riderParts(moto), tone);
    cars.push({ rig, rider, v, half: moto ? 0.4 : 0.35, len: moto ? 1.9 : 1.72, f: 1, inP, inL, backP, backL, outP, outL, park: [C[0], C[1], Math.atan2(C[0] - A[0], C[1] - A[1])], Ta, Tb, S, total, ph });
    driveway(inP); driveway(outP);
    specs.push({ path: walk, len: wl, seat: walk[0], seatYaw: 0, sit: S, stay, ph, look, hideSeated: true, hideAway: true });
  }
  // ปั๊มบางจาก (ผู้ใช้สั่ง 2569-10-15/16 — scene/bangchak.ts): รถจากซอยเข้าทางเข้าหน้าปั๊ม (ด้าน −z ของชิ้นต้องหันเข้าซอย) เข้าช่องเติมข้างเกาะ จอดเติม แล้ววนออกทางออกหน้าปั๊ม (BANGCHAK_BAYS inPts/outPts)
  // พนักงานนั่งเก้าอี้พลาสติกบนเกาะ ลุกเดินมายืนข้างรถตอนรถจอด แล้วกลับไปนั่ง — คู่กับรถคันนั้นในช่องเดียวกันของ crowd.hold (แบบคนขับในลาน: รถช้า = พนักงานรอ)
  const stoolMat = new THREE.MeshLambertMaterial({ color: 0xc8352e }); stoolMat.userData.base = 1; part.mats.push(stoolMat as Mat);
  const shopPeople: PersonSpec[] = [];
  // ประตูกระจกบานเลื่อนของร้านในปั๊ม (BANGCHAK_DOORS · ผู้ใช้เลือก 2569-10-16): บานคู่เลื่อนออกสองข้างเมื่อลูกค้าเดินเข้าใกล้ 1.8 ม. — เปิดตามตำแหน่งคนในร้านโดยตรง
  // (คนกลุ่มนี้ไม่อยู่ใน walkerSensor) · c = จุดวัดหน้าประตู (พิกัดของกลุ่ม)
  const pumpDoors: { leaves: THREE.Object3D[]; c: Pt; half: number; open: number }[] = [];
  const doorGlass = new THREE.MeshLambertMaterial({ color: 0xa9c6d3, transparent: true, opacity: 0.3, depthWrite: false }); doorGlass.userData.base = 0.3; doorGlass.userData.finish = "glass";
  const doorFrames: Record<string, THREE.MeshLambertMaterial> = {};
  const doorFrame = (k: string) => (doorFrames[k] ??= (() => { const fm = new THREE.MeshLambertMaterial({ color: k === "oak" ? (dark ? 0x6a5a44 : 0xe3c89a) : k === "red" ? (dark ? 0x7a2622 : 0xd8382f) : 0x1e2124 }); fm.userData.base = 1; part.mats.push(fm as Mat); return fm; })());
  part.mats.push(doorGlass as Mat);
  for (const p of list) {
    if (p.type !== "bangchak") continue;
    const th = (p.rotation * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), id = Math.abs(p.id);
    const W = (lx: number, lz: number): Pt => [p.x + lx * c + lz * sn, p.z - lx * sn + lz * c];
    const GAS = BANGCHAK_BAYS, gateIn = W(...GAS.gateIn);
    if (Math.abs(gateIn[0] - 24) > 40 && Math.abs(gateIn[1] - ROAD44_Z) > 12) continue;
    // เข้าจากปลายซอยฝั่งที่ใกล้ทางเข้าปั๊ม และออกไปทางปลายที่ใกล้ทางออก — ไม่ผ่านทางข้ามหน้า 115 (จำลอง 2569-10-16: รถปั๊ม 3 คันผ่านทางข้ามหน้า 115 แล้วติดค้างกับคนเดินทั้งซอยนาทีที่ 14)
    // ปลาย +z: เลน 22.75 วิ่งมาทาง −z · ปลาย −z: เลน 25.25 วิ่งมาทาง +z (ขับชิดซ้าย)
    const vb = carBoxes(0.9), body = vehicleObstacles(list, 0.1), car = { half: 0.9, len: 4.6 };
    const gateOut = W(...GAS.gateOut), laneIn = gateIn[1] > ROAD_MID ? 22.75 : 25.25, laneOut = gateOut[1] > ROAD_MID ? 25.25 : 22.75;
    // หน้าปั๊มชิดถนน 44 (ตำแหน่งแนะนำ): เข้า-ออกทางถนน 44 เลนใต้ (ขาไปทางตะวันตก) ไม่ใช้ปลายซอย — จำลอง 2569-10-16: รถปั๊มไปจบที่ปลายซอยตรงจุดที่รถของซอยเกิด/หาย แล้วค้างกันทั้งปากซอย
    const on44 = Math.abs(gateIn[1] - ROAD44_Z) < 12 && Math.abs(gateOut[1] - ROAD44_Z) < 12, y44 = ROAD44_Z + 2.2;
    const from: Pt = on44 ? [120, y44] : roadEnds(laneIn)[0], to: Pt = on44 ? [-120, y44] : roadEnds(laneOut)[1];
    GAS.bays.forEach((bay, j) => {
      const C = W(bay.x, bay.z), pre = GAS.inPts(bay).map(([x, z]) => W(x, z)), B0 = pre[pre.length - 2];
      const inP = roundCorners([from, ...(on44 ? [[gateIn[0] + 6, y44] as Pt, gateIn] : rerouteAvoiding([[laneIn, gateIn[1]], gateIn], vb)), ...pre], 3.5, body, 0.6, car);
      const outP = roundCorners([C, ...GAS.outPts(bay).map(([x, z]) => W(x, z)), ...(on44 ? [gateOut, [gateOut[0] - 6, y44] as Pt] : rerouteAvoiding([gateOut, [laneOut, gateOut[1]]], vb)), to], 3.5, body, 0.6, car);
      const inL = lens(inP), outL = lens(outP), v = ARRIVE_SPEED * 0.8, Ta = inL[inL.length - 1] / v, Tb = outL[outL.length - 1] / v;
      const walk = bay.walk.map(([x, z]) => W(x, z)), wl = lens(walk), stay = 16 + 6 * ((id + j) % 3);
      const gap = 14 + 11 * j + (id % 4) * 3, S = Tb + gap + Ta, total = S + (2 * wl[wl.length - 1]) / WALK_SPEED + stay, ph = j * 29 + id * 11;
      const look = id * 7 + j * 3, model = GENERAL_CARS[(look + j + 1) % GENERAL_CARS.length];
      const rig = vehicleRig(host, liveMat, model, { len: 4.6 }, VEHICLE.car, travelTone(dark, K.cars[(look + 2) % K.cars.length], K, people, look), undefined, LIGHTS.car);
      cars.push({ rig, v, half: 0.9, len: 4.6, f: 1, inP, inL, backP: [C, C], backL: [0, 0], outP, outL, park: [C[0], C[1], Math.atan2(C[0] - B0[0], C[1] - B0[1])], Ta, Tb, S, total, ph });
      driveway(inP); driveway(outP);
      const seat = W(bay.seat[0], bay.seat[1]), car0 = W(bay.x, bay.z);
      specs.push({ path: walk, len: wl, seat, seatYaw: Math.atan2(car0[0] - seat[0], car0[1] - seat[1]), sit: S, stay, ph, look: look + 60, shirt: GAS.shirt, faceAt: car0 });
      // เก้าอี้พลาสติกของพนักงาน (บนเกาะ สูง 0.14)
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.42, 12).translate(seat[0], -0.25 + 0.14 + 0.21, seat[1]), stoolMat); stool.castShadow = true; part.group.add(stool);
    });
  }
  // ลูกค้าและพนักงานในร้านของปั๊ม (BANGCHAK_PEOPLE · ผู้ใช้สั่ง 2569-10-16) — แยกร้านเป็นชิ้น 2569-10-16 รอบ 10: คน ประตู และพนักงานไปอยู่กับชิ้นร้านที่ประตู/จุดยืนอยู่ (pieceAt)
  // ลูกค้าลงจากรถที่จอดนิ่งหน้าร้าน (ช่องที่มีรถใกล้ประตูที่สุด — ตาม fill ของชิ้นร้านเดียวกับตัวปั้น) เดินเข้าร้านแล้วกลับไปที่รถ · รถจอดอยู่หน้าร้านอื่น (ไปห้องน้ำ) = โผล่ที่ขอบทางเดิน
  // พนักงานยืนหลังเคาน์เตอร์ · ทางเดินกระเบื้องยกพื้น 0.14 ม. (ys) · ไม่ผูกกับรถที่วิ่ง จึงต่อท้าย specs หลังคนที่คู่กับรถทั้งหมด (shopPeople)
  for (const p of list) {
    const pc = BANGCHAK_PIECE[p.type]; if (!pc || pc.empty || pc.side === 0) continue;
    const th = (p.rotation * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), id = Math.abs(p.id), [pcx, pcz] = pieceCenter(pc);
    // พิกัดในปั๊ม → โลก (ชิ้นเลื่อนกึ่งกลางของช่วงร้านไปที่จุดกำเนิด)
    const W = (px: number, pz: number): Pt => { const lx = px - pcx, lz = pz - pcz; return [p.x + lx * c + lz * sn, p.z - lx * sn + lz * c]; };
    const mine = (pt: readonly [number, number]) => pieceAt(pt[0], pt[1])?.type === p.type;
    const fill = p.fill ?? fillDefault(p.type), Wp = (pts: Pt[]) => pts.map(([x, z]) => W(x, z)), yaw = (a: Pt, b2: Pt) => Math.atan2(b2[0] - a[0], b2[1] - a[1]);
    BANGCHAK_PEOPLE.visits.forEach((v, k) => {
      if (!mine(v.door)) return;
      const cur = BANGCHAK_CURB[v.side], onWalk = ([x]: Pt) => (x >= Math.min(...cur.walk) && x <= Math.max(...cur.walk) ? 0.14 : 0);
      let local: Pt[];
      if (v.seat) local = v.route;
      else {
        let best: number | null = null;
        // ช่องจอดของร้านนี้เท่านั้น (ลูกค้าห้องน้ำจอดหน้าร้านอื่น — คนละชิ้น คนละ fill)
        if (mine([cur.car, (v.z0 + v.z1) / 2])) for (let z = v.z0 + 0.2, i = 0; z + 2.5 <= v.z1 + 0.01; z += 2.5, i++) { const cz = z + 1.25; if (parkingBayFilled(p.id, i, v.row, fill) && (best === null || Math.abs(cz - v.door[1]) < Math.abs(best - v.door[1]))) best = cz; }
        const sz = best === null ? v.door[1] : best + (v.door[1] >= best ? 1.25 : -1.25);
        local = [...(best === null ? [] : [[cur.car, sz] as Pt]), [cur.edge, sz], v.door, ...v.route];
      }
      const path = Wp(local), seat = v.seat ? W(...v.seat) : path[0];
      shopPeople.push({ path, len: lens(path), seat, seatYaw: v.seat ? yaw(seat, W(v.seat[0], v.seat[1] + 1)) : 0, sit: v.seat ? 45 + (id % 4) * 6 : 35 + 19 * (k % 4) + (id % 5) * 4, stay: v.stay, ph: k * 31 + id * 7,
        look: id * 5 + k * 11 + 90, hideSeated: !v.seat, hideAway: !!v.hide, faceAt: W(...v.face), ys: local.map(onWalk) });
    });
    for (const d of BANGCHAK_DOORS) {
      if (!mine([d.x, d.z])) continue;
      const holder = new THREE.Group(), inner = new THREE.Group(), half = d.w / 2, h = 2.4, x = d.x + 0.07 * d.face, y0 = 0.14;
      const leaf = (z0: number, z1: number) => {
        const g = new THREE.Group(), w = z1 - z0, zc = (z0 + z1) / 2, fr: THREE.BufferGeometry[] = [];
        for (const y of [y0, y0 + h - 0.07]) fr.push(new THREE.BoxGeometry(0.05, 0.07, w).translate(x, y + 0.035, zc));
        for (const z of [z0 + 0.025, z1 - 0.025]) fr.push(new THREE.BoxGeometry(0.05, h, 0.05).translate(x, y0 + h / 2, z));
        fr.push(new THREE.BoxGeometry(0.06, 0.6, 0.03).translate(x + 0.03 * d.face, y0 + 1.0, z1 === d.z ? z1 - 0.1 : z0 + 0.1));   // มือจับ
        const fm = new THREE.Mesh(mergeGeometries(fr), doorFrame(d.frame)); fr.forEach((q) => q.dispose()); fm.castShadow = true;
        g.add(fm, new THREE.Mesh(new THREE.BoxGeometry(0.015, h - 0.14, w - 0.05).translate(x, y0 + h / 2, zc), doorGlass));
        return g;
      };
      const leaves = [leaf(d.z - half, d.z), leaf(d.z, d.z + half)];
      inner.add(...leaves); inner.position.set(-pcx, 0, -pcz); holder.add(inner); holder.position.set(p.x, -0.25, p.z); holder.rotation.y = th; part.group.add(holder);
      pumpDoors.push({ leaves, c: W(d.x + 0.4 * d.face, d.z), half, open: 0 });
    }
    BANGCHAK_PEOPLE.staff.forEach((s, k) => { if (!mine(s.route[0])) return; const path = Wp(s.route); shopPeople.push({ path, len: lens(path), seat: path[0], seatYaw: 0, sit: 6 + (k % 3) * 2, stay: s.stay, ph: k * 23 + id * 5, look: id + k * 13 + 140, hideSeated: true, hideAway: false, shirt: s.shirt, faceAt: W(...s.face) }); });
  }
  // คนในร้านของปั๊มอยู่ท้าย specs และไม่ส่งเข้าเซนเซอร์คนเดิน (รถ/ประตู) — พนักงานหลังเคาน์เตอร์แถวร้าน −x ห่างเลนซอยข้างปั๊มไม่ถึง 1 ม. (ปั๊มกว้าง 40 ม. ชิดซอย)
  // จำลอง 2569-10-16: รถในซอยเห็นพนักงานเดินในร้านเป็นคนข้ามถนน หยุดรอค้างทั้งซอย
  const nPaired = specs.length;
  specs.push(...shopPeople);
  if (!cars.length) return;
  const crowd = buildCrowd(specs, liveMat, people, WALKER_SCALE); part.group.add(...crowd.meshes); part.live.push(...crowd.meshes);
  const prev = part.update;
  // รถแต่ละคันใช้นาฬิกาเดียวกับคนขับ (crowd.hold ช่องเดียวกัน — รถกับคนขับเพิ่มเข้าคู่กัน): รถชะลอ = คนขับมาถึงช้าลงตาม · คนขับรอข้ามถนน = รถยังจอดอยู่
  const moving = new Uint8Array(cars.length);
  const poseOf = (car: Car, u: number): [number, number, number] | null => {
    const back = car.backL[1] / 1.5;
    if (u < back) { const [x, z] = at(car.backP, car.backL, u * 1.5); return [x, z, car.park[2]]; }    // ถอยออกจากช่อง (หัวรถยังหันเข้าช่อง)
    if (u < car.Tb) return at(car.outP, car.outL, (u - back) * car.v);                                  // ขับออกไปทางปลายซอย
    if (u < car.S - car.Ta) return null;                                                                 // ไปแล้ว
    if (u < car.S) return at(car.inP, car.inL, (u - (car.S - car.Ta)) * car.v);                         // ขับเข้ามาจอด
    return car.park;                                                                                     // จอดอยู่ (คนขับเดินเข้าอาคาร)
  };
  part.update = (ts, dt) => {
    prev?.(ts, dt);
    const g = part.group.position, mine: Vehicle[] = [], idx: number[] = [];
    for (let k = 0; k < cars.length; k++) {
      const car = cars[k];
      car.rig.poll();
      const u = (((ts + car.ph - crowd.hold[k]) % car.total) + car.total) % car.total, back = car.backL[1] / 1.5;
      const pose = poseOf(car, u);
      // ไฟเลี้ยว: ทิศที่รถจะหันในอีก 2.5 วินาที (ถอยออกจากช่องไม่เปิด) · จอดอยู่ = ดับเครื่อง ไม่มีไฟ
      const ahead = pose && pose !== car.park && u >= back ? poseOf(car, (u + 2.5) % car.total) : null, tn = pose && ahead ? turnSign(pose[2], ahead[2]) : 0;
      car.rig.set(pose ? mtx.makeRotationY(pose[2]).setPosition(pose[0], -0.25, pose[1]) : zero, tn, pose === car.park);
      // คนขี่: เห็นเฉพาะตอนขี่ (จอดแล้วลงเดิน — ตัวคนเดินเป็นของ crowd)
      car.rider?.set(pose && pose !== car.park ? mtx.makeRotationY(pose[2]).setPosition(pose[0], -0.25, pose[1]) : zero);
      moving[k] = pose && pose !== car.park ? 1 : 0;
      // รถที่จอดนิ่งในช่องแล้วไม่นับเป็นรถขวางทาง (อยู่ในช่อง ไม่ได้อยู่บนทางวิ่ง) — เคยทำให้คันที่เลี้ยวเข้าช่องข้าง ๆ รอไม่จบ แล้วคิวลามถึงถนน
      if (pose && moving[k]) {
        const ang = u < back ? pose[2] + Math.PI : pose[2], probe: { x: number; z: number; d: number }[] = [];
        if (moving[k]) for (const dk of [0.3, 0.6, 0.9, 1.2]) { const q = poseOf(car, (u + dk) % car.total); if (!q) break; const d = Math.hypot(q[0] - pose[0], q[1] - pose[1]); if (d > 0.3) probe.push({ x: q[0], z: q[1], d }); }
        mine.push({ id: 1000 + k, x: pose[0], z: pose[1], hx: Math.sin(ang), hz: Math.cos(ang), half: car.half, len: car.len, speed: u < back ? 1.5 : car.v, f: car.f, probe }); idx.push(k);
      }
    }
    // คนเดินของลานจอดเอง (คนขับที่เดินไปกลับอาคาร) ยังไม่อยู่ใน walkerSensor ตอนนี้ (ต่อท้ายหลัง crowd.update ข้างล่าง) — ใส่เพิ่มจากเฟรมก่อน ไม่งั้นรถในลานมองไม่เห็นคนกลุ่มนี้เลย
    const walkers = campusWalkers(g);
    // เฉพาะคนที่รถของตัวเองจอดอยู่ — คนขับใช้นาฬิกาเดียวกับรถ ถ้ารถเห็นคนขับตัวเอง (เฟรมที่เดินถึงรถพอดี) รถหยุด นาฬิกาของทั้งคู่ก็ค้างตลอดไป
    for (let i = 0; i < nPaired; i++) if (!moving[i] && crowd.shown[i] && (crowd.head[i * 2] || crowd.head[i * 2 + 1])) walkers.push({ x: crowd.pos[i * 2], z: crowd.pos[i * 2 + 1], hx: crowd.head[i * 2], hz: crowd.head[i * 2 + 1] });
    const all = [...trafficBoard.env, ...mine], f = speedFactors(all, walkers, crossings()), off = trafficBoard.env.length;
    mine.forEach((v, j) => { const k = idx[j], fk = moving[k] ? f[off + j] : 1; cars[k].f = fk; if (moving[k]) crowd.hold[k] += dt * (1 - fk); v.f = fk; });
    trafficBoard.lots = mine;
    crowd.update(ts, dt, false);
    crowdWaits(crowd, nPaired, all, dt);
    for (const d of pumpDoors) {
      let near = false; for (let i = nPaired; i < specs.length && !near; i++) near = crowd.shown[i] === 1 && Math.hypot(crowd.pos[i * 2] - d.c[0], crowd.pos[i * 2 + 1] - d.c[1]) < 1.8;
      d.open += ((near ? 1 : 0) - d.open) * Math.min(1, dt * 3);
      d.leaves[0].position.z = -d.half * 0.92 * d.open; d.leaves[1].position.z = d.half * 0.92 * d.open;
    }
    // ประตูอัตโนมัติของ 115 รับรู้คนที่เดินมาจากลานจอดด้วย (ต่อท้ายคนเดินของ buildCampusEnv ที่เขียนไว้ก่อนในเฟรมเดียวกัน)
    const n0 = walkerSensor.n;
    for (let i = 0; i < nPaired; i++) { walkerSensor.x[n0 + i] = crowd.pos[i * 2] + g.x; walkerSensor.z[n0 + i] = crowd.pos[i * 2 + 1] + g.z; walkerSensor.y[n0 + i] = crowd.alt[i] + g.y; walkerSensor.shown[n0 + i] = crowd.shown[i] === 1; walkerSensor.hx[n0 + i] = crowd.head[i * 2]; walkerSensor.hz[n0 + i] = crowd.head[i * 2 + 1]; }
    walkerSensor.n = n0 + nPaired;
  };
}

/**
 * ร้านขายของชำ (ชนิด mart แบบไฟล์ hq/mini-mart.glb — ผู้ใช้สั่ง 2569-10-15: ประตูสไลด์หน้าร้านเปิดได้ พนักงานเดินเข้าไปซื้อของ · พนักงานคิดเงิน ถูพื้น จัดของ ชุดเขียวอ่อนเส้นขาวแบบ FamilyMart)
 * พิกัดในชิ้น (ก่อนหมุน/ย้ายตามของวาง · วัดจากไฟล์ด้วยภาพตั้งฉากตาราง 1 ม.): หน้าร้านหันทาง +x · ผนังกระจกหน้าร้าน x 5.19 · กันสาดถึง x 6.1
 * ช่องประตู = แผ่นกระจก Gray_Glass_1 ของไฟล์ที่ x 5.06, z −1.47…1.78 สูง 2.44 (ฉากซ่อนแผ่นนี้แล้ววาดบานเองใน martDoor) — บานเลื่อนคู่ z −0.8…1.1 · บานติดตายสองข้าง
 * ชั้นวาง 4 แถว x −2.4…2.4 (แถวที่ z −4.69…−3.67 · −1.85…−0.84 · 0.81…1.85 · 3.64…4.65) ทางเดิน z −5.4, −2.75, 0, 2.75, 5.4 · โซนหลังชั้นวาง x −3.9…−2.4
 * เคาน์เตอร์คิดเงิน 4 ช่อง x −4.75…−3.9 ที่ z −4.65…−3.25 · −2.25…−0.85 · 0.2…1.6 · 2.6…4.0 (เครื่องคิดเงินที่ z −4.2 · −1.75 · 0.7 · 3.1) · หลังเคาน์เตอร์ถึงผนังหลัง x −6.1 ว่าง (ที่ยืนแคชเชียร์)
 */
const MART = {
  door: { x: 5.06, z0: -1.47, z1: 1.78, a: -0.8, b: 1.1, top: 2.44, mid: 0.15 },
  /** แคชเชียร์ยืนหลังเครื่องคิดเงิน (ช่อง 2 และ 3) */ tills: [-1.75, 0.7],
  /** จุดหลังร้านที่พนักงานเข้าออก (ซ่อนตอนอยู่ตรงนี้) */ back: [-5.75, -5.5] as Pt,
};
type MartDoor = { p: CampusProp; holder: THREE.Group; leaves: THREE.Group[]; open: number };
/** บานกระจกเลื่อนคู่ + บานติดตายสองข้าง แทนแผ่นกระจกประตูของไฟล์ (ซ่อนแผ่นเดิม) — บานซ้ายเลื่อนไป +z บานขวาไป −z ซ้อนหลังบานติดตาย */
function martDoor(part: EnvPart, obj: THREE.Object3D, m: THREE.Matrix4, dark: boolean, p: CampusProp): MartDoor {
  obj.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && (me.material as THREE.Material).name === "Gray_Glass_1") me.visible = false; });
  // กรอบขาวของบานประตูในไฟล์อยู่ใน mesh รวมของตัวอาคาร (หลายวัสดุ — material_0, Silver, Concrete_rough_02 ฯลฯ) — ผู้ใช้แจ้ง 2569-10-16 ว่ากรอบขาวด้านนอกไม่เลื่อนตาม เลื่อนแค่บานที่ฉากวาดเอง
  // ตัดสามเหลี่ยมที่อยู่ในช่องประตูทั้งหมด (ระหว่างวงกบซ้าย-ขวา ใต้คานบน) ออกจาก mesh นั้น — วงกบ ธรณี และคานที่พาดเต็มช่องมีจุดยอดนอกช่องจึงยังอยู่ · บานที่วาดเองใช้กรอบขาวแทน
  const D = MART.door;
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert(), v3 = new THREE.Vector3();
  obj.traverse((o) => {
    const me = o as THREE.Mesh, g = me.geometry;
    if (!me.isMesh || g.userData.doorCut) return;
    const toObj = inv.clone().multiply(me.matrixWorld), pos = g.attributes.position, inside = new Uint8Array(pos.count);
    for (let i = 0; i < pos.count; i++) { v3.fromBufferAttribute(pos, i).applyMatrix4(toObj); inside[i] = v3.x > D.x - 0.26 && v3.x < D.x + 0.34 && v3.z > D.z0 + 0.08 && v3.z < D.z1 - 0.08 && v3.y > -0.01 && v3.y < D.top + 0.03 ? 1 : 0; }
    const idx = g.index ? g.index.array : Array.from({ length: pos.count }, (_, i) => i), keep: number[] = [];
    for (let t = 0; t < idx.length; t += 3) if (!(inside[idx[t]] && inside[idx[t + 1]] && inside[idx[t + 2]])) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    g.setIndex(keep); g.userData.doorCut = true;
  });
  const h = D.top - 0.02, frame = new THREE.MeshLambertMaterial({ color: dark ? 0x8f9398 : 0xf2f3f5 }), glass = new THREE.MeshLambertMaterial({ color: 0xa9c6d3, transparent: true, opacity: 0.3, depthWrite: false });
  frame.userData.base = 1; glass.userData.base = 0.3; part.mats.push(frame as Mat, glass as Mat);
  /** บานหนึ่งบาน (กระจก + กรอบอลูมิเนียม) กว้าง z0…z1 ที่ระนาบ x */
  const leaf = (x: number, z0: number, z1: number) => {
    const g = new THREE.Group(), w = z1 - z0, zc = (z0 + z1) / 2, fr: THREE.BufferGeometry[] = [];
    for (const [sy, y] of [[0.07, 0.02], [0.07, h - 0.05]] as const) fr.push(new THREE.BoxGeometry(0.05, sy, w).translate(x, y + sy / 2, zc));
    for (const z of [z0 + 0.025, z1 - 0.025]) fr.push(new THREE.BoxGeometry(0.05, h, 0.05).translate(x, h / 2 + 0.02, z));
    const fm = new THREE.Mesh(mergeGeometries(fr), frame); fr.forEach((q) => q.dispose()); fm.castShadow = true;
    g.add(fm, new THREE.Mesh(new THREE.BoxGeometry(0.015, h - 0.12, w - 0.05).translate(x, h / 2 + 0.02, zc), glass));
    return g;
  };
  const holder = new THREE.Group();
  holder.add(leaf(D.x + 0.03, D.b, D.z1), leaf(D.x + 0.03, D.z0, D.a));
  const leaves = [leaf(D.x - 0.04, D.mid, D.b), leaf(D.x - 0.04, D.a, D.mid)];
  holder.add(...leaves); holder.applyMatrix4(m); part.group.add(holder);
  return { p, holder, leaves, open: 0 };
}
/** ชุดพนักงานร้าน: เสื้อเขียวอ่อน เส้นขาวแนวตั้ง */
const MART_SHIRT = 0xa9dd9f;
/**
 * คนในร้านขายของชำ: ลูกค้า (ออกจากโถง 115 ข้ามทางม้าลาย เดินผ่านชั้นวางไปจ่ายเงินที่เคาน์เตอร์ แล้วเดินกลับ) · แคชเชียร์ 2 คน · พนักงานจัดของ 1 คน (ถือลัง) · พนักงานถูพื้น 1 คน
 * ลูกค้ารอรถก่อนข้ามถนนแบบคนเดินทั่วไป (crowdWaits) · ทุกคนส่งตำแหน่งเข้า walkerSensor — ประตูเปิดเมื่อมีคนอยู่หน้าประตูในระยะ 1.9 ม. (จุดวัดอยู่นอกบาน 0.65 ม. พนักงานที่ถูพื้นแถวหน้าร้านไม่ทำให้ประตูเปิด)
 * ร้านที่ไฟล์ยังโหลดไม่เสร็จ (กล่องแทนที่) ไม่มีประตูและไม่มีคน — ฉากสร้างของวางใหม่เมื่อไฟล์มาถึง
 */
function martLife(part: EnvPart & { hits: THREE.Mesh[] }, list: CampusProp[], doors: MartDoor[], people: CrowdColors) {
  if (!doors.length) return;
  const liveMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); liveMat.userData.base = 1; part.mats.push(liveMat as Mat);
  const lens = (p: Pt[]) => { const l = [0]; for (let i = 1; i < p.length; i++) l.push(l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return l; };
  const boxes = walkObstacles(list), customers: PersonSpec[] = [], staff: PersonSpec[] = [];
  for (const d of doors) {
    const p = d.p, th = (p.rotation * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th), id = Math.abs(p.id);
    const W = (lx: number, lz: number): Pt => [p.x + lx * c + lz * sn, p.z - lx * sn + lz * c], Wp = (pts: Pt[]) => pts.map(([x, z]) => W(x, z));
    const mid = MART.door.mid, F = W(6.2, mid);
    // ลูกค้า: โถง 115 → ทางเท้าริมซอย → ทางม้าลาย → หน้าร้าน (ทางเลี่ยงของวาง) → ประตู → ทางเดินระหว่างชั้นวาง → หน้าเคาน์เตอร์ช่อง 2/3
    const outdoor = rerouteAvoiding([...[...TO_115].reverse(), ...crossToSoi(F).reverse(), F], boxes, BANDS);
    ([[-2.75, 0], [2.75, 1], [0, 1]] as const).forEach(([az, lane], j) => {
      const tz = MART.tills[lane], pay: Pt = [-3.55, tz + (lane ? 0.25 : 0.35)];
      const path = [...outdoor, ...Wp([[MART.door.x, mid], [4.2, mid], [3.0, az], [-3.1, az], pay])];
      customers.push({ path, len: lens(path), seat: path[0], seatYaw: 0, sit: 70 + 35 * j, stay: 14 + 4 * j, ph: j * 53 + id * 7, look: id * 3 + j * 5 + 40, hideSeated: true, hideAway: false, faceAt: W(-4.6, tz) });
    });
    const staffOf = (route: Pt[], extra: Partial<PersonSpec> & Pick<PersonSpec, "sit" | "stay" | "ph" | "look">): PersonSpec => { const path = Wp(route); return { path, len: lens(path), seat: path[0], seatYaw: 0, hideSeated: true, hideAway: false, shirt: MART_SHIRT, stripes: true, ...extra }; };
    // แคชเชียร์: โผล่จากหลังร้านไปยืนหลังเครื่องคิดเงิน หันหน้าเข้าเคาน์เตอร์ (หายเข้าหลังร้านสั้น ๆ เป็นระยะ)
    MART.tills.forEach((tz, k) => staff.push(staffOf([[-5.75, tz + (k ? 1.5 : -1.3)], [-5.25, tz]], { sit: 5, stay: 110 + 20 * k, ph: id * 11 + k * 61, look: id + 7 + k * 9, faceAt: W(-3.6, tz) })));
    // พนักงานจัดของ: ถือลังจากหลังร้านไปหยุดหน้าชั้นวาง (วางลังข้างตัว) สลับชั้นวางทีละรอบ
    const B = MART.back, shelf = (az: number, sx: number, face: number) => ({ path: Wp([B, [-3.2, B[1]], [-3.2, az], [sx, az]]), face: W(sx, face) });
    const s1 = shelf(-2.75, 1.2, -3.8), s2 = shelf(2.75, -0.6, 3.8), s3 = shelf(0, 0.9, 1.2);
    const stock = staffOf([B, [-3.2, B[1]], [-3.2, -2.75], [1.2, -2.75]], { sit: 8, stay: 30, ph: id * 5 + 17, look: id + 21, carry: "box", faceAt: s1.face });
    stock.alts = [s2, s3].map((s) => ({ path: s.path, len: lens(s.path), faceAt: s.face })); staff.push(stock);
    // พนักงานถูพื้น: เดินไล่ทางเดินระหว่างชั้นวางทีละแถวแล้วย้อนกลับ
    staff.push(staffOf([B, [-3.2, -5.5], [3.9, -5.5], [3.9, -2.75], [-3.0, -2.75], [-3.0, 2.75], [3.6, 2.75], [3.6, 5.4], [-3.0, 5.4]], { sit: 20, stay: 6, ph: id * 3 + 29, look: id + 33, carry: "mop" }));
  }
  const specs = [...customers, ...staff], nc = customers.length;
  const crowd = buildCrowd(specs, liveMat, people, WALKER_SCALE); part.group.add(...crowd.meshes); (part.live ??= []).push(...crowd.meshes);
  const prev = part.update, wp = new THREE.Vector3();
  part.update = (ts, dt) => {
    prev?.(ts, dt);
    const g = part.group.position;
    crowd.update(ts, dt, false);
    crowdWaits(crowd, nc, [...trafficBoard.env, ...trafficBoard.lots], dt);
    const n0 = walkerSensor.n;
    for (let i = 0; i < specs.length; i++) { walkerSensor.x[n0 + i] = crowd.pos[i * 2] + g.x; walkerSensor.z[n0 + i] = crowd.pos[i * 2 + 1] + g.z; walkerSensor.y[n0 + i] = crowd.alt[i] + g.y; walkerSensor.shown[n0 + i] = crowd.shown[i] === 1; walkerSensor.hx[n0 + i] = crowd.head[i * 2]; walkerSensor.hz[n0 + i] = crowd.head[i * 2 + 1]; }
    walkerSensor.n = n0 + specs.length;
    for (const d of doors) {
      wp.set(MART.door.x + 0.65, 0, MART.door.mid).applyMatrix4(d.holder.matrixWorld);
      let near = false; for (let i = 0; i < walkerSensor.n && !near; i++) near = walkerSensor.shown[i] && Math.abs(walkerSensor.y[i] - wp.y) < 1.5 && Math.hypot(walkerSensor.x[i] - wp.x, walkerSensor.z[i] - wp.z) < 1.9;
      d.open += ((near ? 1 : 0) - d.open) * Math.min(1, dt * 3);
      d.leaves[0].position.z = 0.9 * d.open; d.leaves[1].position.z = -0.9 * d.open;
    }
  };
}

/**
 * ผิวน้ำของบึง (ชนิด swamp): ภาพแหนสุ่มคงที่ตามรหัสชิ้น (canvas) — แหนเขียวสด ด้าน · น้ำโล่งเขียวคล้ำ เงา
 * map = สี · roughnessMap = ภาพเดียวกัน (ช่อง G: แหนสว่าง = ด้าน, น้ำมืด = เงา) · น้ำโล่งกระเพื่อมด้วยคลื่นไซน์เล็ก ๆ ใน shader (เวลาจาก userData.time)
 */
function swampWater(w: number, d: number, id: number, dark: boolean): THREE.Mesh {
  let sd = (id * 374761393 + 668265263) >>> 0; const rnd = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
  const S = 512, cv = document.createElement("canvas"); cv.width = S; cv.height = Math.max(64, Math.round((S * d) / w)); const g = cv.getContext("2d")!;
  g.fillStyle = dark ? "#0d1a14" : "#1f3a2c"; g.fillRect(0, 0, cv.width, cv.height);
  // หย่อมแหน: วงกลมนุ่มซ้อนกันหลายชั้น คลุมราวสองในสามของผิวน้ำ
  for (let i = 0; i < 260; i++) { const x = rnd() * cv.width, y = rnd() * cv.height, r = 10 + rnd() * 46, gr = g.createRadialGradient(x, y, 0, x, y, r); const c = dark ? "58,92,40" : (130 + Math.floor(rnd() * 35)) + "," + (180 + Math.floor(rnd() * 25)) + "," + (60 + Math.floor(rnd() * 25)); gr.addColorStop(0, "rgba(" + c + ",0.95)"); gr.addColorStop(0.7, "rgba(" + c + ",0.75)"); gr.addColorStop(1, "rgba(" + c + ",0)"); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); }
  for (let i = 0; i < 1400; i++) { g.fillStyle = dark ? "rgba(70,110,50,0.8)" : "rgba(190,230,110,0.85)"; g.fillRect(rnd() * cv.width, rnd() * cv.height, 1.5, 1.5); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const rough = new THREE.CanvasTexture(cv);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughnessMap: rough, roughness: 1, metalness: 0 });
  const time = { value: 0 }; mat.userData.time = time; mat.userData.base = 1;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = "varying vec3 vSwW;\n" + sh.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vSwW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "uniform float uTime; varying vec3 vSwW;\n" + sh.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { float open = 1.0 - smoothstep(0.35, 0.55, roughnessFactor);
        vec2 p = vSwW.xz; float t = uTime;
        vec2 gw = vec2(cos(p.x * 3.1 + t * 1.7) + 0.6 * cos(p.x * 5.3 - p.y * 2.1 + t * 2.3), cos(p.y * 2.7 + t * 1.3) + 0.6 * cos(p.y * 6.1 + p.x * 1.7 - t * 2.9)) * 0.045 * open;
        normal = normalize(normal + (viewMatrix * vec4(gw.x, 0.0, gw.y, 0.0)).xyz); }`);
  };
  const geo = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.userData.hide = "tree"; mesh.matrixAutoUpdate = false;
  return mesh;
}

/** ภาพย่อของของวางรอบแคมปัสแต่ละชนิด สำหรับแถบคลังของโหมดแก้ไข (data URL ของ PNG พื้นโปร่งใส) — ชนิดที่ปรับขนาดได้วาดเป็นชิ้นตัวอย่างขนาดย่อม · {} เมื่อเปิด WebGL ไม่ได้ */
export function renderCampusThumbs(types: string[], size = 144): Record<string, string> {
  const out: Record<string, string> = {};
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return out; }
  renderer.setPixelRatio(1); renderer.setSize(size, size, false);
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 120);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a94a3, 0.85 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.9 * Math.PI); sun.position.set(3, 6, 5); scene.add(sun);
  for (const type of types) {
    const def = CAMPUS_PROP_BY_TYPE[type]; if (!def) continue;
    const w = def.size === "none" ? def.w : Math.min(def.w, 9), d = def.size === "area" ? Math.min(def.d, 7) : def.d;
    const part = buildCampusProps([{ id: 0, type, x: 0, z: 0, rotation: 0, w, d }], false); scene.add(part.group);
    const half = Math.max(w, d, def.h) * 0.74;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.updateProjectionMatrix();
    cam.position.set(18, 16 + def.h / 2, 24); cam.lookAt(0, def.h / 2 - 0.25, 0);
    renderer.render(scene, cam); out[type] = renderer.domElement.toDataURL("image/png");
    scene.remove(part.group); part.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) { (x as THREE.MeshLambertMaterial).map?.dispose(); x.dispose(); } });
  }
  renderer.dispose(); renderer.forceContextLoss();
  return out;
}
