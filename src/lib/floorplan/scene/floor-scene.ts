/**
 * ฉาก 3 มิติของหน้า /network/floorplan (แบบ C "ตึกจำลอง" — docs/mockups/floorplan-nx-minimal-c.html)
 * ทรงทึบมีแสงเงาทุกระดับ: แคมปัส (ตึกซ้อนชั้น เปิดหลังคาชั้นบนสุด) → กล้องบินเข้าอาคาร ชั้นกางออก → เลือกชั้น ชั้นบนลอยหลบ
 * ในชั้นมีผนังห้องพร้อมช่องประตู โต๊ะทำงาน และคนที่นั่งโต๊ะแล้วลุกเดินไปห้องอื่นวนไปมา · สีตามโหมดมืด/สว่างของแอป (setDark)
 * ใช้ฝั่งเบราว์เซอร์เท่านั้น: src/components/network/floor-stage.tsx โหลดไฟล์นี้ด้วย dynamic import แล้วเรียก mountFloorScene()
 *
 * หน้าจอเป็นผู้ถือสถานะ (อาคาร ชั้น มุมมอง สิ่งที่กำลังวาง) — ฉากแจ้งการกดผ่าน events แล้วรอ setView/setPins/setDesks
 * ปุ่มและป้ายเป็น HTML ที่หน้าจอวาดไว้ใน overlay: ลูกแต่ละตัวบอกตำแหน่งด้วย data-at แล้วฉากย้ายให้ทุกเฟรม
 *   data-at="<อาคาร>|<ชั้น>|<x>|<y>|<z>" (พิกัดในแผ่นชั้น หน่วยเดียวกับ toLocal) หรือ "hub" / "isp" · data-an = จุดยึด เช่น "-50%, -100%"
 *   ปุ่มหมุดใส่ data-pid — ลากได้เมื่อ view.canMove (ฉากแจ้ง onMove ตอนปล่อย และกลืน click หลังลาก)
 *   ป้ายที่ใส่ data-fit ถูกซ่อนเมื่อทับปุ่ม/ป้ายที่ไม่มี data-fit (ป้ายอาคาร หมุด) หรือทับป้าย data-fit ตัวที่วางไปก่อน (ชื่อห้องเล็ก ๆ ที่อยู่ติดกัน ชื่อซอย)
 *
 * ของวาง (เฟอร์นิเจอร์/อุปกรณ์จากคลัง ../props.pure.ts): รวมเข้า mesh ของชั้นเหมือนโต๊ะ กดได้ผ่านกล่องล่องหน (propHits) · view.ghost = เงาตัวอย่างที่ตามเคอร์เซอร์ตอนกำลังวาง
 *   เลื่อนมุมมอง (pan): ลากตอน view.pan · Shift+ลาก · ลากด้วยปุ่มขวาหรือปุ่มกลาง · handle.panBy — เลื่อนจุดที่กล้องมองไปตามพื้น ไม่เกิน PAN_MAX จากจุดตั้งต้นของมุมมองนั้น
 *   ตำแหน่งที่วางปัดลงตาราง PROP_SNAP · setSelected วาดแผ่นเรืองใต้ของที่เลือก (ไม่สร้างฉากใหม่)
 *
 * สภาพแวดล้อมของแคมปัส (ถนน ลานจอด บ้านข้างเคียง เสาไฟ) และผิวนอกของอาคาร (building.skin) อยู่ใน campus-env.ts — สร้างเมื่อมีอาคารที่มี skin
 *   ผิวนอกเห็นเฉพาะระดับแคมปัส สภาพแวดล้อมจางลงเมื่อเข้าอาคาร · ป้ายที่ใส่ data-at="w|<x>|<y>|<z>" ยึดกับพิกัดของแคมปัส (จุดกำเนิด = อาคารแกนกลาง)
 *
 * รายละเอียดในชั้น: สีพื้นตามชนิดห้อง (room.floor) · บานประตูเปิดเมื่อมีคนเดินเข้าใกล้ (InstancedMesh ต่อชั้น) · ของบนโต๊ะ · ไฟสถานะเหนือของวางที่ผูกทะเบียน (prop.tone — ข้อมูลจริงจากทะเบียน)
 *
 * ภาพประกอบ ไม่ใช่ข้อมูล: เส้นจากหมุดเข้าแกนสาย ท่อสายใต้ดินระหว่างอาคาร จุดวิ่ง และ**การเดินของคน** (ระบบไม่รู้ว่าใครอยู่ที่ไหนจริง)
 * สิ่งที่เป็นข้อมูลจริง: ตำแหน่งห้อง หมุด โต๊ะ และโต๊ะไหนมีคนนั่ง · เส้นทางเดินและช่องประตูมาจาก floor-walk.pure.ts (แหล่งเดียว)
 * ตัวคน (แขนขา ท่าเดิน ท่านั่ง การหันตัว) อยู่ใน people.ts + ../person-pose.pure.ts — ไฟล์นี้แค่ส่งเส้นทางและที่นั่งให้
 * ความเร็ว: ชิ้นส่วนนิ่งของแต่ละชั้น (ผนัง โต๊ะ จอ เก้าอี้) ถูกรวมเป็น mesh เดียวต่อวัสดุ และคนใช้ InstancedMesh — วัดบน GTX 1650 SUPER โต๊ะ 260 ตัว
 * แบบแยกชิ้นได้ 33–71 ms ต่อเฟรม ห้ามกลับไปสร้าง Mesh ต่อชิ้น · โต๊ะกดได้ผ่านกล่องล่องหน (deskHits) ไม่ใช่ตัวโต๊ะที่รวมแล้ว
 * สีในไฟล์นี้เป็นสีของฉาก (three.js รับ var() ไม่ได้) — สีชนิดอุปกรณ์มาจาก CAT_SWATCH ชุดเดียวกับ --rk-cat-* ของหน้าเว็บ
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CAT_SWATCH, hexFor } from "@/lib/room-palette";
import { DOOR_W, nearestWallRun, PLATE_D, PLATE_W, plateScale, type PlateSize, type Pt, type WalkSolid, type WallRun } from "../floor-walk.pure";
import { WALK_SPEED } from "../person-pose.pure";
import { PROP_BY_TYPE, PROP_COLORS, PROP_SNAP, type PropMat } from "../props.pure";
import { buildRealExteriors, EAVE_LIGHTS, REAL_HOME, type RealCode } from "./exterior-real";
import { buildBuildingSkin, buildCampusEnv, buildCampusProps, campusLand, tickVehicleLod, type EnvPart } from "./campus-env";
import { campusDecor, DECOR_FILES, isShared, campusModelsReady, loadCampusModels, loadDetailModels, loadVehicleHQ, modelDetail, setModelDetail, vehicleHQWarmSet, onDecorReady, onHQModelsReady, setVehicleEnvironment, setVehicleNight, setVehicleUltra } from "./campus-models";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CAMPUS_PROP_BY_TYPE, CAMPUS_SNAP, campusDragsDirect, isCampusGround, pickCampusProp, type CampusProp } from "../campus-props.pure";
import { buildCrowd, type Crowd, type PersonSpec } from "./people";
import { buildPropGroup, propGeometries } from "./prop-mesh";
import { FLOOR_FINISH_TILE, wallFinishColor } from "../finishes.pure";
import { floorFinishTexture } from "./finishes";
import type { UltraEngine, UltraTier } from "./ultra";
import { compileSafe, precompileVariant } from "./compile-safe";

export type SceneCat = "ap" | "sw" | "cam" | "acc" | "tel";
export type SceneAccent = SceneCat | "ctl";
/** runs = แนวผนังพร้อมช่องเปิดของห้อง (floor-walk.pure.ts roomWallRuns — ชุดเดียวกับที่ใช้กันทางเดิน) · rects = แผ่นพื้นของห้อง (ห้องตัดมุมมีสองแผ่น) */
export interface SceneRoom { x: number; y: number; w: number; h: number; kind: string; accent: SceneAccent | null; runs: WallRun[]; rects: WalkSolid[]; /** ชนิดพื้น (floor-view.pure.ts roomFloorKindOf) */ floor?: string | null; /** วัสดุพื้นและสีผนังที่ผู้ใช้เลือก (finishes.pure.ts) — มาก่อนชนิดพื้นที่เดาจากชื่อ */ floorFinish?: string | null; wallFinish?: string | null }
/** pos = ตำแหน่งกึ่งกลางอาคารบนพื้นแคมปัส · cut = ผังตัดมุมล่างขวา (อาคาร 115) · core = อาคารที่ท่อสายใต้ดินทุกเส้นวิ่งเข้าหา */
/** rot = มุมหมุนของอาคารรอบแกนตั้ง (เรเดียน) · skin = รหัสแบบผิวนอกใน campus-env.ts (ไม่มี = ไม่วาดผิวนอก) */
/** outlines = เส้นรอบอาคารที่ผู้ใช้ตั้งต่อชั้น (สัดส่วน 0..1 · null = ใช้รูปเดิม) · partitions = ผนังกั้นอิสระต่อชั้น (สัดส่วน 0..1) */
export interface SceneBuilding { pos: [number, number]; cut: boolean; core: boolean; floors: SceneRoom[][]; rot?: number; skin?: string | null; /** ขนาดจริงของอาคาร (เมตร) — ไม่ใส่หรือ 26 × 15 = ไม่ยืด · กลุ่มของชั้นถูกยืดตามสัดส่วนนี้ ส่วนคน โต๊ะ ของวาง บานประตู หมุด ถูกแปลงกลับให้ขนาดเท่าเดิม */ size?: PlateSize | null; outlines?: ([number, number][] | null)[]; partitions?: { x1: number; y1: number; x2: number; y2: number }[][] }
export interface ScenePin { pid: number; b: number; f: number; x: number; y: number; cat: SceneCat }
/** walk = เส้นทางเดินไป-กลับของคนที่โต๊ะนี้ (สัดส่วน 0..1 เริ่มที่ที่นั่ง) · null = ไม่มีคนนั่ง หรือหาเส้นทางไม่ได้ */
/**
 * screen = สถานะคอมของคนที่นั่งโต๊ะนี้จาก Agent: on = ส่งข้อมูลล่าสุดไม่นาน (จอสว่าง + ไฟเขียว) · off = เงียบไป (จอดับ) · null = ไม่มี Agent (จอสีกลาง)
 * trip = คนของโต๊ะนี้ขึ้นลิฟต์/บันไดไปชั้น tripF: walk พาไปหน้าลิฟต์ของชั้นตัวเอง แล้วโผล่ที่ชั้น tripF เดินตาม trip (เริ่มหน้าลิฟต์) ก่อนกลับ
 */
export interface SceneDesk { id: number; b: number; f: number; x: number; y: number; rotation: number; occupied: boolean; walk: Pt[] | null; screen?: "on" | "off" | null; trip?: Pt[] | null; tripF?: number;
  /** เลขโต๊ะของคู่สนทนา: สองคนนี้เดินไปเจอกันที่ปลายทาง (walk ของทั้งคู่จบใกล้กัน) ยืนหันหน้าคุยกัน แล้วแยกย้ายพร้อมกัน — ฉากปรับเวลาให้ตรงกัน */ chatWith?: number;
  /** เส้นทางอื่นของคนนี้ (สัดส่วน 0..1 เริ่มที่ที่นั่ง) — ฉากสลับเส้นทางทีละรอบ (ไม่ใช้กับคนที่ข้ามชั้นหรือมีคู่สนทนา) */ walks?: Pt[][] }
/** ลูกค้าเดินไล่จุดตรวจในชั้น: legs = ช่วงเดินต่อกัน (สัดส่วน 0..1) หยุดที่ปลายแต่ละช่วง · wait = เวลาที่ไม่อยู่ในฉากก่อนรอบใหม่ */
export interface SceneTour { b: number; f: number; legs: Pt[][]; wait: number; ph: number; look: number }
/**
 * เจ้าหน้าที่ประจำจุดของของวาง (พิกัดเป็นสัดส่วน 0..1): นั่งที่ seat หัน yaw · side = ที่ยืนข้างเก้าอี้ · routes = เส้นทางที่สลับไปทีละรอบ (เริ่มใกล้ side)
 * hide = หายไปที่ปลายทาง (ขึ้นลิฟต์ไปส่งเอกสาร) · face = หันหน้าเข้าหาจุดนี้ที่ปลายทาง (คุยกับเจ้าหน้าที่อีกจุด) · hold = จุดยืนของลูกค้าหน้าจุดนี้ มีลูกค้าอยู่ = ยังไม่ลุก
 */
export interface SceneStaff { seat: Pt; side: Pt; yaw: number; shirt: number; routes: { pts: Pt[]; hide?: boolean; face?: Pt }[]; hold?: Pt }
/** ของวางจากคลัง: x, y = จุดกลาง (สัดส่วน 0..1) · rotation 0/90/180/270 · scale 0.5–2 */
export interface SceneProp { id: number; b: number; f: number; x: number; y: number; type: string; rotation: number; scale: number; /** ล็อก = ไม่รับการกดและการลากในฉาก */ locked?: boolean; /** มี = เจ้าหน้าที่เป็นคนในฉาก ไม่ปั้นติดกับของ */ staff?: SceneStaff[]; /** สถานะของเครื่องที่ผูกทะเบียน (props.pure.ts propTone) — ไม่มี = ไม่ได้ผูก */ tone?: "ok" | "warn" | "crit" | null }
/** ghost = ของที่กำลังจะวาง (ใช้คู่กับ armed) — ฉากวาดเงาตัวอย่างตามเคอร์เซอร์ และ onPlace คืนตำแหน่งที่ปัดลงตารางแล้ว */
export interface SceneView { b: number | null; f: number | null; stacked: boolean; top: boolean; spin: boolean; armed: boolean; canMove: boolean; ghost?: { type: string; rotation: number; scale: number } | null; /** ลากเพื่อเลื่อนมุมมองแทนการหมุน */ pan?: boolean;
  /** จุดบนชั้นที่เปิดอยู่ (สัดส่วน 0..1) ที่ให้กล้องบินเข้าไปใกล้ — ใช้ตอนเลือกอุปกรณ์จากรายการ */ focus?: { x: number; y: number } | null;
  /** แสดงวงรัศมีสัญญาณโดยประมาณรอบ Access Point */ wifi?: boolean;
  /** กำลังวางประตู/หน้าต่างกว้าง width หน่วย: ฉากวาดเงาตัวอย่างดูดเข้าผนังที่ใกล้เคอร์เซอร์ที่สุด กดแล้วเรียก onOpening */ wall?: { width: number } | null;
  /** ช่องเปิดที่เลือกอยู่ (ลำดับห้องของชั้น + ลำดับช่องของห้อง) — ฉากวาดกรอบเน้น */ selOpening?: { room: number; i: number } | null;
  /** ระดับแคมปัส: กำลังวางของ (เงาตัวอย่างตามเคอร์เซอร์บนพื้น กดแล้วเรียก onCampusPlace) · selCampus = ของที่เลือกอยู่ (วาดกรอบเน้น) */
  campusGhost?: { w: number; d: number; h: number; rotation: number } | null; selCampus?: number | null;
  /** โหมดแก้ไข: การกดในฉากไม่พาเปลี่ยนระดับ (ไม่เรียก onBuilding / onFloor) — กดอาคารที่ระดับแคมปัสเรียก onBuildingPick แทน · นอกโหมดแก้ไข ของรอบแคมปัสและประตู/หน้าต่างกดเลือกไม่ได้ */
  edit?: boolean;
  /** ความสูงผนังของชั้นที่เปิดอยู่: none = พื้นอย่างเดียว · half = ผนังครึ่ง (WALL_H ค่าเดิม) · full = ผนังเต็ม (สองเท่า) */
  walls?: "none" | "half" | "full";
  /** ทั้งอาคาร: แสดงผิวนอกของอาคารที่เปิดอยู่ (ชั้นซ้อนถี่แบบระดับแคมปัส) แทนชั้นที่กางออก — กดในฉากไม่ทำอะไร */
  shell?: boolean;
  /** โต๊ะที่เลือกอยู่ (ลากเพื่อย้ายได้ในโหมดแก้ไข — ของวางที่เลือกส่งทาง setSelected) */
  selDesk?: number | null;
  /** ระดับอาคาร: ทุกชั้นวางเรียงข้างกันบนพื้นเดียว (เรียงระนาบเดียว) */
  flat?: boolean }
/**
 * แสงและอากาศของฉาก (ผู้ใช้ปรับเองจากแผง "แสงและอากาศ"): az = ทิศของดวงอาทิตย์ (องศา 0 = ใต้ · 90 = ตะวันออก · -90 = ตะวันตก) · el = ความสูงของดวงอาทิตย์ (องศา)
 * sun / amb = ตัวคูณความเข้มแสงแดดและแสงเติมในเงา · weather: clear ฟ้าโปร่ง · cloudy มีเมฆ (แดดอ่อน) · rain ฝนตก (เม็ดฝน + หมอกบาง) · fog หมอก
 */
/** ความคืบหน้าของการเปิดฉากครั้งแรก (ภาพโหลดแบบ B — แถบบางขอบบน + ป้ายมุมล่าง ไม่บังการกด · เปลี่ยนจาก A 2569-10-17) · done = วาดเฟรมแรกของฉากครบแล้ว */
export interface SceneLoad { pct: number; step: string; done: boolean }
export interface SceneAtmos { az: number; el: number; sun: number; amb: number; weather: "clear" | "cloudy" | "rain" | "fog" }
export const ATMOS_DEFAULT: SceneAtmos = { az: 54, el: 54, sun: 1, amb: 1, weather: "clear" };
export interface FloorSceneEvents {
  onBuilding(b: number): void;
  onFloor(b: number, f: number): void;
  /** กดบนพื้นของชั้นที่เปิดอยู่ตอน view.armed — x, y เป็นสัดส่วน 0..1 ของแผ่นชั้น */
  onPlace(x: number, y: number): void;
  onMove(pid: number, x: number, y: number): void;
  onDesk(id: number): void;
  /** กดของวาง · null = กดพื้นว่างของชั้นที่เปิดอยู่ (เลิกเลือก) */
  onProp?(id: number | null): void;
  /** กดผนังตอน view.wall — room = ลำดับห้องของชั้น · pos = จุดกลางช่องตามแนวผนังด้านนั้น 0..1 */
  onOpening?(room: number, side: "n" | "e" | "s" | "w", pos: number): void;
  /** กดประตู/หน้าต่างที่วางไว้ (i = ลำดับช่องของห้อง ตาม WallGap.i) */
  onOpeningPick?(room: number, i: number): void;
  /** ระดับแคมปัส: กดพื้นตอน view.campusGhost (x, z = เมตรบนพื้นแคมปัส ปัดลงตารางแล้ว) · กดของที่วางไว้ (null = กดที่ว่าง) */
  onCampusPlace?(x: number, z: number): void;
  onCampusProp?(id: number | null): void;
  /** โหมดแก้ไขที่ระดับแคมปัส: กดอาคาร (ไม่เข้าอาคาร — ใช้เลือกอาคารที่จะขยับ) */
  onBuildingPick?(b: number): void;
  /** โหมดแก้ไขที่ระดับแคมปัส: กดชิ้นส่วนที่ปั้นติดผิวนอกของอาคาร (รหัสใน campus-props.pure.ts BUILTIN_PARTS) */
  onPartPick?(part: string): void;
  /** โหมดแก้ไขที่ระดับแคมปัส: ลากชิ้นที่เลือกอยู่ไปวางที่ใหม่ (x, z = เมตรบนพื้นแคมปัส ปัดลงตารางแล้ว) */
  onCampusMove?(id: number, x: number, z: number): void;
  /** โหมดแก้ไขในชั้น: ลากของวางหรือโต๊ะที่เลือกอยู่ไปวางที่ใหม่ (x, y = สัดส่วน 0..1 ปัดลงตารางแล้ว) */
  onPropMove?(id: number, x: number, y: number): void;
  onDeskMove?(id: number, x: number, y: number): void;
}
export interface FloorSceneHandle {
  setView(v: SceneView): void;
  setContent(pins: ScenePin[], desks: SceneDesk[], props?: SceneProp[], tours?: SceneTour[]): void;
  /** เปลี่ยนข้อมูลห้อง/ผนัง/ช่องเปิดของอาคารชุดเดิม (จำนวนอาคารและชั้นเท่าเดิม) แล้วสร้างฉากใหม่โดยมุมกล้องไม่ขยับ */
  setBuildings(next: SceneBuilding[]): void;
  /** ของวางระดับแคมปัส (กำแพง ลานจอด ฯลฯ) — สร้างเฉพาะกลุ่มนี้ใหม่ ฉากที่เหลือไม่แตะ */
  setCampusProps(list: CampusProp[]): void;
  setSelected(propId: number | null): void;
  setDark(dark: boolean): void;
  /** ไฟในอาคารเปิดอยู่ไหม — เปิดตอนฉากเป็นกลางคืน: ภายในชั้นใช้สีชุดสว่าง และดาวน์ไลท์มีวงแสงบนพื้น */
  setLights(on: boolean): void;
  /** โมเดลละเอียด: false = รถ ร้านในปั๊ม ของตกแต่ง สุนัข เป็นรูปทรงสำรอง (poly) ไม่โหลดไฟล์ · true = โหลดเบื้องหลังแล้วสลับครั้งเดียวเมื่อครบ */
  setDetail(on: boolean): void;
  /** ชิ้นส่วนติดอาคารที่ผู้ใช้เอาออกจากผัง (ซ่อน) */
  setHiddenParts(list: string[]): void;
  /** แสงและอากาศ — ปรับในฉากเดิม ไม่สร้างฉากใหม่ */
  setAtmos(a: SceneAtmos): void;
  zoomBy(factor: number): void;
  /** เลื่อนมุมมองตามแนวจอ หน่วยพิกเซล (บวก = ภาพเลื่อนไปทางขวา / ลง) */
  panBy(dx: number, dy: number): void;
  resetView(): void;
  /** มุมกล้องรอบแกนตั้ง (เรเดียน · 0 = กล้องอยู่ทางใต้ มองไปทางเหนือ) — ใช้แปลงลูกศร "ตามที่เห็นบนจอ" เป็นทิศบนพื้น */
  yaw(): number;
  /** ภาพของมุมที่ดูอยู่เป็น PNG (ไม่รวมป้ายและปุ่มที่เป็น HTML) */
  snapshot(): Promise<Blob | null>;
  /** เพดานของ devicePixelRatio (2 = สูง · 1.25 = สมดุล · 0.75 = ประหยัด) */
  setQuality(maxRatio: number): void;
  /** ซ่อนของในฉากตามชนิด (HideKind ใน campus-env.ts: tree · house · car · people) — ไม่สร้างฉากใหม่ */
  setHideKinds(kinds: string[]): void;
  /** เฟรมต่อวินาทีที่วาดจริง (เฉลี่ยทุกครึ่งวินาที) — 0 = ยังไม่ได้วาด / ฉากพ้นจอ */
  fps(): number;
  /**
   * โหมด Ultra (scene/ultra.ts): 0 = ปิด · 1–3 = ระดับ A/B/C — ครั้งแรกโหลดลายผิวและท้องฟ้า (~4.6 MB) ก่อน ระหว่างนั้นฉากเป็นภาพปกติ
   * คืน false = โหลดไม่สำเร็จ (ฉากยังเป็นภาพปกติ)
   */
  setUltra(tier: 0 | UltraTier): Promise<boolean>;
  /**
   * ถ่ายภาพสวย (ขั้นที่ 5): ภาพนิ่งคุณภาพสูงสุดของมุมที่ดูอยู่ผ่านเส้นทาง Ultra (ลายผิว AO เต็มความละเอียด เงา 8K ภาพสะท้อนเต็ม) → PNG ไม่มีป้าย
   * size "screen" = ขนาดกล่องฉากจริง (วาด 2 เท่าแล้วย่อ ขอบเนียน) · "4k" = 3840 × 2160 · null = ถ่ายไม่สำเร็จ
   */
  photo(size: "screen" | "4k"): Promise<Blob | null>;
  /** โหมดนำเสนอ (ระดับแคมปัส): เล็งกล้องที่อาคาร b แล้วหมุนช้ารอบอาคารนั้นเรื่อย ๆ · null = กลับมุมแคมปัสปกติ */
  setShowcase(b: number | null): void;
  dispose(): void;
}
interface Els { view: HTMLElement; canvas: HTMLCanvasElement; overlay: HTMLElement }

export { PLATE_W, PLATE_D };
export const WALL_H = 1.5, PIN_H = 2.4, DESK_LABEL_H = 1.75;
/** สัดส่วน 0..1 บนแผ่นชั้น → พิกัดในแผ่น (ใช้คู่กับ data-at) */
export const toLocal = (x: number, y: number): [number, number] => [x * PLATE_W - PLATE_W / 2, y * PLATE_D - PLATE_D / 2];

const GAP_CAMPUS = 1.95, GAP_OPEN = 9, GAP_STACK = 4, RISER_X = -5.8, RISER_Z = -4.6, UNDER_Y = -6, WALL_T = 0.16;
/** เฟอร์นิเจอร์เทียบกับตัวคน (person-pose.pure.ts): ผิวโต๊ะ · ผิวเบาะ (HIP_SEAT = ค่านี้ + ครึ่งความหนาต้นขา) · ระยะเก้าอี้จากกลางโต๊ะ · ระยะที่ยืนข้างเก้าอี้ */
const DESK_TOP = 0.66, CHAIR_SEAT_H = 0.38, SEAT_Z = 0.62, STAND_SIDE = 0.62;
const TREES: [number, number][] = [[-52, -30], [-50, 2], [-30, 38], [16, 40], [58, -8], [52, 30], [-12, -42], [30, -42], [-58, 26], [60, -34], [-28, 4]];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function palette(dark: boolean) {
  const cat: Record<SceneAccent, number> = {
    ap: hexFor(CAT_SWATCH.ap, dark), sw: hexFor(CAT_SWATCH.switch, dark), cam: hexFor(CAT_SWATCH.cctv, dark),
    acc: hexFor(CAT_SWATCH.rack, dark), tel: hexFor(CAT_SWATCH.ipphone, dark), ctl: hexFor(CAT_SWATCH.control, dark),
  };
  const fixed = {
    chair: 0x2f7fd6, shoe: 0x23262b, skin: [0xf1d3b3, 0xe3b98f, 0xc9946a], hair: [0x1c1a19, 0x3a2a1e, 0x5b4030, 0x8d8d92],
    shirt: [0x1f9d7a, 0xd9534f, 0xe0a526, 0x4b7bd8, 0xf2f3f5, 0x8b5fbf], pants: [0x2b3445, 0x4a4f5a, 0x8a7a5c, 0x1f2a44],
  };
  return dark
    ? { ...fixed, cat, door: 0x6b5a45, floors: { lab: 0x1f3a3c, meeting: 0x4a3f30, server: 0x232c3d, wc: 0x1f3247, ward: 0x24382a, store: 0x37332b, pantry: 0x3d3324 } as Record<string, number>, line: 0x9aa6ba, strong: 0xf4f5f7, plate: 0x222834, grid: 0x262b33, dim: 0x5d6370, ground: 0x0d1015, wall: 0x3b4453, shell: 0x4a5566, trim: 0x36d39f, desk: 0x7a6a55, mon: 0x0b0e12, screen: 0x58c7ff, tree: 0x1f7a58, trunk: 0x5a4632, hemi: 0.55, sun: 0.75 }
    : { ...fixed, cat, door: 0xb89468, floors: { lab: 0xd3ecea, meeting: 0xe2cfa6, server: 0xb9c3d3, wc: 0xcfe2f4, ward: 0xdcecd3, store: 0xe5dfd0, pantry: 0xf0dfbf } as Record<string, number>, line: 0x566070, strong: 0x0f1419, plate: 0xfbfcfd, grid: 0xcdd4de, dim: 0x9aa5b5, ground: 0xe6ede7, wall: 0xdde3e9, shell: 0xcbd3dc, trim: 0x12a37d, desk: 0xd8c7a6, mon: 0x1a2028, screen: 0x2b8fe0, tree: 0x35a87c, trunk: 0x8a6a48, hemi: 0.72, sun: 1.05 };
}

type Mat = THREE.Material & { opacity: number };
interface FloorG { g: THREE.Group; b: number; f: number; mats: Mat[]; plate: THREE.Mesh; deskHits: THREE.Mesh[]; propHits: THREE.Mesh[]; openHits: THREE.Mesh[]; a: number; /** ผนัง คิ้ว กระจก บานประตู ของชั้น (ยืดหรือซ่อนตาม view.walls) · wk = สัดส่วนความสูงที่ใช้อยู่ (1 = WALL_H) */ walls: THREE.Object3D[]; wk: number; /** 1 / สัดส่วนการยืดของชั้น ตามแกน x และ z */ ix: number; iz: number; /** ข้อมูลทั้งหมดที่ใช้สร้างชั้นนี้ (build › floorSig) — เท่าเดิม = ใช้ชั้นเดิมซ้ำ ไม่สร้างใหม่ */ sig: string }
/** ระยะไกลสุดที่เลื่อนจุดมองออกจากกลางฉากได้ (เมตร) — ครอบลานจอดและอาคารที่ผู้ใช้ย้ายเอง */
/** ครอบปั๊มบางจากที่หน้าซอยทางเหนือ (z ~ −540 — campus-env ROAD44_Z) */
const PAN_MAX = 560;
/** ระดับแคมปัสซูมเข้าได้จนกล้องห่างจุดที่มองเท่านี้ (เมตร) — เข้าไปยืนดูในร้านกาแฟได้ · ระดับอาคาร/ชั้นคงเพดานซูม 4 เท่า */
const CLOSE_MIN = 1.5, CLOSE_LIFT = 1.4;
/** ผิวนอกของอาคารที่ระดับแคมปัสยืดแนวตั้งให้เท่าความสูงจริง (ชั้นละ ~3.4 ม.) — ชั้นข้างในซ้อนถี่กว่า (GAP_CAMPUS) แต่ผิวนอกบังไว้ */
const SKIN_Y = 1.75;
/** ตั้งความทึบของวัสดุ — สลับ transparent ต้องสั่ง needsUpdate ด้วย ไม่งั้น shader ที่คอมไพล์แบบทึบจะบังคับ alpha = 1 (วัสดุดูทึบทั้งที่ opacity ลดแล้ว) */
function setAlpha(m: Mat, o: number) {
  const t = o < 0.995;
  if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
  m.opacity = o;
}
const snapL = (v: number) => Math.round(v / PROP_SNAP) * PROP_SNAP;

export function mountFloorScene(els: Els, buildings: SceneBuilding[], initialPins: ScenePin[], initialDesks: SceneDesk[], events: FloorSceneEvents, opts: { reduceMotion: boolean; dark: boolean; /** ไฟในอาคารตอนเปิดฉาก — ส่งมาตั้งแต่แรก ไม่งั้นหน้าเว็บสั่ง setLights ตามมา = สร้างฉากซ้ำทั้งชุดระหว่างโหลด */ lights?: boolean; /** โมเดลละเอียด (false = poly ทั้งหมด — ระดับภาพ "ต่ำ") · ค่าเริ่ม true */ detail?: boolean; props?: SceneProp[]; tours?: SceneTour[]; campusProps?: CampusProp[]; onLoad?: (p: SceneLoad) => void }): FloorSceneHandle | null {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: els.canvas, antialias: true, alpha: true }); } catch { return null; }
  // ตั้งก่อนวาด/คอมไพล์อะไรทั้งนั้น (เดิมตั้งหลัง PMREMGenerator = ตอนเปิดหน้ารออ่าน log ~1 วิ วัดบน production 2569-10-17)
  renderer.debug.checkShaderErrors = false;
  /** แผนที่สะท้อนให้สีรถบริษัทแบบคมชัด (วัสดุ PBR ของไฟล์) — สร้างครั้งเดียวตอนสลับเป็นโมเดลละเอียด (applyDetail) ไม่ใช่ตอนเปิดฉาก: คอมไพล์และวาด cubemap บล็อกหน้า · ไม่ได้ใช้เป็นแสงของทั้งฉาก */
  let vehEnvMade = false;
  const ensureVehicleEnv = () => { if (vehEnvMade) return; vehEnvMade = true; const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(); setVehicleEnvironment(pm.fromScene(room, 0.04).texture); room.dispose(); pm.dispose(); };
  // three 0.18x เลิกใช้ PCFSoftShadowMap แล้ว (ตั้งไว้ก็ถูกเปลี่ยนเป็น PCF พร้อมคำเตือนใน console) — ตั้งเป็น PCF ตรง ๆ ภาพเท่าเดิม
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  // แผนที่เงาไม่ขึ้นกับมุมกล้อง (กรอบเงาตายตัว) ของที่ขยับมีแค่รถ คน ลิฟต์ — วาดเงาใหม่เฟรมเว้นเฟรม (frame) ลดคำสั่งวาดเกือบครึ่ง ภาพเท่าเดิม
  // ฉากเปลี่ยน (flush) วาดเงาใหม่ทันที
  renderer.shadowMap.autoUpdate = false;
  // ไม่อ่าน log ของ shader หลังคอมไพล์ — การอ่านบังคับให้รอคอมไพล์เสร็จทีละตัว (วัดได้ ~70 ms ต่อการสร้างฉากหนึ่งครั้ง)
  const { view: viewEl, overlay } = els, reduce = opts.reduceMotion;
  const cam = new THREE.PerspectiveCamera(34, 1, 0.5, 900), ray = new THREE.Raycaster(), v3 = new THREE.Vector3();
  let scene = new THREE.Scene(), dark = opts.dark, pins = initialPins, desks = initialDesks, quality = 2, dead = false, raf = 0;
  let floors: FloorG[] = [], lightsOn = opts.lights ?? false, hiddenParts = new Set<string>();
  const skyCache = new Map<string, THREE.CanvasTexture>();
  /** ultra = เครื่องวาดของโหมด Ultra ที่ใช้อยู่ (null = ภาพปกติ) · ultraKit = ตัวที่โหลดไว้แล้ว เปิดซ้ำไม่ต้องโหลดใหม่ */
  let ultra: UltraEngine | null = null, ultraKit: Promise<UltraEngine | null> | null = null, ultraGen = 0;
  let atmos: SceneAtmos = ATMOS_DEFAULT, hemiL: THREE.HemisphereLight | null = null, sunL: THREE.DirectionalLight | null = null, rainObj: THREE.LineSegments | null = null, fogOn = false;
  /** ใช้ค่าแสงและอากาศกับฉากปัจจุบัน · recompile = เปิด/ปิดหมอกต้องคอมไพล์ shader ของวัสดุใหม่ (หมอกเป็นค่าที่ฝังตอนคอมไพล์) */
  function applyAtmos(recompile: boolean) {
    const K = palette(dark), w = atmos.weather, ks = w === "clear" ? 1 : w === "cloudy" ? 0.45 : w === "rain" ? 0.3 : 0.5, ka = w === "cloudy" ? 1.12 : w === "rain" ? 0.95 : 1;
    // Ultra: แสงเติมส่วนใหญ่มาจากท้องฟ้า 360° (scene.environment) — ลดแสง Hemisphere ลง ไม่งั้นเงาจางและภาพขาวซีด
    if (hemiL) hemiL.intensity = K.hemi * Math.PI * atmos.amb * ka * (ultra ? 0.35 : 1);
    setVehicleUltra(!!ultra);
    ultra?.setAtmos(dark, w);
    if (sunL) {
      const a = (atmos.az * Math.PI) / 180, e = (clamp(atmos.el, 4, 88) * Math.PI) / 180;
      sunL.intensity = K.sun * Math.PI * atmos.sun * ks; sunL.position.set(150 * Math.cos(e) * Math.sin(a), 150 * Math.sin(e), 150 * Math.cos(e) * Math.cos(a)).add(sunL.target.position);
      sunL.color.setHex(atmos.el < 28 && !dark ? 0xffd2a0 : 0xffffff);
    }
    // ท้องฟ้าไล่สีตามช่วงเวลาและอากาศ [บน, ขอบฟ้า] — หมอกใช้สีขอบฟ้า จึงกลืนกับท้องฟ้า
    const low = atmos.el < 28, sky: [string, string] = dark ? (w === "clear" ? ["#070b1c", "#27274a"] : ["#0a0d16", "#1c212c"])
      : w === "fog" ? ["#cfd6dc", "#e3e8ec"] : w === "rain" ? ["#7f8b98", "#c3cbd2"] : w === "cloudy" ? ["#a3aeba", "#dde2e7"] : low ? ["#587cb4", "#ffcb97"] : ["#5f9ddb", "#dcecf9"];
    const skyKey = sky.join();
    let tex = skyCache.get(skyKey);
    if (!tex) { const cv = document.createElement("canvas"); cv.width = 4; cv.height = 256; const g2 = cv.getContext("2d")!, gr = g2.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, sky[0]); gr.addColorStop(0.62, sky[1]); gr.addColorStop(1, sky[1]); g2.fillStyle = gr; g2.fillRect(0, 0, 4, 256); tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; skyCache.set(skyKey, tex); }
    scene.background = tex;
    // Ultra กลางวัน: ฟ้าโปร่ง/มีเมฆ ใส่หมอกบางมากระยะไกล (170–440 ม.) สีเดียวกับขอบฟ้า — พื้นดินกลืนเข้ากับท้องฟ้า ไม่เห็นขอบแผ่นพื้นตัดเป็นเส้น
    const fogCol = new THREE.Color(sky[1]).getHex(), want = w === "fog" || w === "rain" || (!!ultra && !dark);
    scene.fog = w === "fog" ? new THREE.Fog(fogCol, 8, 115) : w === "rain" ? new THREE.Fog(fogCol, 40, 300) : ultra && !dark ? new THREE.Fog(fogCol, 170, 440) : null;
    if (recompile && want !== fogOn) scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; for (const x of Array.isArray(m) ? m : m ? [m] : []) x.needsUpdate = true; });
    fogOn = want;
    if (w === "rain" && !rainObj) {
      // เม็ดฝน: เส้นสั้น ๆ ในกล่องรอบจุดที่กล้องมอง ลายซ้ำทุก 35 หน่วยตามแนวตั้ง (frame เลื่อนลงแล้ววนกลับ)
      const pts: number[] = []; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 1500; i++) { const x = (rnd() - 0.5) * 260, z = (rnd() - 0.5) * 260, y = rnd() * 35; for (const k of [0, 35, 70]) pts.push(x, y + k, z, x + 0.12, y + k - 1.3, z); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      rainObj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: dark ? 0x8fa3b8 : 0xa9bfd2, transparent: true, opacity: 0.7, fog: false, depthWrite: false })); rainObj.frustumCulled = false; scene.add(rainObj);
    }
    if (rainObj) rainObj.visible = w === "rain";
  }
  const applyHidden = () => { for (const s of skinPick) for (const o of s.objs) if (o.userData.part) o.visible = !hiddenParts.has(o.userData.part as string); };
  let rings: { m: THREE.Mesh; fl: FloorG; ph: number }[] = [];
  let links: { m: THREE.Mesh; fl: FloorG; a: THREE.Vector3; mid: THREE.Vector3; c: THREE.Vector3; ph: number }[] = [];
  let risers: { m: THREE.Line; fl: FloorG }[] = [];
  let crowds: { fl: FloorG; crowd: Crowd }[] = [];
  /** บานประตู: x,z = จุดบานพับ · base = มุมที่บานขนานผนัง · k = ทิศที่บานเปิดเข้าห้อง · sx = สัดส่วนความยาวบาน · slide = บานเลื่อน (len = ระยะเลื่อน) · cx,cz = กลางช่อง */
  type Leaf = { x: number; z: number; base: number; k: number; sx: number; slide: boolean; len: number; cx: number; cz: number; a: number };
  let doorSets: { fl: FloorG; im: THREE.InstancedMesh; crowd: Crowd | null; doors: Leaf[]; inv?: THREE.Matrix4 }[] = [];
  let beacons: { m: THREE.Mesh; fl: FloorG; ph: number }[] = [];
  let wifiDiscs: { m: THREE.Mesh; fl: FloorG }[] = [];
  const WIFI_R = 8;
  const dm4 = new THREE.Matrix4();
  // ของวางระดับแคมปัส: กลุ่มแยกที่จุดกำเนิดของแคมปัส จางตามสภาพแวดล้อม · campGhost = เงาตัวอย่างตอนวาง · campSel = กรอบของชิ้นที่เลือก
  let campusProps = opts.campusProps ?? [], campusPart: (EnvPart & { hits: THREE.Mesh[] }) | null = null, campGhost: THREE.Mesh | null = null, campSel: THREE.Mesh | null = null, campHover: THREE.Mesh | null = null;
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.25), groundHit = new THREE.Vector3();
  /**
   * เปิดฉากครั้งแรก (ภาพโหลดแบบ B — ผู้ใช้เปลี่ยนจาก A 2569-10-17): ระหว่างนี้ของวางรอบแคมปัสยังไม่สร้าง — รอไฟล์โมเดลครบก่อนแล้วสร้างครั้งเดียว (boot ท้ายฟังก์ชัน)
   * เดิมสร้างทันทีด้วยรูปทรงสำรอง แล้วสร้างซ้ำทุกครั้งที่ไฟล์ชุดหนึ่งมาถึง (ของวาง · รถคมชัด · ของตกแต่ง) รอบละ 0.6–0.8 วิ บล็อกหน้าเว็บ (วัด 2569-10-16 ของวางจริง 138 ชิ้น)
   */
  let booting = true;
  /** ข้อมูลที่ของวางรอบแคมปัสชุดปัจจุบันสร้างจาก — build() ใช้ชุดเดิมต่อเมื่อไม่มีอะไรเปลี่ยน (รายการเป็นอาร์เรย์เดิม เทียบด้วยตัวอ้างอิง) */
  let campusSrc: { list: CampusProp[]; key: string } | null = null;
  const campusInput = () => {
    // ส่งสีคนให้ด้วย: ลานจอดมีรถขับเข้ามาจอด คนลงเดินเข้าโรงพยาบาล (ลดการเคลื่อนไหว = ไม่มี)
    const list = booting ? [] : campusProps;
    // ตัวอาคารเป็นกล่องกันทางของสุนัข (ไม่ใช่ของวาง) — พิกัดแคมปัส = พิกัดฉาก − envOrigin · ขยายขอบ 1 ม. เผื่อกันสาด/บันไดหน้าอาคาร
    const blockers = buildings.map((b) => ({ x: b.pos[0] - envOrigin.x, z: b.pos[1] - envOrigin.z, hw: (b.size?.[0] || PLATE_W) / 2 + 1, hd: (b.size?.[1] || PLATE_D) / 2 + 1, c: Math.cos(b.rot ?? 0), s: Math.sin(b.rot ?? 0) }));
    return { list, blockers, key: JSON.stringify([dark, reduce, modelDetail(), envOrigin.toArray(), blockers]) };
  };
  function buildCampus() {
    if (campusPart) { scene.remove(campusPart.group); stale.push(campusPart.group); }
    for (const m of [campGhost, campSel, campHover]) if (m) { scene.remove(m); stale.push(m); }
    const { list, blockers, key } = campusInput();
    campusSrc = { list, key };
    campusPart = buildCampusProps(list, dark, { people: palette(dark), still: reduce, blockers }); campusPart.group.position.copy(envOrigin); scene.add(campusPart.group);
    for (const e of envParts) e.reroute?.(list);   // คนเดินระหว่างตึกหลบของวางชุดใหม่
    // edge = เส้นขอบสว่างรอบกรอบ (วาดทับทุกอย่าง) — กรอบพื้นจางอย่างเดียวมองไม่เห็นตอนกลางคืน
    const mk = (o: number, edge = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: palette(dark).trim, transparent: true, opacity: o, depthWrite: false })); m.visible = false;
      if (edge) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: edge, depthTest: false })); e.renderOrder = 999; m.add(e); }
      scene.add(m); return m;
    };
    campGhost = mk(0.5); campSel = mk(0.22, 1); campHover = mk(0.1, 0.55); syncCampus();
  }
  /** กรอบจางของชิ้นที่จะถูกเลือกเมื่อกด (โหมดแก้ไขระดับแคมปัส) และรูปเคอร์เซอร์: move = กดค้างแล้วลากได้เลย · pointer = กดเพื่อเลือก */
  function hoverCampus(p: CampusProp | null, cursor = "") {
    viewEl.style.cursor = cursor;
    if (!campHover) return;
    campHover.visible = !!p && p.id !== view.selCampus;
    if (p) { const h = Math.max(CAMPUS_PROP_BY_TYPE[p.type]?.h ?? 1, 1.2) + 0.3; campHover.position.set(envOrigin.x + p.x, h / 2 - 0.25, envOrigin.z + p.z); campHover.scale.set(Math.max(p.w, 0.8) + 0.6, h, Math.max(p.d, 0.8) + 0.6); campHover.rotation.y = (p.rotation * Math.PI) / 180; }
  }
  function syncCampus() {
    if (!campGhost || !campSel) return;
    const lv = level(), gh = lv === "campus" ? view.campusGhost : null, sel = lv === "campus" && view.selCampus != null ? campusProps.find((p) => p.id === view.selCampus) : undefined;
    if (!gh) campGhost.visible = false; else { campGhost.scale.set(Math.max(gh.w, 0.8), Math.max(gh.h, 1.2), Math.max(gh.d, 0.8)); campGhost.rotation.y = (gh.rotation * Math.PI) / 180; }
    campSel.visible = !!sel;
    if (campHover && (lv !== "campus" || !view.edit || gh)) hoverCampus(null);
    if (sel) { const h = Math.max(CAMPUS_PROP_BY_TYPE[sel.type]?.h ?? 1, 1.2) + 0.3; campSel.position.set(envOrigin.x + sel.x, h / 2 - 0.25, envOrigin.z + sel.z); campSel.scale.set(Math.max(sel.w, 0.8) + 0.6, h, Math.max(sel.d, 0.8) + 0.6); campSel.rotation.y = (sel.rotation * Math.PI) / 180; }
  }
  let wallGhost: THREE.Mesh | null = null, openSel: THREE.Mesh | null = null, wallAim: { room: number; side: "n" | "e" | "s" | "w"; pos: number } | null = null;
  const dm5 = new THREE.Matrix4();
  function placeDoors(d: (typeof doorSets)[number]) {
    d.doors.forEach((o, i) => {
      dm4.makeTranslation(o.x, 0, o.z); if (d.inv) dm4.multiply(d.inv);
      dm4.multiply(dm5.makeRotationY(o.base + (o.slide ? 0 : o.k * 1.45 * o.a)));
      if (o.slide) dm4.multiply(dm5.makeTranslation(-o.a * o.len * 0.92, 0, 0));
      d.im.setMatrixAt(i, dm4.multiply(dm5.makeScale(o.sx, 1, 1)));
    });
    d.im.instanceMatrix.needsUpdate = true;
  }
  let tours = opts.tours ?? [];
  let props = opts.props ?? [], selId: number | null = null, selMesh: THREE.Mesh | null = null, ghost: THREE.Group | null = null, ghostKey = "";
  let envParts: (EnvPart & { skin: boolean; /** ลำดับอาคารของผิวนอก (-1 = สภาพแวดล้อม) · a = ความทึบที่ใช้อยู่ */ b: number; a: number })[] = [], envOrigin = new THREE.Vector3();
  /** ผิวนอกที่รับการกดเพื่อเข้าอาคาร (แผ่นชั้นข้างในเตี้ยกว่าผิวนอก กดครึ่งบนของตึกจึงเคยไม่ติด) */
  let skinPick: { b: number; objs: THREE.Object3D[] }[] = [];
  /**
   * ลิฟต์ของอาคารที่ผังมีห้องชนิด lift: ตู้กระจกขอบเรืองวิ่งขึ้นลงตามปล่อง จอดทีละชั้น ประตูสว่างตอนจอด มีผู้โดยสาร 0–3 คนเปลี่ยนไปตามเที่ยว — เป็นภาพประกอบ (ระบบไม่รู้ตำแหน่งลิฟต์จริง)
   * เห็นที่ระดับอาคาร และที่ระดับชั้นเมื่อตู้อยู่ชั้นที่เปิดดู · ลดการเคลื่อนไหว = จอดนิ่งที่ชั้นล่าง
   */
  let lifts: { b: number; n: number; g: THREE.Group; car: THREE.Group; shaft: THREE.Object3D; door: THREE.Mesh; riders: THREE.Object3D[]; legs: { t0: number; t1: number; a: number; c: number; move: boolean; riders: number }[]; total: number; h: number }[] = [];
  const envA = { env: 1, skin: 1 };
  /** ความทึบของผิวนอกต่ออาคาร (frame) — ชั้นข้างในถูกซ่อนเมื่อผิวนอกทึบพอ */
  const skinAlpha: number[] = [];
  const isFlat = () => view.b !== null && view.f === null && !!view.flat && !view.shell, isShell = () => view.b !== null && !!view.shell;
  /** ระยะห่างของชั้นตอนเรียงระนาบเดียว (ตามแกนตะวันออก-ตะวันตก): ความกว้างของอาคารตามทิศที่หัน + ช่องว่าง */
  const flatStep = (b: SceneBuilding) => Math.abs(Math.cos(b.rot ?? 0)) * (b.size?.[0] || PLATE_W) + Math.abs(Math.sin(b.rot ?? 0)) * (b.size?.[1] || PLATE_D) + 5;
  let selInfo = new Map<number, { fl: FloorG; x: number; z: number; w: number; d: number }>();
  let under = { mats: [] as Mat[], pk: [] as { m: THREE.Mesh; path: THREE.CurvePath<THREE.Vector3>; ph: number; dir: number; sp: number }[], hub: null as THREE.Mesh | null, hubP: new THREE.Vector3(), ispP: new THREE.Vector3(), a: 1 };
  let view: SceneView = { b: null, f: null, stacked: false, top: false, spin: true, armed: false, canMove: false };
  let aimKey = "", zoom = 1, gen = 0, lastT = 0;
  /** ปุ่มเดินที่กดค้างอยู่ (w a s d shift) */
  const walkKeys = new Set<string>();
  /** shadowTick/shadowDirty = จังหวะวาดแผนที่เงา · onScreen = กล่องฉากอยู่ในจอ */
  let shadowTick = 0, shadowDirty = true, onScreen = true;
  /** ชนิดของที่ผู้ใช้ซ่อน (userData.hide) · fpsN/fpsT = นับเฟรมในช่วงวัด · fpsVal = ค่าล่าสุด */
  let hideKinds = new Set<string>(), fpsN = 0, fpsT = 0, fpsVal = 0;
  /** ของที่ติดป้ายชนิดและไม่ได้ถูกเปิด/ปิดทุกเฟรม (บ้าน ต้นไม้ คนในชั้น) — ของที่ขยับ (part.live) ดูป้ายเองใน frame */
  const applyHideKinds = () => scene.traverse((o) => { const k = o.userData.hide as string | undefined; if (k) o.visible = !hideKinds.has(k); });
  const cur = { yaw: 0.75, el: 0.5, r: 150, x: 2, y: -1, z: 0 }, goal = { ...cur }, home = { x: 2, y: -1, z: 0 };
  /** โหมดนำเสนอ: ดัชนีอาคารที่กล้องหมุนรอบ (setShowcase) · null = ปกติ */
  let showcase: number | null = null;
  /** เลื่อนจุดที่กล้องมองจาก (fx, fz) ไปตามแนวจอ dx, dy พิกเซล — ภาพตามนิ้ว/เมาส์ */
  function panTo(fx: number, fz: number, dx: number, dy: number) {
    const k = (2 * Math.tan((cam.fov * Math.PI) / 360) * cur.r) / Math.max(1, viewEl.clientHeight), s = Math.sin(cur.yaw), c = Math.cos(cur.yaw), up = dy / Math.max(0.35, Math.sin(cur.el));
    goal.x = clamp(fx - c * dx * k - s * up * k, home.x - PAN_MAX, home.x + PAN_MAX); goal.z = clamp(fz + s * dx * k - c * up * k, home.z - PAN_MAX, home.z + PAN_MAX);
  }
  const level = () => (view.b === null ? "campus" : view.f === null ? "building" : "floor");
  /** เพดานตัวคูณซูม: ระดับแคมปัสเข้าใกล้ได้จนระยะกล้อง CLOSE_MIN · ระดับอื่น 4 เท่าเหมือนเดิม */
  const zoomMax = () => (level() === "campus" ? Math.max(4, goal.r / CLOSE_MIN) : 4);
  const gapOpen = () => (view.stacked ? GAP_STACK : GAP_OPEN);
  const floorOf = (b: number, f: number) => floors.find((x) => x.b === b && x.f === f);

  function disposeTree(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      // ต้นไม้สมจริงของ Ultra ใช้รูปทรงและวัสดุร่วมกันทุกฉาก (ultra-trees.ts) — ultra.ts ทิ้งเองตอนปิด
      if (o.userData.ultraKeep) { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); return; }
      // BatchedMesh (รถที่วิ่ง) ถือ texture ของตำแหน่งและสีไว้เอง — dispose() ของมันคืนทั้ง geometry และ texture
      // ของที่ใช้ร่วมกับแคชของโมเดลคมชัด (campus-models isShared) ห้ามทิ้ง — ชิ้นในฉากใหม่ใช้ชุดเดียวกันอยู่
      if ((o as THREE.BatchedMesh).isBatchedMesh) (o as THREE.BatchedMesh).dispose(); else if (!isShared(m.geometry)) m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) { if (isShared(x)) continue; const mp = (x as THREE.MeshLambertMaterial).map; if (mp && !isShared(mp)) mp.dispose(); x.dispose(); }
      // โหมด Ultra สลับวัสดุไว้ (ultra.ts adopt) — วัสดุเดิมเก็บที่ userData.ultraOrig ทิ้งด้วย (ภาพใช้ร่วมกับตัวคู่ ทิ้งไปแล้วข้างบน)
      { const o0 = m.userData?.ultraOrig as THREE.Material | undefined; if (o0 && !isShared(o0)) o0.dispose(); }
    });
  }
  /**
   * ฉากเก่าที่รอทิ้ง — ทิ้งหลังวาดฉากใหม่ไปแล้วหนึ่งเฟรม (frame) ไม่ทิ้งทันทีตอน build
   * ถ้าทิ้งวัสดุเก่าก่อน three จะปล่อยโปรแกรม shader ทั้งหมด แล้วฉากใหม่ต้องคอมไพล์ใหม่ทุกตัว (วัดได้ ~75 ms จาก ~150 ms ของการสร้างฉากใหม่หนึ่งครั้ง)
   */
  let stale: THREE.Object3D[] = [];
  /** สภาพแวดล้อมของแคมปัสและผิวนอกอาคารไม่ขึ้นกับห้อง หมุด โต๊ะ ของวาง — เก็บไว้ใช้ซ้ำข้ามการสร้างฉากใหม่ตราบที่ envKey เท่าเดิม */
  let envKey = "";

  function syncSel() {
    if (!selMesh) return;
    const s = selId === null ? undefined : selInfo.get(selId);
    selMesh.visible = !!s;
    if (s) { s.fl.g.add(selMesh); selMesh.position.set(s.x, 0.05, s.z); selMesh.scale.set(s.w * s.fl.ix, s.d * s.fl.iz, 1); }
  }
  function syncGhost() {
    const gh = view.armed && view.b !== null && view.f !== null ? view.ghost : null, key = gh ? [gen, view.b, view.f, gh.type, gh.rotation, gh.scale].join() : "";
    if (key === ghostKey) return;
    ghostKey = key;
    if (ghost) { ghost.parent?.remove(ghost); ghost.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); ghost = null; }
    const fl = gh ? floorOf(view.b!, view.f!) : undefined, def = gh ? PROP_BY_TYPE[gh.type] : undefined;
    if (!gh || !fl || !def) return;
    ghost = buildPropGroup(gh.type, 0.6);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(def.w + 0.24, def.d + 0.24), new THREE.MeshBasicMaterial({ color: palette(dark).trim, transparent: true, opacity: 0.45, depthWrite: false }));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.05 / gh.scale; ghost.add(pad);
    ghost.rotation.y = (-gh.rotation * Math.PI) / 180; { const turned = Math.round(gh.rotation / 90) % 2 !== 0; ghost.scale.set(gh.scale * (turned ? fl.iz : fl.ix), gh.scale, gh.scale * (turned ? fl.ix : fl.iz)); } ghost.visible = false; fl.g.add(ghost);
  }

  function build() {
    /** สีของภายในชั้น: กลางคืนที่เปิดไฟในอาคารใช้ชุดสว่าง (ภายนอกยังมืด) */
    const darkIn = dark && !lightsOn, KI = palette(darkIn);
    setVehicleNight(dark);
    const K = palette(dark), old = new Map(floors.map((x) => [`${x.b}-${x.f}`, x]));
    const nextEnvKey = JSON.stringify([dark, buildings.map((x) => [x.pos, x.rot ?? 0, x.skin ?? null, x.core, x.floors.length, x.size ?? null])]), keepEnv = nextEnvKey === envKey && envParts.length > 0;
    envKey = nextEnvKey;
    if (keepEnv) for (const part of envParts) scene.remove(part.group); else { envParts = []; skinPick = []; }
    lifts = [];
    // ของที่ฉากเกาะไว้กับชั้น (กรอบเลือก เงาตัวอย่าง) ถอดออกก่อน — ชั้นที่ใช้ซ้ำจะได้ไม่พาของเก่าติดไปด้วย
    const junk = new THREE.Group();
    for (const m of [selMesh, wallGhost, openSel, ghost]) if (m) junk.add(m);
    const prev = { rings, links, risers, crowds, doorSets, beacons, wifiDiscs, selInfo };
    stale.push(scene, junk); gen += 1;
    scene = new THREE.Scene(); floors = []; rings = []; links = []; risers = []; crowds = []; doorSets = []; beacons = []; wifiDiscs = []; selInfo = new Map(); ghost = null; ghostKey = "";
    /**
     * ทุกอย่างที่มีผลกับหน้าตาและการเคลื่อนไหวของชั้นหนึ่ง: โหมดสี ตำแหน่งอาคาร ห้อง ขอบอาคาร ผนังกั้น หมุด โต๊ะ (รวมคนจากชั้นอื่นที่ขึ้นลิฟต์มาชั้นนี้) ของวาง ลูกค้า
     * แก้อะไรในชั้นเดียว ชั้นอื่นจึงไม่ถูกสร้างใหม่ (วัดกับโต๊ะ 217 ตัว ของวาง 360 ชิ้น: สร้างทุกชั้น ~170 ms) · เพิ่มข้อมูลใหม่ที่ชั้นใช้ ต้องเพิ่มในนี้ด้วย ไม่งั้นแก้แล้วฉากไม่เปลี่ยน
     */
    const floorSig = (b: SceneBuilding, bi: number, fi: number) => JSON.stringify([
      // โมเดลละเอียดมีผลเฉพาะชั้นที่มีของตกแต่งละเอียด (โต๊ะ/แร็ค 3 มิติ) — ชั้นอื่นไม่ต้องสร้างใหม่ตอนสลับ poly ↔ ละเอียด
      dark, lightsOn, modelDetail() && props.some((x) => x.b === bi && x.f === fi && !!DECOR_FILES[x.type]), b.pos, b.rot ?? 0, b.cut, b.size ?? null, b.floors[fi], b.outlines?.[fi] ?? null, b.partitions?.[fi] ?? null,
      pins.filter((x) => x.b === bi && x.f === fi), desks.filter((x) => x.b === bi && (x.f === fi || x.tripF === fi)), props.filter((x) => x.b === bi && x.f === fi), tours.filter((x) => x.b === bi && x.f === fi),
    ]);
    const hitMat = new THREE.MeshBasicMaterial();
    hemiL = new THREE.HemisphereLight(0xffffff, K.ground, K.hemi * Math.PI); scene.add(hemiL);
    const sun = new THREE.DirectionalLight(0xffffff, K.sun * Math.PI); sunL = sun; sun.position.set(70, 120, 50); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006;
    Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 320 }); scene.add(sun);
    // แคมปัสจริง (มีสภาพแวดล้อม): พื้นดินทึบแทนพื้นตาราง
    const hasEnv = buildings.some((b) => b.skin);
    const grid = new THREE.GridHelper(280, 56, K.grid, K.grid);
    (grid.material as Mat).transparent = true; (grid.material as Mat).opacity = 0.55; grid.position.y = -0.5; grid.visible = !hasEnv; scene.add(grid);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(hasEnv ? 1400 : 420, hasEnv ? 1400 : 420), new THREE.MeshLambertMaterial({ color: hasEnv ? campusLand(dark) : K.ground, transparent: !hasEnv, opacity: hasEnv ? 1 : 0.8, depthWrite: hasEnv }));
    if (hasEnv) (ground.material as THREE.Material).userData.finish = "land";
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.32; ground.receiveShadow = true; scene.add(ground);
    const mTree = new THREE.MeshLambertMaterial({ color: K.tree }), mTrunk = new THREE.MeshLambertMaterial({ color: K.trunk });
    if (!hasEnv) TREES.forEach(([x, z], i) => {
      if (buildings.some((b) => Math.abs(b.pos[0] - x) < PLATE_W / 2 + 3 && Math.abs(b.pos[1] - z) < PLATE_D / 2 + 3)) return;
      const s = 1 + (i % 3) * 0.25, crown = new THREE.Mesh(new THREE.SphereGeometry(2.2 * s, 12, 10), mTree), trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 2.4, 8), mTrunk);
      crown.position.set(x, 3.6 * s, z); trunk.position.set(x, 0.9, z); crown.castShadow = trunk.castShadow = true; scene.add(crown, trunk);
    });

    // โครงข่ายใต้ดิน: ท่อสายจากแกนของทุกอาคารลงใต้พื้น วิ่งเข้าแกนกลางใต้อาคารหลัก แล้วออกอินเทอร์เน็ต
    const uMats: Mat[] = [], Mu = <T extends THREE.Material>(m: T, o = 1) => { m.transparent = true; m.userData.base = o; m.opacity = o * under.a; uMats.push(m as Mat); return m; };
    const pk: typeof under.pk = [];
    const g2 = new THREE.GridHelper(280, 28, K.grid, K.grid); g2.position.y = UNDER_Y - 0.4; Mu(g2.material as THREE.Material, 0.22); scene.add(g2);
    const ci = Math.max(0, buildings.findIndex((b) => b.core)), core = buildings[ci];
    const hubP = core ? new THREE.Vector3(core.pos[0] + RISER_X, UNDER_Y, core.pos[1] + RISER_Z) : new THREE.Vector3(0, UNDER_Y, 0);
    const cable = (pts: THREE.Vector3[], n: number, sp: number) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 0; i < pts.length - 1; i++) if (pts[i].distanceTo(pts[i + 1]) > 0.01) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      if (!path.curves.length) return;
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, 96, 0.2, 6), Mu(new THREE.MeshBasicMaterial({ color: K.line }), 0.9)));
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, 96, 0.7, 8), Mu(new THREE.MeshBasicMaterial({ color: K.cat.sw, depthWrite: false }), 0.1)));
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), Mu(new THREE.MeshBasicMaterial({ color: i % 2 ? K.cat.ap : K.cat.sw })));
        scene.add(m); pk.push({ m, path, ph: (i + 0.37) / n, dir: i % 2 ? -1 : 1, sp });
      }
    };
    envOrigin = core ? new THREE.Vector3(core.pos[0], 0, core.pos[1]) : new THREE.Vector3();
    if (keepEnv) for (const part of envParts) scene.add(part.group);
    else if (hasEnv) {
      const env = buildCampusEnv(dark, K, reduce); env.reroute?.(campusProps); env.group.position.copy(envOrigin); scene.add(env.group); envParts.push({ ...env, skin: false, b: -1, a: 1 });
      // อาคาร 115 / 111 (รวมส่วนต่อเติม) / 123 ใช้ผิวนอกขนาดจริงจาก exterior-real.ts (พิกัดแคมปัส ไม่ยืดตามแผ่นชั้น) — เลื่อนตามระยะที่อาคารถูกย้ายจากตำแหน่งเดิม · ที่เหลือ (111 ก่อนรวมส่วนต่อเติม) ใช้แบบเดิม
      const isReal = (k?: string | null): k is RealCode => k === "115" || k === "111" || k === "123";
      const real = buildings.some((b) => isReal(b.skin)) ? buildRealExteriors(dark) : null;
      for (const b of buildings) {
        if (real && isReal(b.skin)) { const p = real[b.skin], h = REAL_HOME[b.skin]; p.group.position.set(b.pos[0] - h[0], -0.25, b.pos[1] - h[1]); scene.add(p.group); envParts.push({ ...p, skin: true, b: buildings.indexOf(b), a: 1 }); { const objs: THREE.Object3D[] = []; p.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) objs.push(o); }); skinPick.push({ b: buildings.indexOf(b), objs }); } continue; }
        const skin = b.skin ? buildBuildingSkin(b.skin, b.floors.length, GAP_CAMPUS, WALL_H, dark) : null;
        if (skin) { skin.group.position.set(b.pos[0], 0, b.pos[1]); skin.group.rotation.y = b.rot ?? 0; { const [kx, kz] = plateScale(b.size); skin.group.scale.set(kx, SKIN_Y, kz); skin.group.position.y = 0.25 * (SKIN_Y - 1); } scene.add(skin.group); envParts.push({ ...skin, skin: true, b: buildings.indexOf(b), a: 1 }); }
      }
    }
    buildings.forEach((b, bi) => {
      const rc = Math.cos(b.rot ?? 0), rs = Math.sin(b.rot ?? 0);
      const top = new THREE.Vector3(b.pos[0] + RISER_X * rc + RISER_Z * rs, -0.5, b.pos[1] - RISER_X * rs + RISER_Z * rc);
      if (bi === ci) cable([top, hubP], 2, 1.6);
      else cable([top, new THREE.Vector3(top.x, UNDER_Y, top.z), new THREE.Vector3(hubP.x, UNDER_Y, top.z), hubP], 4, 1);
    });
    cable([hubP, new THREE.Vector3(hubP.x, UNDER_Y, hubP.z - 46), new THREE.Vector3(hubP.x + 150, UNDER_Y, hubP.z - 46)], 8, 0.8);
    const hub = new THREE.Mesh(new THREE.OctahedronGeometry(1.7), Mu(new THREE.MeshBasicMaterial({ color: K.strong, wireframe: true })));
    hub.position.copy(hubP); scene.add(hub);
    under = { mats: uMats, pk, hub, hubP, ispP: new THREE.Vector3(hubP.x + 14, UNDER_Y, hubP.z - 46), a: under.a };

    const tripStay = new Map<number, number>(), visitors = new Map<string, PersonSpec[]>();
    for (const d of desks) {
      if (!d.occupied || !d.walk || d.walk.length < 2 || !d.trip || d.trip.length < 2 || d.tripF === undefined) continue;
      const local = (pts: Pt[]) => pts.map(([x, y]) => toLocal(x, y) as Pt), run = (pts: Pt[]) => { const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return len; };
      const path = local(d.trip), len = run(path), w1 = run(local(d.walk)).pop()! / WALK_SPEED, w2 = len[len.length - 1] / WALK_SPEED;
      const sit = 9 + ((d.id * 13) % 16), stay = 2 * w2 + 9, vStay = 6, vSit = sit + 2 * w1 + stay - 2 * w2 - vStay, key = `${d.b}-${d.tripF}`;
      tripStay.set(d.id, stay);
      visitors.set(key, [...(visitors.get(key) ?? []), { path, len, seat: path[0], seatYaw: 0, sit: vSit, stay: vStay, ph: ((d.id * 37) % 60) + vSit - sit - w1 - 1.5, look: Math.abs(d.id), hideSeated: true }]);
    }
    // คู่สนทนา: ให้ทั้งสองถึงปลายทางพร้อมกัน ยืน 13 วินาที แล้วกลับพร้อมกัน
    const chat = new Map<number, { sit: number; stay: number; ph: number; face: Pt }>();
    for (const d of desks) {
      const o = d.chatWith !== undefined && d.id < d.chatWith ? desks.find((x) => x.id === d.chatWith) : undefined;
      if (!o || !d.occupied || !o.occupied || !d.walk || !o.walk || d.walk.length < 2 || o.walk.length < 2 || tripStay.has(d.id) || tripStay.has(o.id)) continue;
      const info = (x: SceneDesk) => { const pts = x.walk!.map(([px, py]) => toLocal(px, py) as Pt); let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return { w: len / WALK_SPEED, end: pts[pts.length - 1] }; };
      const A = info(d), B = info(o), stay = 13, cyc = 12 + 2 * Math.max(A.w, B.w) + stay, base = (d.id * 37) % 60;
      chat.set(d.id, { sit: cyc - 2 * A.w - stay, stay, ph: base + cyc - A.w - stay, face: B.end });
      chat.set(o.id, { sit: cyc - 2 * B.w - stay, stay, ph: base + cyc - B.w - stay, face: A.end });
    }
    const allFloors = () => buildings.forEach((b, bi) => b.floors.forEach((rooms, fi) => {
      // ภายในชั้นใช้สีตามไฟในอาคาร (K และ dark ในบล็อกนี้ = ของภายใน)
      const K = KI, dark = darkIn;
      const was = old.get(`${bi}-${fi}`), sig = floorSig(b, bi, fi);
      if (was && was.sig === sig) {
        // ชั้นนี้ไม่มีอะไรเปลี่ยน: ย้ายกลุ่มเดิมมาฉากใหม่ พร้อมของที่ขยับทุกเฟรมของชั้น (คน บานประตู วงสัญญาณ ฯลฯ)
        const same = <T extends { fl: FloorG }>(list: T[]) => list.filter((x) => x.fl === was);
        scene.add(was.g); floors.push(was);
        rings.push(...same(prev.rings)); links.push(...same(prev.links)); risers.push(...same(prev.risers)); crowds.push(...same(prev.crowds)); doorSets.push(...same(prev.doorSets)); beacons.push(...same(prev.beacons)); wifiDiscs.push(...same(prev.wifiDiscs));
        for (const [id, v] of prev.selInfo) if (v.fl === was) selInfo.set(id, v);
        return;
      }
      const g = new THREE.Group(), mats: Mat[] = [], alpha = was ? was.a : 1;
      const M = <T extends THREE.Material>(m: T, o = 1) => { m.userData.base = o; m.opacity = o * alpha; m.transparent = o * alpha < 0.995; mats.push(m as Mat); return m; };
      const ML = (color: number, o = 1) => M(new THREE.MeshLambertMaterial({ color }), o);
      g.position.set(b.pos[0], was ? was.g.position.y : fi * GAP_CAMPUS, b.pos[1]); g.rotation.y = b.rot ?? 0;
      // ขนาดจริงของอาคาร: ยืดทั้งกลุ่มของชั้น (ผนัง พื้น ห้อง) · inv ใช้แปลงกลับให้ของที่ต้องคงรูป (คน โต๊ะ ของวาง บานประตู)
      const [kx, kz] = plateScale(b.size), ix = 1 / kx, iz = 1 / kz, inv = kx !== 1 || kz !== 1 ? new THREE.Matrix4().makeScale(ix, 1, iz) : undefined;
      g.scale.set(kx, 1, kz);
      // ชิ้นส่วนนิ่งของชั้นเก็บเป็นกองตามวัสดุ แล้วรวมเป็น mesh เดียวต่อวัสดุท้ายลูป (ลดจำนวนครั้งที่สั่งวาดจากหลายร้อยเหลือหลักสิบต่อชั้น)
      const buckets = new Map<THREE.Material, { cast: THREE.BufferGeometry[]; flat: THREE.BufferGeometry[] }>(), mtx = new THREE.Matrix4(), rotM = new THREE.Matrix4();
      const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material, rotY = 0, shadow = true, parent?: THREE.Matrix4) => {
        const geo = new THREE.BoxGeometry(Math.max(0.01, sx), sy, Math.max(0.01, sz));
        mtx.makeTranslation(x, y, z); if (rotY) mtx.multiply(rotM.makeRotationY(rotY)); if (parent) mtx.premultiply(parent);
        geo.applyMatrix4(mtx);
        let bk = buckets.get(mat); if (!bk) buckets.set(mat, (bk = { cast: [], flat: [] }));
        (shadow ? bk.cast : bk.flat).push(geo);
      };
      const mSlab = ML(K.plate), mWall = ML(K.wall), mStair = ML(K.wall), mShell = ML(K.shell), mTrim = ML(K.trim), mDesk = ML(K.desk), mMon = ML(K.mon), mChair = ML(K.chair);
      const mScreen = M(new THREE.MeshBasicMaterial({ color: K.screen })), mTint: Partial<Record<string, THREE.Material>> = {}, wallMats = new Set<THREE.Material>();

      const own = b.outlines?.[fi];
      const pts: [number, number][] = own && own.length >= 3 ? own.map(([x, y]) => [x * PLATE_W, y * PLATE_D]) : b.cut ? [[0, 0], [26, 0], [26, 10.5], [23.6, 15], [0, 15]] : [[0, 0], [26, 0], [26, 15], [0, 15]];
      const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x - 13, 7.5 - z))), { depth: 0.3, bevelEnabled: false }), mSlab);
      plate.rotation.x = -Math.PI / 2; plate.position.y = -0.3; plate.receiveShadow = true; plate.castShadow = true; g.add(plate);
      // เปลือกอาคาร: ผนังรอบแผ่นชั้น + คิ้วสีบนสันผนัง — ซ้อนหลายชั้นแล้วเห็นเป็นตึก ชั้นบนสุดเปิดหลังคา
      pts.forEach(([x, z], i) => {
        const [nx, nz] = pts[(i + 1) % pts.length], len = Math.hypot(nx - x, nz - z), ang = -Math.atan2(nz - z, nx - x);
        box(len + 0.2, WALL_H, 0.22, (x + nx) / 2 - 13, WALL_H / 2, (z + nz) / 2 - 7.5, mShell, ang);
        box(len + 0.2, 0.1, 0.3, (x + nx) / 2 - 13, WALL_H + 0.05, (z + nz) / 2 - 7.5, mTrim, ang, false);
      });
      const leaves: Leaf[] = [], glassLeaves: Leaf[] = [], leafColors: number[] = [], L0 = DOOR_W - 0.08;
      const mGlass = () => (mTint.glass ??= M(new THREE.MeshLambertMaterial({ color: dark ? 0x9fd4ff : 0x7fb6e6 }), 0.32));
      for (const r of rooms) {
        if (r.kind === "label") continue;
        const [x0, z0] = toLocal(r.x, r.y), x1 = x0 + r.w * PLATE_W, z1 = z0 + r.h * PLATE_D, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        // พื้นของห้อง (ห้องตัดมุมปูสองแผ่น)
        const tint = (mat: THREE.Material, y: number, sy: number, inset: number) => { for (const q of r.rects) { const [qx, qz] = toLocal(q.x, q.y), qw = q.w * PLATE_W, qd = q.h * PLATE_D; box(qw - inset, sy, qd - inset, qx + qw / 2, y, qz + qd / 2, mat, 0, false); } };
        if (r.accent) tint((mTint[r.accent] ??= M(new THREE.MeshLambertMaterial({ color: K.cat[r.accent] }), 0.35)), 0.03, 0.04, WALL_T);
        const ftex = r.floorFinish ? floorFinishTexture(r.floorFinish) : null;
        if (ftex) {
          // วัสดุพื้นที่ผู้ใช้เลือก: ลายซ้ำทุก FLOOR_FINISH_TILE หน่วยตามขนาดจริงของห้อง (ปรับ uv ของแผ่นพื้น)
          const fm = (mTint[`ff:${r.floorFinish}`] ??= M(new THREE.MeshLambertMaterial({ map: ftex, color: dark ? 0x8d8d8d : 0xffffff })));
          for (const q of r.rects) {
            const [qx, qz] = toLocal(q.x, q.y), qw = q.w * PLATE_W, qd = q.h * PLATE_D, geo = new THREE.BoxGeometry(Math.max(0.01, qw - WALL_T), 0.022, Math.max(0.01, qd - WALL_T)), uv = geo.getAttribute("uv");
            for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * qw * kx) / FLOOR_FINISH_TILE, (uv.getY(i) * qd * kz) / FLOOR_FINISH_TILE);
            geo.translate(qx + qw / 2, 0.012 + 0.011, qz + qd / 2);
            let bk = buckets.get(fm); if (!bk) buckets.set(fm, (bk = { cast: [], flat: [] })); bk.flat.push(geo);
          }
        } else if (r.floor && K.floors[r.floor] !== undefined) tint((mTint[`f:${r.floor}`] ??= ML(K.floors[r.floor])), 0.012, 0.02, WALL_T);
        if (r.kind === "open" || r.kind === "void") { tint((mTint.open ??= M(new THREE.MeshLambertMaterial({ color: K.dim }), 0.16)), 0.02, 0.03, 0); continue; }
        if (r.kind === "stair") { for (let i = 0; i < 6; i++) box(x1 - x0 - 0.2, 0.12 + i * 0.14, (z1 - z0) / 6 - 0.04, cx, (0.12 + i * 0.14) / 2, z0 + ((z1 - z0) * (i + 0.5)) / 6, mStair); continue; }
        const h = r.kind === "lift" ? WALL_H * 1.3 : WALL_H;
        let signed = false;
        const wcol = wallFinishColor(r.wallFinish), rw = wcol === null ? mWall : (mTint[`w:${r.wallFinish}`] ??= ML(new THREE.Color(wcol).multiplyScalar(dark ? 0.5 : 1).getHex())); if (rw !== mWall) wallMats.add(rw);
        for (const run of r.runs) {
          // at = ตำแหน่งแนวผนังบนแกนตั้งฉาก · off = ระยะเลื่อนจากพิกัดแผ่นชั้นมาเป็นพิกัดของกลุ่มชั้น ตามแกนของแนวผนัง
          const at = run.at - (run.horiz ? PLATE_D : PLATE_W) / 2, off = (run.horiz ? PLATE_W : PLATE_D) / 2;
          const piece = (a: number, c: number, ya: number, yb: number, mat: THREE.Material, thick = WALL_T, shadow = true) => {
            if (c - a < 0.05 || yb - ya < 0.01) return;
            if (run.horiz) box(c - a, yb - ya, thick, (a + c) / 2 - off, (ya + yb) / 2, at, mat, 0, shadow);
            else box(thick, yb - ya, c - a, at, (ya + yb) / 2, (a + c) / 2 - off, mat, 0, shadow);
          };
          let cur = run.from;
          for (const gp of run.gaps) {
            piece(cur, gp.from, 0, h, rw); cur = gp.to;
            const gw = gp.to - gp.from;
            if (gp.type === "window_s" || gp.type === "window_l") { piece(gp.from, gp.to, 0, 0.55, rw); piece(gp.from, gp.to, 0.55, h - 0.2, mGlass(), 0.05, false); piece(gp.from, gp.to, h - 0.2, h, rw); continue; }
            if (gp.type === "glass") { piece(gp.from, gp.to, 0, 0.1, mTrim); piece(gp.from, gp.to, 0.1, h, mGlass(), 0.05, false); continue; }
            if (gp.type === "gap" || r.kind === "lift") continue;
            // ป้ายหน้าห้องข้างประตูบานแรก (เฉพาะผนังแนวนอน)
            if (!signed && run.horiz) { signed = true; box(0.5, 0.2, 0.04, gp.to - off + 0.42, 0.98, at + run.out * 0.11, r.floor && K.floors[r.floor] !== undefined ? (mTint[`f:${r.floor}`] ??= ML(K.floors[r.floor])) : mTrim, 0, false); }
            const slide = gp.type === "slide" || gp.type === "slide_double", two = gp.type === "door_double" || gp.type === "slide_double", len = (two ? gw / 2 : gw) * (run.horiz ? kx : kz) - 0.06;
            const list = slide ? glassLeaves : leaves, pos = (v: number): [number, number] => (run.horiz ? [v - off, at] : [at, v - off]), [gx, gz] = pos((gp.from + gp.to) / 2);
            const push = (hinge: number, base: number, k: number) => { const [lx, lz] = pos(hinge); list.push({ x: lx, z: lz, base, k, sx: len / L0, slide, len, cx: gx, cz: gz, a: 0 }); if (!slide) leafColors.push(gp.type === "fire" ? 0xb3392e : gp.type === "cold" ? (dark ? 0x9aa7b8 : 0xd5dde6) : K.door); };
            // บานเปิดเข้าห้อง: บานแรกบานพับอยู่ต้นช่อง บานที่สอง (ประตูคู่) อยู่ปลายช่อง
            push(gp.from + 0.03, run.horiz ? 0 : -Math.PI / 2, run.horiz ? run.out : -run.out);
            if (two) push(gp.to - 0.03, run.horiz ? Math.PI : Math.PI / 2, run.horiz ? -run.out : run.out);
          }
          piece(cur, run.to, 0, h, rw);
        }
        if (r.kind === "room" && x1 - x0 > 2.4 && z1 - z0 > 2.4) box(0.5, 0.04, 0.5, cx, h + 0.02, cz, (mTint.lamp ??= M(new THREE.MeshBasicMaterial({ color: dark ? 0xffe2a0 : 0xffffff }))), 0, false);
      }
      // ผนังกั้นอิสระ
      for (const w of b.partitions?.[fi] ?? []) {
        const [ax, az] = toLocal(w.x1, w.y1), [bx, bz] = toLocal(w.x2, w.y2), len = Math.hypot(bx - ax, bz - az);
        if (len > 0.05) box(len, WALL_H, WALL_T, (ax + bx) / 2, WALL_H / 2, (az + bz) / 2, mWall, -Math.atan2(bz - az, bx - ax));
      }

      const fl: FloorG = { g, b: bi, f: fi, mats, plate, deskHits: [], propHits: [], openHits: [], a: alpha, walls: [], wk: was ? was.wk : 1, ix, iz, sig };
      // กล่องล่องหนของประตู/หน้าต่างแต่ละช่อง (กดเลือกได้ และใช้วางกรอบเน้น)
      rooms.forEach((r, ri) => r.runs.forEach((run) => run.gaps.forEach((gp) => {
        const len = gp.to - gp.from, mid = (gp.from + gp.to) / 2 - (run.horiz ? PLATE_W : PLATE_D) / 2, at = run.at - (run.horiz ? PLATE_D : PLATE_W) / 2;
        const hit = new THREE.Mesh(new THREE.BoxGeometry(run.horiz ? len : 0.5, WALL_H, run.horiz ? 0.5 : len), hitMat);
        hit.position.set(run.horiz ? mid : at, WALL_H / 2, run.horiz ? at : mid); hit.visible = false; hit.userData.open = { room: ri, i: gp.i }; g.add(hit); fl.openHits.push(hit);
      })));
      plate.userData.fl = fl;
      const seated: PersonSpec[] = [];
      for (const d of desks) {
        if (d.b !== bi || d.f !== fi) continue;
        const [dx, dz] = toLocal(d.x, d.y), a = (d.rotation * Math.PI) / 180, dm = new THREE.Matrix4().makeTranslation(dx, 0, dz); if (inv) dm.multiply(inv); dm.multiply(new THREE.Matrix4().makeRotationY(-a));
        const hit = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 1.7), hitMat); hit.position.set(0, 0.65, 0.35).applyMatrix4(dm); hit.rotation.y = -a; hit.visible = false; hit.userData.desk = d.id; g.add(hit); fl.deskHits.push(hit);
        const legH = DESK_TOP - 0.08;
        box(1.5, 0.08, 0.75, 0, DESK_TOP - 0.04, 0, mDesk, 0, true, dm); box(0.07, legH, 0.68, -0.68, legH / 2, 0, mDesk, 0, true, dm); box(0.07, legH, 0.68, 0.68, legH / 2, 0, mDesk, 0, true, dm);
        box(0.62, 0.4, 0.05, 0, DESK_TOP + 0.32, -0.2, mMon, 0, true, dm);
        box(0.56, 0.34, 0.01, 0, DESK_TOP + 0.32, -0.17, d.screen === "on" || d.screen === undefined ? mScreen : d.screen === "off" ? mMon : (mTint.idle ??= M(new THREE.MeshBasicMaterial({ color: K.dim }))), 0, false, dm);
        if (d.screen === "on") box(0.05, 0.05, 0.02, 0.26, DESK_TOP + 0.1, -0.17, (mTint.led ??= M(new THREE.MeshBasicMaterial({ color: 0x36d39f }))), 0, false, dm); box(0.08, 0.14, 0.08, 0, DESK_TOP + 0.07, -0.2, mMon, 0, false, dm);
        // ของบนโต๊ะ: คีย์บอร์ด กระดาษ แก้ว (เลือกจากเลขโต๊ะ)
        box(0.42, 0.02, 0.14, 0, DESK_TOP, 0.12, mMon, 0, false, dm); box(0.2, 0.012, 0.28, d.id % 2 ? -0.5 : 0.5, DESK_TOP, 0.04, (mTint.paper ??= ML(0xf2f2ee)), 0, false, dm);
        box(0.08, 0.1, 0.08, d.id % 2 ? 0.52 : -0.52, DESK_TOP, -0.08, (mTint[`mug${Math.abs(d.id) % 3}`] ??= ML([0xd9534f, 0x2f7fd6, 0xe0a526][Math.abs(d.id) % 3])), 0, false, dm);
        box(0.5, 0.08, 0.5, 0, CHAIR_SEAT_H - 0.04, SEAT_Z, mChair, 0, true, dm); box(0.5, 0.5, 0.08, 0, CHAIR_SEAT_H + 0.27, SEAT_Z + 0.25, mChair, 0, true, dm); box(0.09, CHAIR_SEAT_H - 0.08, 0.09, 0, (CHAIR_SEAT_H - 0.08) / 2, SEAT_Z, mMon, 0, false, dm);
        if (!d.occupied) continue;
        // ที่นั่งบนเบาะ และที่ยืนข้างเก้าอี้ (ลุกแล้วก้าวออกข้าง ไม่เดินทะลุเก้าอี้) — เส้นทางเริ่มจากที่ยืน
        const seat: Pt = [dx - Math.sin(a) * SEAT_Z, dz + Math.cos(a) * SEAT_Z], sd = d.id % 2 ? STAND_SIDE : -STAND_SIDE, stand: Pt = [seat[0] + Math.cos(a) * sd, seat[1] + Math.sin(a) * sd];
        const path: Pt[] = d.walk && d.walk.length > 1 ? [stand, ...d.walk.map(([x, y]) => toLocal(x, y) as Pt)] : [stand], len = [0];
        for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
        const talk = chat.get(d.id);
        const alts = !talk && !tripStay.has(d.id) ? (d.walks ?? []).filter((w) => w.length > 1).map((w) => { const ap: Pt[] = [stand, ...w.map(([x, y]) => toLocal(x, y) as Pt)], al = [0]; for (let i = 1; i < ap.length; i++) al.push(al[i - 1] + Math.hypot(ap[i][0] - ap[i - 1][0], ap[i][1] - ap[i - 1][1])); return { path: ap, len: al }; }) : [];
        seated.push({ alts, path, len, seat, seatYaw: Math.PI - a, sit: talk?.sit ?? 9 + ((d.id * 13) % 16), stay: talk?.stay ?? tripStay.get(d.id) ?? 5 + (d.id % 6), ph: talk?.ph ?? (d.id * 37) % 60, look: Math.abs(d.id), hideAway: tripStay.has(d.id), faceAt: talk?.face });
      }
      const mProp: Partial<Record<PropMat, THREE.Material>> = {}, decorMats = new Map<THREE.Material, THREE.Material>();
      const decorMat = (src: THREE.Material) => { let c = decorMats.get(src); if (!c) { c = src.clone(); delete c.userData.shared; M(c, src.opacity); decorMats.set(src, c); } return c; };
      for (const p of props) {
        const def = p.b === bi && p.f === fi ? PROP_BY_TYPE[p.type] : undefined;
        if (!def) continue;
        const [px, pz] = toLocal(p.x, p.y), a = (p.rotation * Math.PI) / 180, pmx = new THREE.Matrix4().makeTranslation(px, 0, pz); if (inv) pmx.multiply(inv); pmx.multiply(new THREE.Matrix4().makeRotationY(-a)).multiply(new THREE.Matrix4().makeScale(p.scale, p.scale, p.scale));
        // แบบโมเดลจริง (โต๊ะคอม ตู้ rack — campus-models DECOR_FILES): หน้าหัน +z กว้างตาม def.w · ยังโหลดไม่เสร็จ = รูปทรงของชนิด like
        const dc = DECOR_FILES[p.type] ? campusDecor(p.type, def.w) : null;
        // วัสดุของโมเดลใช้ร่วมกับแคชและทุกชั้น — คัดลอกต่อชั้น (decorMat) ให้จางตามชั้นได้ผ่าน M() เหมือนของอื่นในชั้น (เดิมไม่จาง: เห็นโต๊ะ/ตู้ลอยทะลุชั้นที่จางอยู่)
        if (dc) { dc.obj.applyMatrix4(pmx); dc.obj.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && !Array.isArray(me.material)) me.material = decorMat(me.material); }); g.add(dc.obj); }
        else for (const [m, list] of propGeometries(p.type, !!p.staff)) {
          const mat = (mProp[m] ??= ML(PROP_COLORS[m]));
          let bk = buckets.get(mat); if (!bk) buckets.set(mat, (bk = { cast: [], flat: [] }));
          for (const geo of list) { geo.applyMatrix4(pmx); bk.cast.push(geo); }
        }
        const hit = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), hitMat); hit.position.set(0, def.h / 2, 0); hit.applyMatrix4(pmx); hit.visible = false; hit.userData.prop = p.id; g.add(hit); if (!p.locked) fl.propHits.push(hit);
        if (p.tone) {
          // ไฟสถานะของเครื่องที่ผูกทะเบียน: เขียว = ปกติ · ส้ม = ส่งซ่อม/ประกันใกล้หมด · แดง = เลิกใช้แล้วแต่ยังอยู่บนผัง (สองอย่างหลังกะพริบ)
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), M(new THREE.MeshBasicMaterial({ color: p.tone === "ok" ? 0x36d39f : p.tone === "warn" ? 0xf0a030 : 0xff5d55 })));
          lamp.position.set(px, def.h * p.scale + 0.2, pz); lamp.scale.set(ix, 1, iz); g.add(lamp); if (p.tone !== "ok") beacons.push({ m: lamp, fl, ph: p.id * 0.7 });
          // เครื่องที่มีปัญหา: วงบนพื้นรอบตัวเครื่อง ให้เห็นจากไกลโดยไม่ต้องเพิ่มป้าย (ของติดเพดานก็วาดวงที่พื้นใต้ตัวเครื่อง)
          if (p.tone !== "ok") { const r = Math.max(def.w, def.d) * p.scale * 0.6 + 0.25, ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.12, 40).rotateX(-Math.PI / 2), M(new THREE.MeshBasicMaterial({ color: p.tone === "warn" ? 0xf0a030 : 0xff5d55, depthWrite: false }), 0.9)); ring.position.set(px, 0.035, pz); ring.scale.set(ix, 1, iz); ring.renderOrder = 2; g.add(ring); }
        }
        // เจ้าหน้าที่ประจำจุด: นั่งนานกว่าพนักงานทั่วไป ลุกไปทีละเส้นทาง และไม่ลุกตอนมีลูกค้าอยู่หน้าจุด
        (p.staff ?? []).forEach((st, k) => {
          const stand = toLocal(st.side[0], st.side[1]) as Pt, seat = toLocal(st.seat[0], st.seat[1]) as Pt;
          const routes = st.routes.filter((r) => r.pts.length > 0).map((r) => { const path: Pt[] = [stand, ...r.pts.map(([x, y]) => toLocal(x, y) as Pt)], len = [0]; for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1])); return { path, len, hide: r.hide, faceAt: r.face ? (toLocal(r.face[0], r.face[1]) as Pt) : undefined }; });
          const first = routes[0], seed = Math.abs(p.id) * 3 + k;
          seated.push({ path: first?.path ?? [stand], len: first?.len ?? [0], alts: routes.slice(1), seat, seatYaw: st.yaw, sit: 24 + ((seed * 7) % 22), stay: 6 + (seed % 5), ph: (seed * 53) % 90, look: seed + 40, shirt: st.shirt,
            hideAway: first?.hide, faceAt: first?.faceAt, holdNear: st.hold ? { at: toLocal(st.hold[0], st.hold[1]) as Pt, r: 1.7 } : undefined });
        });
        if (p.type === "downlight" && lightsOn) {
          // ไฟในอาคารเปิดอยู่: วงแสงของดาวน์ไลท์บนพื้น
          const pool = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24).rotateX(-Math.PI / 2).translate(0, 0.05 / p.scale, 0).applyMatrix4(pmx), M(new THREE.MeshBasicMaterial({ color: 0xffe9b0, depthWrite: false }), 0.2));
          g.add(pool);
        }
        if (def.fov) {
          // กรวยมุมมองโดยประมาณของกล้อง บนพื้น ตามทิศที่กล้องหัน (ภาพประกอบ ไม่ได้วัดจริง)
          const half = (def.fov.deg * Math.PI) / 360, cone = new THREE.Mesh(new THREE.CircleGeometry(def.fov.r, 20, -Math.PI / 2 - half, 2 * half).rotateX(-Math.PI / 2).translate(0, 0.06 / p.scale, 0).applyMatrix4(pmx), M(new THREE.MeshBasicMaterial({ color: K.cat.cam, side: THREE.DoubleSide, depthWrite: false }), 0.16));
          g.add(cone);
        }
        const turned = Math.round(p.rotation / 90) % 2 !== 0;
        selInfo.set(p.id, { fl, x: px, z: pz, w: (turned ? def.d : def.w) * p.scale + 0.5, d: (turned ? def.w : def.d) * p.scale + 0.5 });
      }
      seated.push(...(visitors.get(`${bi}-${fi}`) ?? []));
      // ลูกค้าเดินไล่จุดตรวจตามลำดับที่ผู้ใช้ตั้ง
      for (const t of tours) {
        if (t.b !== bi || t.f !== fi) continue;
        const legs = t.legs.filter((l) => l.length > 1).map((l) => { const lp = l.map(([x, y]) => toLocal(x, y) as Pt), ll = [0]; for (let i = 1; i < lp.length; i++) ll.push(ll[i - 1] + Math.hypot(lp[i][0] - lp[i - 1][0], lp[i][1] - lp[i - 1][1])); return { path: lp, len: ll, stay: 7 }; });
        if (legs.length) { legs[legs.length - 1].stay = 0.5; seated.push({ path: legs[0].path, len: legs[0].len, seat: legs[0].path[0], seatYaw: 0, sit: t.wait, stay: 0, ph: t.ph, look: t.look, tour: legs }); }
      }
      let floorCrowd: Crowd | null = null;
      if (seated.length) {
        // คนทั้งชั้น = InstancedMesh สองตัว (people.ts) สีต่อชิ้นอยู่ใน instanceColor วัสดุจึงเป็นสีขาว
        floorCrowd = buildCrowd(seated, ML(0xffffff), K, 1, inv); g.add(...floorCrowd.meshes); crowds.push({ fl, crowd: floorCrowd });
      }
      const leafGeo = () => new THREE.BoxGeometry(L0, 1.25, 0.06).translate(L0 / 2, 0.625, 0);
      if (leaves.length) {
        // สีต่อบานอยู่ใน instanceColor (ประตูหนีไฟแดง ประตูห้องเย็นเทา) วัสดุจึงเป็นสีขาว
        const im = new THREE.InstancedMesh(leafGeo(), ML(0xffffff), leaves.length), col = new THREE.Color();
        leafColors.forEach((c, i) => im.setColorAt(i, col.setHex(c)));
        im.castShadow = true; im.frustumCulled = false; g.add(im); fl.walls.push(im);
        const set = { fl, im, crowd: floorCrowd, doors: leaves, inv }; doorSets.push(set); placeDoors(set);
      }
      if (glassLeaves.length) {
        const im = new THREE.InstancedMesh(leafGeo(), mGlass(), glassLeaves.length);
        im.frustumCulled = false; g.add(im); fl.walls.push(im);
        const set = { fl, im, crowd: floorCrowd, doors: glassLeaves, inv }; doorSets.push(set); placeDoors(set);
      }
      for (const [mat, bk] of buckets) for (const [list, cast] of [[bk.cast, true], [bk.flat, false]] as const) {
        if (!list.length) continue;
        const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); list.forEach((x) => x.dispose());
        if (mat === mWall || mat === mShell || mat === mTrim || mat === mTint.glass || mat === mTint.lamp || wallMats.has(mat)) fl.walls.push(m);
      }
      if (fi > 0) { const m = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(RISER_X, 0, RISER_Z), new THREE.Vector3(RISER_X, -1, RISER_Z)]), M(new THREE.LineBasicMaterial({ color: K.strong }), 0.55)); g.add(m); risers.push({ m, fl }); }
      for (const p of pins) {
        if (p.b !== bi || p.f !== fi) continue;
        const col = K.cat[p.cat], [x, z] = toLocal(p.x, p.y);
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0, z), new THREE.Vector3(x, PIN_H, z)]), M(new THREE.LineBasicMaterial({ color: col }), 0.9)));
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), M(new THREE.MeshBasicMaterial({ color: col }))); head.position.set(x, PIN_H, z); head.scale.set(ix, 1, iz); g.add(head);
        if (p.cat === "ap") {
          // รัศมีสัญญาณโดยประมาณ (WIFI_R หน่วย) — เปิดด้วย view.wifi
          const disc = new THREE.Mesh(new THREE.CircleGeometry(WIFI_R, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
          disc.rotation.x = -Math.PI / 2; disc.scale.set(ix, iz, 1); disc.position.set(x, 0.07, z); disc.visible = false; g.add(disc); wifiDiscs.push({ m: disc, fl });
        }
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.09, z); g.add(ring); rings.push({ m: ring, fl, ph: p.pid * 0.37 });
        const a = new THREE.Vector3(x, 0.12, z), mid = new THREE.Vector3(x, 0.12, RISER_Z), c = new THREE.Vector3(RISER_X, 0.12, RISER_Z);
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, mid, c]), M(new THREE.LineBasicMaterial({ color: col }), 0.38)));
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), M(new THREE.MeshBasicMaterial({ color: col }))); dot.scale.set(ix, 1, iz); g.add(dot); links.push({ m: dot, fl, a, mid, c, ph: p.pid * 0.23 });
      }
      scene.add(g); floors.push(fl);
    }));
    allFloors();
    selMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: K.trim, transparent: true, opacity: 0.4, depthWrite: false }));
    selMesh.rotation.x = -Math.PI / 2; selMesh.visible = false;
    wallGhost = new THREE.Mesh(new THREE.BoxGeometry(1, WALL_H + 0.1, 0.3), new THREE.MeshBasicMaterial({ color: K.trim, transparent: true, opacity: 0.55, depthWrite: false }));
    wallGhost.visible = false; wallAim = null;
    openSel = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: K.trim, transparent: true, opacity: 0.35, depthWrite: false }));
    openSel.visible = false;
    // ลิฟต์
    buildings.forEach((b, bi) => {
      const n = b.floors.length, r = b.floors.map((rs) => rs.find((x) => x.kind === "lift")).find(Boolean); if (!r || n < 2) return;
      const [kx, kz] = plateScale(b.size), [x0, z0] = toLocal(r.x, r.y), cw = clamp(r.w * PLATE_W * kx - 0.2, 1.5, 2.6), cd = clamp(r.h * PLATE_D * kz - 0.2, 1.5, 2.6), h = 1.9;
      const g = new THREE.Group(); g.position.set(b.pos[0], 0, b.pos[1]); g.rotation.y = b.rot ?? 0; g.visible = false;
      const car = new THREE.Group(); car.position.set((x0 + (r.w * PLATE_W) / 2) * kx, 0, (z0 + (r.h * PLATE_D) / 2) * kz);
      const edge = new THREE.LineBasicMaterial({ color: K.trim });
      car.add(new THREE.Mesh(new THREE.BoxGeometry(cw, h, cd).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color: K.trim, transparent: true, opacity: 0.28, depthWrite: false })));
      // ไฟเพดานของตู้ (แผ่นสว่าง + แสงจริงส่องพื้นชั้นรอบตู้) ให้เห็นตู้ชัดเมื่อมองทั้งตึก
      car.add(new THREE.Mesh(new THREE.BoxGeometry(cw * 0.8, 0.05, cd * 0.8).translate(0, h - 0.03, 0), new THREE.MeshBasicMaterial({ color: 0xfff1c9 })));
      const glow = new THREE.PointLight(0xffe2a0, 9, 7, 1.6); glow.position.set(0, h * 0.6, 0); car.add(glow);
      car.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(cw, h, cd).translate(0, h / 2, 0)), edge));
      car.add(new THREE.Mesh(new THREE.BoxGeometry(cw, 0.06, cd).translate(0, 0.03, 0), new THREE.MeshLambertMaterial({ color: K.strong })));
      const door = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.7, h * 0.86, 0.04).translate(0, h * 0.45, cd / 2), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); car.add(door);
      const riders = [0, 1, 2].map((i) => {
        const p = new THREE.Group(), shirt = new THREE.MeshLambertMaterial({ color: K.shirt[(bi + i * 2) % K.shirt.length] });
        p.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.82, 10).translate(0, 0.47, 0), shirt), new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 9).translate(0, 1.1, 0), new THREE.MeshLambertMaterial({ color: K.skin[i % K.skin.length] })));
        p.position.set((i - 1) * Math.min(0.46, cw / 3.6), 0.06, i === 1 ? -cd * 0.18 : cd * 0.1); car.add(p); return p;
      });
      // ปล่องลิฟต์: ราวตั้งสี่มุม (สูง 1 หน่วย ยืดตามระยะชั้นทุกเฟรม)
      const shaft = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([sx, sz]) => [new THREE.Vector3((sx * (cw + 0.16)) / 2, 0, (sz * (cd + 0.16)) / 2), new THREE.Vector3((sx * (cw + 0.16)) / 2, 1, (sz * (cd + 0.16)) / 2)])), new THREE.LineBasicMaterial({ color: K.line, transparent: true, opacity: 0.55 }));
      shaft.position.copy(car.position);
      g.add(car, shaft); scene.add(g);
      // ลำดับชั้นที่จอด: ล่างสุด → บนสุด → สลับเข้าหากลาง → กลับล่างสุด · จอด 3.4 วินาที วิ่งชั้นละ 1.15 วินาที
      const seq: number[] = []; for (let lo = 0, hi = n - 1; lo <= hi; lo++, hi--) { seq.push(lo); if (hi !== lo) seq.push(hi); }
      const legs: (typeof lifts)[number]["legs"] = []; let t = (bi * 2.3) % 3;
      seq.forEach((a, i) => { const c = seq[(i + 1) % seq.length], load = [2, 1, 3, 0, 2, 1][i % 6]; legs.push({ t0: t, t1: t + 3.4, a, c: a, move: false, riders: load }); t += 3.4; const dur = Math.abs(c - a) * 1.15; legs.push({ t0: t, t1: t + dur, a, c, move: true, riders: load }); t += dur; });
      lifts.push({ b: bi, n, g, car, shaft, door, riders, legs, total: t, h });
    });
    applyHidden(); rainObj = null; applyAtmos(false);
    // ของวางรอบแคมปัส (รถ ปั๊ม ลานจอด เส้นทางรถ ~1 วิ กับของวางจริง 149 ชิ้น) ไม่ขึ้นกับไฟในอาคาร ห้อง หมุด โต๊ะ — ย้ายชุดเดิมมาฉากใหม่ถ้าข้อมูลที่ใช้สร้างไม่เปลี่ยน (วัด 2569-10-17)
    const cin = campusInput();
    if (campusPart && campusSrc && campusSrc.list === cin.list && campusSrc.key === cin.key) {
      scene.add(campusPart.group); for (const m of [campGhost, campSel, campHover]) if (m) scene.add(m); syncCampus();
    } else { campusPart = null; campGhost = null; campSel = null; buildCampus(); }
    syncSel(); syncGhost(); syncOpening(); size();
  }
  /** กรอบเน้นของช่องเปิดที่เลือก + ซ่อนเงาตัวอย่างเมื่อเลิกวาง */
  function syncOpening() {
    if (!wallGhost || !openSel) return;
    const fl = level() === "floor" ? floorOf(view.b!, view.f!) : undefined, s = view.selOpening;
    const hit = fl && s ? fl.openHits.find((h) => h.userData.open.room === s.room && h.userData.open.i === s.i) : undefined;
    openSel.visible = !!hit;
    if (hit && fl) { const p = (hit.geometry as THREE.BoxGeometry).parameters; fl.g.add(openSel); openSel.position.copy(hit.position); openSel.scale.set(p.width + 0.12, p.height + 0.12, p.depth + 0.12); }
    if (!view.wall || !fl) { wallGhost.visible = false; wallAim = null; } else fl.g.add(wallGhost);
  }

  function size() {
    const w = viewEl.clientWidth, h = viewEl.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality));
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }

  function aim() {
    const lv = level(), k = Math.max(1, 1.35 / (viewEl.clientWidth / Math.max(1, viewEl.clientHeight)));
    const sb = lv === "campus" && showcase !== null ? buildings[showcase] : undefined;
    if (sb) {
      // โหมดนำเสนอ: เล็งกลางความสูงของอาคาร ถอยพอให้เห็นทั้งหลังกับลานรอบ ๆ มองเฉียงลงพ้นหลังคาบ้านข้างเคียง (หมุนรอบใน frame)
      const n = Math.max(1, sb.floors.length), big = Math.max(1, Math.max(sb.size?.[0] || PLATE_W, sb.size?.[1] || PLATE_D) / 30);
      // กล้องสูงอย่างน้อย 30 ม. (สูงกว่าหลังคาทุกอาคารรวมของบนดาดฟ้า 115) — เดิมวงหมุนรอบ 123 ผ่านกลางยอด 115 แล้วจอขาวทั้งจอ
      const y = n * 1.3, r = (40 + n * 5) * k * big;
      Object.assign(goal, { x: sb.pos[0], z: sb.pos[1], y, r, el: Math.max(0.4, Math.asin(Math.min(0.95, (30 - y) / r))) });
    } else if (lv === "campus") {
      // จัดให้ทุกอาคารอยู่ในกรอบ: เล็งกลางกลุ่มอาคาร ระยะตามระยะกระจาย
      let cx = 0, cz = 0, span = 40;
      if (buildings.length) {
        const xs = buildings.map((b) => b.pos[0]), zs = buildings.map((b) => b.pos[1]);
        cx = (Math.min(...xs) + Math.max(...xs)) / 2; cz = (Math.min(...zs) + Math.max(...zs)) / 2;
        span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + PLATE_W;
      }
      Object.assign(goal, { x: cx, y: -1, z: cz, r: Math.max(64, span * 0.92) * k, el: 0.56 });
    } else {
      const b = buildings[view.b!]; if (!b) return;
      const n = b.floors.length, ge = gapOpen();
      // อาคารที่ยาวกว่า 30 ม. (เช่น 111 รวมส่วนต่อเติม) ถอยกล้องตามขนาด · มองจากบน: ถอยจนเห็นทั้งแผ่นชั้นตามทิศที่อาคารหัน
      const bw = b.size?.[0] || PLATE_W, bd = b.size?.[1] || PLATE_D, big = Math.max(1, Math.max(bw, bd) / 30);
      const rc = Math.abs(Math.cos(b.rot ?? 0)), rs = Math.abs(Math.sin(b.rot ?? 0)), fovT = 2 * Math.tan((cam.fov * Math.PI) / 360);
      const fit = Math.max((rc * bd + rs * bw) / fovT, (rc * bw + rs * bd) / (fovT * (viewEl.clientWidth / Math.max(1, viewEl.clientHeight)))) * 1.12;
      if (view.shell) Object.assign(goal, { x: b.pos[0], z: b.pos[1], y: n * 1.7, r: (44 + n * 5) * k * big, el: 0.34 });
      else if (lv === "building" && view.flat) {
        // เรียงระนาบเดียว: ถอยจนเห็นทุกชั้นในแถว มองเฉียงลงจากทิศใต้
        const w = n * flatStep(b), aspect = viewEl.clientWidth / Math.max(1, viewEl.clientHeight), tau = Math.PI * 2;
        Object.assign(goal, { x: b.pos[0], z: b.pos[1], y: 0, r: Math.max((rc * bd + rs * bw) / fovT, w / (fovT * aspect)) * 1.5, el: 1.12 });
        cur.yaw = ((cur.yaw % tau) + tau) % tau; if (cur.yaw > Math.PI) cur.yaw -= tau; goal.yaw = 0;
      }
      else if (lv === "building") {
        // ถอยเท่าที่ต้องใช้จริง: ความสูงของกองชั้น + ความลึกของแผ่นชั้นที่เห็นเฉียง และความกว้างตามสัดส่วนจอ (เดิมคูณตามด้านยาวอย่างเดียว อาคารยาวจึงเล็กอยู่กลางจอ และอาคารหลายชั้นถูกตัดชั้นบน)
        const el = 0.44, aspect = viewEl.clientWidth / Math.max(1, viewEl.clientHeight), dep = rc * bd + rs * bw, wid = rc * bw + rs * bd;
        Object.assign(goal, { x: b.pos[0], z: b.pos[1], y: ((n - 1) * ge) / 2, r: Math.max(40 * k, (((n - 1) * ge + 4) * Math.cos(el) + dep * 0.75) / fovT, wid / (fovT * aspect)) * 1.3, el });
      }
      else {
        // มุมเอียง: อาคารที่ยาวไปทางลึกของจอ (หันคนละทิศกับ 115) ต้องถอยตามความลึกที่เห็นเฉียง ไม่งั้นผังล้นขอบล่าง
        const aspect = viewEl.clientWidth / Math.max(1, viewEl.clientHeight), tilt = Math.max(31 * k, (rc * bd + rs * bw) * 2.07, ((rc * bw + rs * bd) / (fovT * aspect)) * 1.15); // 2.07 = ระยะต่อความลึกที่ทำให้อาคาร 115 (ลึก 15 ม. ระยะ 31) พอดีจอ
        Object.assign(goal, { x: b.pos[0], z: b.pos[1], y: view.f! * ge, r: view.top ? Math.max(36 * k, fit) : tilt, el: view.top ? 1.53 : 0.8 });
        const fl = view.focus ? floorOf(view.b!, view.f!) : undefined;
        if (fl && view.focus) { fl.g.updateMatrixWorld(); const [lx, lz] = toLocal(view.focus.x, view.focus.y); v3.set(lx, 0, lz).applyMatrix4(fl.g.matrixWorld); Object.assign(goal, { x: v3.x, z: v3.z, r: 17 * k }); }
        if (view.top) { const tau = Math.PI * 2; cur.yaw = ((cur.yaw % tau) + tau) % tau; if (cur.yaw > Math.PI) cur.yaw -= tau; goal.yaw = 0; }
      }
    }
    zoom = 1; home.x = goal.x; home.y = goal.y; home.z = goal.z;
  }

  const anchors = new WeakMap<Element, { raw: string; gen: number; fl: FloorG | null; world: THREE.Vector3 | null; x: number; y: number; z: number; w: number; h: number; /** ค่าที่เขียนลง style ครั้งล่าสุด — ไม่เขียนซ้ำเมื่อกล้องนิ่ง */ tf?: string; vis?: string }>();
  function placeOverlay() {
    const w = viewEl.clientWidth, h = viewEl.clientHeight, taken: [number, number, number, number][] = [];
    // ขอบที่ถูกแผงบัง (บน ขวา ล่าง ซ้าย หน่วย px) — หน้าเว็บตั้ง data-safe ที่กล่องฉากตอนเต็มจอ
    const safe = (viewEl.dataset.safe ?? "").split(",").map(Number); while (safe.length < 4) safe.push(0); for (let i = 0; i < 4; i++) if (!Number.isFinite(safe[i])) safe[i] = 0;
    // สองรอบ: ปุ่มและป้ายหลัก (ไม่มี data-fit) วางก่อนและจองพื้นที่ แล้วป้าย data-fit จึงหลบ
    const kids = Array.from(overlay.children) as HTMLElement[];
    for (const el of [...kids.filter((x) => x.dataset.fit === undefined), ...kids.filter((x) => x.dataset.fit !== undefined)]) {
      const raw = el.dataset.at; if (!raw) continue;
      let a = anchors.get(el);
      if (!a || a.raw !== raw || a.gen !== gen) {
        if (raw.startsWith("w|")) { const [, x, y, z] = raw.split("|").map(Number); a = { raw, gen, fl: null, world: new THREE.Vector3(envOrigin.x + x, y, envOrigin.z + z), x: 0, y: 0, z: 0, w: 0, h: 0 }; }
        else if (raw === "hub" || raw === "isp") a = { raw, gen, fl: null, world: raw === "hub" ? under.hubP.clone().setY(UNDER_Y - 2.2) : under.ispP, x: 0, y: 0, z: 0, w: 0, h: 0 };
        else { const [b, f, x, y, z] = raw.split("|").map(Number); a = { raw, gen, fl: floorOf(b, f) ?? null, world: null, x, y, z, w: 0, h: 0 }; }
        anchors.set(el, a);
      }
      let ok: boolean;
      if (a.world) { v3.copy(a.world); ok = under.a > 0.5; }
      else if (a.fl) { v3.set(a.x, a.y, a.z).applyMatrix4(a.fl.g.matrixWorld); ok = a.fl.a > 0.5; }
      else { if (a.vis !== "hidden") { el.style.visibility = "hidden"; a.vis = "hidden"; } continue; }
      v3.project(cam); ok = ok && v3.z < 1;
      let px = ((v3.x + 1) / 2) * w, py = ((1 - v3.y) / 2) * h;
      if (ok && el.dataset.fit !== undefined) {
        // ป้ายชื่อห้อง: ซ่อนตัวที่ทับป้ายที่วางไปก่อน (ห้องเล็กที่อยู่ติดกัน) — ซูมเข้าแล้วโผล่เอง
        if (!a.w) a.w = el.offsetWidth || 60;
        const box: [number, number, number, number] = [px - a.w / 2 - 3, py - 11, px + a.w / 2 + 3, py + 11];
        // ป้ายที่ตกอยู่ใต้แผงของเต็มจอ (ขอบที่หน้าเว็บแจ้งผ่าน data-safe) ซ่อนไว้
        if (py < safe[0] || py > h - safe[2] || px < safe[3] || px > w - safe[1] || taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) ok = false; else taken.push(box);
      }
      else if (ok) {
        if (!a.w) { a.w = el.offsetWidth || 60; a.h = el.offsetHeight || 24; }
        const [ax, ay] = (el.dataset.an ?? "-50%, -50%").split(",").map((v) => parseFloat(v) / 100);
        let left = px + a.w * ax, topY = py + a.h * ay;
        // ป้ายชื่ออาคารและแถบปุ่มของชิ้นที่เลือก: ดันเข้ามาในพื้นที่ว่างของฉาก ไม่ให้จมใต้แถบของเต็มจอหรือถูกตัดที่ขอบ
        if (el.classList.contains("nxfb-tag") || el.classList.contains("nxfp-qbar")) {
          const nl = clamp(left, safe[3] + 4, Math.max(safe[3] + 4, w - safe[1] - a.w - 4)), nt = clamp(topY, safe[0] + 4, Math.max(safe[0] + 4, h - safe[2] - a.h - 4));
          px += nl - left; py += nt - topY; left = nl; topY = nt;
        }
        taken.push([left, topY, left + a.w, topY + a.h]);
      }
      const vis = ok ? "" : "hidden";
      if (a.vis !== vis) { el.style.visibility = vis; a.vis = vis; }
      if (ok) { const tf = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(${el.dataset.an ?? "-50%, -50%"})`; if (a.tf !== tf) { el.style.transform = tf; a.tf = tf; } }
    }
  }

  let drag: { x: number; y: number; yaw: number; el: number; moved: boolean; pan: boolean; gx: number; gz: number } | null = null;
  /** ตำแหน่งกล้องตอนเริ่มลากหันมองรอบตัว (ซูมใกล้ระดับแคมปัส) */
  let lookFrom: { x: number; y: number; z: number } | null = null;
  let pinDrag: { pid: number; el: HTMLElement; sx: number; sy: number; moved: boolean; x: number; y: number } | null = null;
  let swallowClick = false;
  /** กำลังลากของรอบแคมปัสที่เลือกอยู่: ox, oz = ระยะจากจุดที่จับถึงกลางชิ้น · x, z = ตำแหน่งใหม่ (กรอบเน้นตามเคอร์เซอร์ ตัวชิ้นย้ายตอนปล่อย) */
  /** กำลังลากของวางหรือโต๊ะที่เลือกอยู่ในชั้น: ox, oz = ระยะจากจุดที่จับถึงกลางชิ้น (พิกัดของกลุ่มชั้น) · x, y = ตำแหน่งใหม่เป็นสัดส่วน */
  let itemDrag: { kind: "prop" | "desk"; id: number; fl: FloorG; ox: number; oz: number; x: number; y: number; sx: number; sy: number; moved: boolean; /** ชิ้นที่ยังไม่ได้เลือก — เลือกให้เมื่อเริ่มลาก · กดแล้วไม่ลาก = กดเลือกตามปกติ */ fresh: boolean } | null = null;
  /** นิ้วที่แตะฉากอยู่ (จอสัมผัส) — สองนิ้ว = บีบซูม ยกเลิกการหมุน/ลากที่เริ่มจากนิ้วแรก */
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; zoom: number } | null = null;
  const touchGap = () => { const [a, c] = [...touches.values()]; return Math.hypot(a.x - c.x, a.y - c.y); };
  const floorPoint = (fl: FloorG, e: PointerEvent) => { aimRay(e); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -fl.g.position.y), groundHit) ? fl.g.worldToLocal(groundHit.clone()) : null; };
  let campDrag: { id: number; ox: number; oz: number; x: number; z: number; sx: number; sy: number; moved: boolean; /** ชิ้นที่ยังไม่ได้เลือก — เลือกให้เมื่อเริ่มลาก */ fresh: boolean } | null = null;

  function frame(t: number) {
    // อัตราเข้าหาเป้าหมายคิดจากเวลาจริง ไม่ใช่จำนวนเฟรม — แท็บเบื้องหลังหรือเครื่องช้า (ไม่กี่เฟรมต่อวินาที) ชั้นและกล้องยังไปถึงที่ในเวลาเท่าเดิม
    const dt = clamp((t - lastT) / 1000 || 0.016, 0.001, 1); lastT = t;
    const lv = level(), k = reduce ? 1 : 1 - Math.exp(-dt * 5.3), ge = gapOpen(), ts = t / 1000;
    const flat = isFlat(), shell = isShell();
    for (const fl of floors) {
      const B = buildings[fl.b], mine = fl.b === view.b;
      let y = fl.f * GAP_CAMPUS, a = 1, tx = B.pos[0], wk = 1;
      if (lv !== "campus") {
        if (!mine) a = 0.06;
        else if (shell) y = fl.f * GAP_CAMPUS;
        else if (lv === "building") { y = flat ? 0 : fl.f * ge; if (flat) tx += (fl.f - (B.floors.length - 1) / 2) * flatStep(B); }
        else { y = fl.f * ge + (fl.f > view.f! ? 30 : 0); a = fl.f === view.f ? 1 : fl.f > view.f! ? 0 : 0.12; if (fl.f === view.f) wk = view.walls === "none" ? 0 : view.walls === "full" ? 2 : 1; }
      }
      fl.g.position.y += (y - fl.g.position.y) * k; fl.g.position.x += (tx - fl.g.position.x) * k; fl.a += (a - fl.a) * k;
      // ความสูงผนังของชั้นที่เปิดอยู่ (view.walls): ยืดชิ้นผนังตามแกนตั้ง · 0 = ซ่อน
      if (fl.wk !== wk || (fl.walls[0] && fl.walls[0].scale.y !== Math.max(fl.wk, 0.03))) {
        fl.wk = Math.abs(wk - fl.wk) < 0.004 ? wk : fl.wk + (wk - fl.wk) * k;
        for (const o of fl.walls) { o.visible = fl.wk > 0.03; o.scale.y = Math.max(fl.wk, 0.03); }
      }
      for (const m of fl.mats) setAlpha(m, (m.userData.base as number) * fl.a);
      // ระดับแคมปัส: อาคารที่มีผิวนอกซ่อนชั้นข้างใน (คิ้วสีและขอบแผ่นชั้นเคยโผล่ทะลุผนังผิวนอก ทำให้ตึกไม่เหมือนแบบ) — แผ่นชั้นยังรับการกดเลือกอาคารได้ เพราะการยิงรังสีไม่ดูค่า visible
      fl.g.visible = fl.a > 0.015 && !((lv === "campus" || (shell && mine)) && (skinAlpha[fl.b] ?? 0) > 0.6 && !!B.skin);
    }
    for (const L of lifts) {
      const show = lv !== "campus" && view.b === L.b && !flat && !shell, f0 = show ? floorOf(L.b, 0) : undefined, f1 = show ? floorOf(L.b, 1) : undefined;
      L.g.visible = !!(f0 && f1); if (!f0 || !f1) continue;
      const tt = reduce ? 0 : ts % L.total, leg = L.legs.find((x) => tt >= x.t0 && tt < x.t1) ?? L.legs[0], u = leg.move ? (tt - leg.t0) / (leg.t1 - leg.t0) : 0, e = u * u * (3 - 2 * u), p = leg.a + (leg.c - leg.a) * e;
      const step = lv === "building" ? f1.g.position.y - f0.g.position.y : ge;
      L.car.position.y = f0.g.position.y + p * step + 0.04; L.car.visible = lv === "building" || Math.abs(p - view.f!) < 0.8;
      L.shaft.visible = lv === "building"; L.shaft.position.y = f0.g.position.y; L.shaft.scale.y = Math.max(0.01, step * (L.n - 1) + L.h + 0.2);
      L.door.visible = !leg.move; L.riders.forEach((r, i) => { r.visible = i < leg.riders; });
    }
    for (const r of rings) { const f = reduce ? 0.35 : (t / 1800 + r.ph) % 1, s = 1 + f * 2.6; r.m.scale.set(s * r.fl.ix, s * r.fl.iz, 1); (r.m.material as Mat).opacity = (1 - f) * 0.85 * r.fl.a; }
    for (const r of risers) { const below = floorOf(r.fl.b, r.fl.f - 1); if (below) r.m.scale.y = clamp(r.fl.g.position.y - below.g.position.y, 0.01, 14); }
    for (const d of links) {
      if (d.fl.a < 0.05) continue;
      const f = reduce ? 0.5 : (t / 2600 + d.ph) % 1, l1 = Math.abs(d.a.z - d.mid.z), l2 = Math.abs(d.mid.x - d.c.x), s = f * (l1 + l2);
      if (s < l1) d.m.position.lerpVectors(d.a, d.mid, l1 ? s / l1 : 1); else d.m.position.lerpVectors(d.mid, d.c, l2 ? (s - l1) / l2 : 1);
    }
    // คน: นั่ง → ลุก → เดินไปตามเส้นทาง → ยืนพักที่ปลายทาง → เดินกลับ → นั่ง · ชั้นที่มองไม่เห็นไม่คำนวณ · ลดการเคลื่อนไหว = นั่งอยู่กับที่
    for (const c of crowds) if (c.fl.a >= 0.05) c.crowd.update(ts, dt, reduce);
    // ประตูเปิดเมื่อมีคนอยู่ใกล้ช่องประตู แล้วค่อย ๆ ปิด
    if (!reduce) for (const d of doorSets) {
      if (d.fl.a < 0.05 || !d.crowd) continue;
      const p = d.crowd.pos; let changed = false;
      for (const door of d.doors) {
        let near = 0;
        for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i] - door.cx) < 1.25 && Math.abs(p[i + 1] - door.cz) < 1.25) { near = 1; break; }
        const na = door.a + (near - door.a) * Math.min(1, dt * 6);
        if (Math.abs(na - door.a) > 0.002) { door.a = na; changed = true; }
      }
      if (changed) placeDoors(d);
    }
    for (const w of wifiDiscs) { w.m.visible = !!view.wifi && w.fl.a > 0.05; if (w.m.visible) (w.m.material as Mat).opacity = (reduce ? 0.13 : 0.1 + 0.04 * Math.sin(ts * 1.6)) * w.fl.a; }
    for (const b of beacons) if (b.fl.a > 0.05) { const s = reduce ? 1.2 : 1 + 0.55 * Math.abs(Math.sin(ts * 3.2 + b.ph)); b.m.scale.set(s * b.fl.ix, s, s * b.fl.iz); }
    if (selMesh?.visible) (selMesh.material as Mat).opacity = reduce ? 0.4 : 0.3 + 0.18 * Math.sin(ts * 4);
    // สภาพแวดล้อมจางลงเมื่อเข้าอาคาร · ผิวนอกของอาคารเห็นเฉพาะระดับแคมปัส (ไม่งั้นบังชั้นที่กางออก)
    envA.env += ((lv === "campus" ? 1 : flat ? 0 : lv === "building" ? 0.4 : 0.14) - envA.env) * k; envA.skin += ((lv === "campus" ? 1 : 0) - envA.skin) * k;
    for (const p of envParts) if (p.skin) { p.a += ((lv === "campus" || (shell && p.b === view.b) ? 1 : 0) - p.a) * k; skinAlpha[p.b] = p.a; }
    for (const p of campusPart ? [...envParts, { ...campusPart, skin: false, b: -1, a: 1 }] : envParts) {
      const a = p.skin ? p.a : envA.env;
      p.group.visible = a > 0.02;
      if (p.group.visible) for (const m of p.mats) setAlpha(m, (m.userData.base as number) * a);
      // รถและคนเดินระหว่างอาคาร: เฉพาะระดับแคมปัส (เข้าอาคารแล้วผิวนอกหาย จะเห็นคนที่อยู่ในตัวอาคาร)
      // ชนิดที่ผู้ใช้ซ่อน (รถ คน) ยังคำนวณการเคลื่อนต่อ — กติกาจราจรระหว่างรถกับคนเดินเหมือนเดิม แค่ไม่วาด
      if (p.live) { const on = envA.skin > 0.5; for (const o of p.live) o.visible = on && !(o.userData.hide && hideKinds.has(o.userData.hide as string)); if (on) p.update?.(ts, dt); }
    }
    const ua = lv === "campus" ? 1 : lv === "building" ? 0.8 : 0.3;
    under.a += (ua - under.a) * k;
    for (const m of under.mats) m.opacity = (m.userData.base as number) * under.a;
    for (const d of under.pk) { let f = reduce ? d.ph : ((t / 5200) * d.sp + d.ph) % 1; if (d.dir < 0) f = 1 - f; d.m.position.copy(d.path.getPointAt(f)); }
    if (under.hub && !reduce) { under.hub.rotation.y = t / 1400; under.hub.rotation.x = t / 2300; }
    if ((view.spin || (showcase !== null && lv === "campus")) && !drag && !pinDrag && !reduce && lv !== "floor" && !flat) goal.yaw += dt * 0.072;
    // W A S D เดินในระดับแคมปัส (ผู้ใช้ขอ 2569-10-15) — ไปตามทิศที่กล้องหัน ความเร็วตามระยะกล้อง (ใกล้ = เดินช้า ไกล = เลื่อนเร็ว) · Shift เร็วขึ้น
    if (walkKeys.size && lv === "campus" && showcase === null) {
      const f = (walkKeys.has("w") ? 1 : 0) - (walkKeys.has("s") ? 1 : 0), s = (walkKeys.has("d") ? 1 : 0) - (walkKeys.has("a") ? 1 : 0);
      const v = clamp(cur.r * 0.9, 1.5, 60) * (walkKeys.has("shift") ? 2.5 : 1) * dt, sy = Math.sin(cur.yaw), cy = Math.cos(cur.yaw);
      goal.x = clamp(goal.x + (-sy * f + cy * s) * v, home.x - PAN_MAX, home.x + PAN_MAX); goal.z = clamp(goal.z + (-cy * f - sy * s) * v, home.z - PAN_MAX, home.z + PAN_MAX);
      // บินขึ้นลง (Space / Ctrl — เฉพาะเต็มจอ ดู onKey): ยกจุดเล็งทั้งจุด กล้องขึ้นตาม · ไม่ต่ำกว่าพื้น ไม่สูงเกิน 300 ม.
      const u = (walkKeys.has("space") ? 1 : 0) - (walkKeys.has("control") ? 1 : 0);
      if (u) goal.y = clamp(goal.y + u * Math.max(v, 3 * dt * (walkKeys.has("shift") ? 2.5 : 1)), 0, 300);
    }
    // ซูมใกล้ (มองรอบตัว): ตามเป้าเร็วขึ้น มุมมองไม่หน่วงตามมือ · ทุกค่าใช้อัตราเดียวกัน ไม่งั้นตำแหน่งกล้องแกว่งระหว่างหมุน
    const kc = lv === "campus" && zoom > 4 && !reduce ? 1 - Math.exp(-dt * 14) : k;
    cur.yaw += (goal.yaw - cur.yaw) * kc; cur.el += (goal.el - cur.el) * kc; cur.x += (goal.x - cur.x) * kc; cur.y += (goal.y - cur.y) * kc; cur.z += (goal.z - cur.z) * kc;
    cur.r += (goal.r / zoom - cur.r) * k;
    // ซูมใกล้ระดับแคมปัส (เข้าไปดูในร้านกาแฟ — ผู้ใช้แจ้ง 2569-10-15): ยกจุดที่มองขึ้นระดับสายตา ไม่งั้นกล้องจมพื้น
    // ระยะตัดหน้ากล้องลดตามระยะ (ใกล้แล้วผนังตรงหน้าไม่ขาดเป็นรู) · ไกลคง 0.5 ไว้ เส้นจราจรที่ลอยเหนือถนนไม่กี่มิลลิเมตรจะไม่กะพริบ
    const lift = lv === "campus" ? clamp((12 - cur.r) / 10, 0, 1) * CLOSE_LIFT : 0, near = lv === "campus" ? clamp(cur.r * 0.02, 0.03, 0.5) : 0.5;
    if (Math.abs(cam.near - near) > 1e-3) { cam.near = near; cam.updateProjectionMatrix(); }
    cam.position.set(cur.x + cur.r * Math.cos(cur.el) * Math.sin(cur.yaw), cur.y + lift + cur.r * Math.sin(cur.el), cur.z + cur.r * Math.cos(cur.el) * Math.cos(cur.yaw));
    cam.lookAt(cur.x, cur.y + lift, cur.z);
    // ฝนไม่ตกในอาคาร: ระดับชั้นมองลงไปในห้อง เส้นฝนจะทับผังและป้ายชื่อห้อง
    if (rainObj) { rainObj.visible = atmos.weather === "rain" && level() !== "floor"; if (rainObj.visible) rainObj.position.set(cur.x, reduce ? 0 : -((ts * 46) % 35), cur.z); }
    // กรอบเงาแดด (±90 ม.) ตามจุดที่กล้องมอง ทีละ 4 ม. (ลงตัวกับขนาดช่องของแผนที่เงา — เงาไม่สั่นตอนเลื่อน) · ซอยต่อถึงปั๊มบางจากห่าง ~500 ม. เดิมกรอบอยู่ที่โรงพยาบาลตลอด ไกลไปไม่มีเงา (2569-10-16)
    if (sunL) { const tx = Math.round(cur.x / 4) * 4, tz = Math.round(cur.z / 4) * 4, tg = sunL.target.position; if (tg.x !== tx || tg.z !== tz) { sunL.position.x += tx - tg.x; sunL.position.z += tz - tg.z; tg.set(tx, 0, tz); sunL.target.updateMatrixWorld(); shadowDirty = true; } }
    // Extreme (ระดับ 4 ของ Ultra) วาดแผนที่เงาทุกเฟรม — ระดับอื่นเว้นเฟรม
    if (shadowDirty || ++shadowTick % 2 === 0 || ultra?.tier() === 4) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    // โหมด Ultra ระดับแคมปัส: รถใกล้กล้อง (≤6 คัน ≤40 ม.) เป็นแบบคมชัด — ไฟล์โหลดตอนเปิด Ultra ครั้งแรก (setUltra)
    placeLights();
    tickVehicleLod(!!ultra && lv === "campus", cam.position);
    if (ultra) ultra.render(scene, cam); else renderer.render(scene, cam);
    placeOverlay();
    if (stale.length) { for (const old of stale) disposeTree(old); stale = []; }
  }
  // ไม่จำกัดเฟรม (ผู้ใช้สั่ง 2569-10-14 — เดิมมีเพดาน ~60) วาดทุกครั้งที่เบราว์เซอร์เรียก = เท่าอัตรารีเฟรชของจอ (60/120/144 Hz)
  // เบราว์เซอร์ไม่ให้วาดเกินอัตรารีเฟรช · กล่องฉากเลื่อนพ้นจอ = ไม่วาด
  function loop(t: number) {
    if (dead) return; raf = requestAnimationFrame(loop);
    if (!viewEl.clientWidth || !onScreen || warming) return;
    frame(t);
    fpsN++; if (t - fpsT >= 500) { fpsVal = fpsT ? (fpsN * 1000) / (t - fpsT) : 0; fpsN = 0; fpsT = t; }
  }
  /** วาดทันทีหนึ่งเฟรม — แท็บที่อยู่เบื้องหลังหยุด requestAnimationFrame เวทีจะว่างจนกว่าจะกลับมาที่แท็บ */
  // ทุกครั้งที่ฉากถูกสร้างใหม่ (build/buildCampus) จะตามด้วย flush — ใส่การซ่อนตามชนิดที่นี่ ของที่สร้างใหม่จึงซ่อนตามค่าเดิมเสมอ
  /**
   * วัสดุสองหน้าทุกตัววาดรอบเดียว (forceSinglePass): three วาดวัสดุโปร่งแสง + DoubleSide สองรอบ และสั่ง needsUpdate ทุกรอบ = หาชุด shader ใหม่ (getParameters) ทุกการวาด
   * วัสดุของฉากส่วนใหญ่เป็นสองหน้า — ตอนจาง (เข้า/ออกอาคาร) ทุกชิ้นกลายเป็นโปร่งแสงพร้อมกัน fps วูบ · กระจกหน้าร้านในปั๊ม · วัสดุคู่ของ Ultra (ผู้ใช้แจ้ง 2569-10-16 fps 120 → 20 ตอนหันกล้อง)
   */
  const singlePass = () => scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (m) for (const x of Array.isArray(m) ? m : [m]) if (x.side === THREE.DoubleSide) x.forceSinglePass = true; });
  const flush = () => { if (!dead && viewEl.clientWidth && !warming) { shadowDirty = true; hoistLights(); ultra?.adopt(scene); singlePass(); if (hideKinds.size) applyHideKinds(); frame(performance.now()); } };
  /**
   * คอมไพล์ shader ของฉากเบื้องหลัง (KHR_parallel_shader_compile ผ่าน compileSafe) ก่อนวาด — ระหว่างนั้นไม่วาด จอค้างภาพเฟรมก่อนแต่หน้าเว็บไม่ค้าง
   * เดิมวาดทันทีหลังสร้างฉากใหม่ เบราว์เซอร์ต้องรอคอมไพล์ shader ทุกตัวในเฟรมนั้น = หน้าค้าง 2.8–4.5 วิ (วัดบน GTX 1650 SUPER ผู้ใช้แจ้ง 2569-10-14)
   */
  /**
   * ไฟจุด (PointLight) ทุกดวงย้ายมาอยู่กลุ่มที่มองเห็นเสมอ ตำแหน่งตามจุดยึดเดิม (userData.hoisted) · จุดยึดถูกซ่อน (ผิวนอกจางหายตอนเข้าอาคาร ตู้ลิฟต์ที่แคมปัส) = หรี่เป็น 0 แทนการซ่อน
   * three นับไฟเฉพาะที่มองเห็น และจำนวนไฟอยู่ในคีย์ของ shader — ไฟหายหรือโผล่กลางการเคลื่อน = ทุกวัสดุคอมไพล์ใหม่ในเฟรมนั้น (กลางคืนกดเข้าอาคารค้าง 1–4 วิ วัด 2569-10-16)
   */
  let lightRig: THREE.Group | null = null, lightAnchors: THREE.Object3D[] = [];
  const hoistLights = () => {
    if (!lightRig || lightRig.parent !== scene) { lightRig = new THREE.Group(); lightRig.name = "light-rig"; scene.add(lightRig); }
    const rig = lightRig, found: THREE.Light[] = [], anchors: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o.userData.hoisted) anchors.push(o);
      else if ((o as THREE.PointLight).isPointLight && o.parent !== rig) found.push(o as THREE.Light);
    });
    for (const l of found) {
      const a = new THREE.Object3D(); a.position.copy(l.position); a.userData.hoisted = l; l.userData.base = l.intensity;
      l.parent!.add(a); anchors.push(a);
    }
    for (const a of anchors) rig.add(a.userData.hoisted as THREE.Light);
    lightAnchors = anchors; placeLights();
  };
  const shownInScene = (o: THREE.Object3D) => { let p: THREE.Object3D | null = o; while (p) { if (!p.visible) return false; if (p === scene) return true; p = p.parent; } return false; };
  const placeLights = () => {
    for (const a of lightAnchors) { const l = a.userData.hoisted as THREE.Light; a.getWorldPosition(l.position); l.intensity = shownInScene(a) ? (l.userData.base as number) : 0; }
  };
  let warming = false, warmGen = 0;
  /** ชนิดปลายทางที่อุ่น shader ของรถคมชัดแล้ว (setUltra) */
  const vehWarmed = new Set<string>();
  /**
   * เปลี่ยนระดับ (แคมปัส ↔ อาคาร ↔ ชั้น): ชั้น ผิวนอก สภาพแวดล้อม จางเป็นโปร่งแสงระหว่างเคลื่อน — shader แบบโปร่งแสง (และด้านหลังของวัสดุสองหน้า) เป็นคนละชุดกับแบบทึบ
   * เดิมคอมไพล์ในเฟรมแรกของการเคลื่อน = หน้าค้าง (กดเข้าอาคารครั้งแรก ~2 วิ · กลับแคมปัสขณะเปิด Ultra ~0.7–1.5 วิ วัดบน GTX 1650 SUPER 2569-10-16)
   * → รอบอุ่นถัดไปตั้งวัสดุที่จะจางเป็นโปร่งแสงชั่วคราว (fadeHeld) คอมไพล์ แล้วคืนค่าและคอมไพล์แบบทึบซ้ำ (ส่วนใหญ่อยู่ในแคช) ก่อนวาด · ครั้งต่อไปทุกชุดอยู่ในแคชแล้ว
   * fadeWanted ค้างไว้จนรอบที่ทำครบจบ — รอบที่ถูกรอบใหม่รับช่วงกลางทาง (warmGen) ไม่คืนค่า รอบใหม่คืนให้ทั้งหมด
   */
  let fadeWanted = false;
  const fadeHeld = new Set<Mat>();
  const warmThenFlush = (after?: () => void) => {
    if (dead) return; warming = true;
    hoistLights();
    // Ultra: สลับวัสดุก่อนคอมไพล์ shader ที่จะใช้จริง
    if (ultra) ultra.adopt(scene);
    singlePass();
    // รอบที่สั่งทีหลังเป็นตัวปลดเท่านั้น · กันค้าง 5 วิ (compileSafe ข้ามวัสดุที่ถูกทิ้งระหว่างรอแล้ว แต่กันไว้อีกชั้น — ฉากที่ค้างคือหยุดวาดถาวร)
    const g = ++warmGen, fade = fadeWanted;
    const compile = () => Promise.race([ultra ? ultra.warm(scene, cam) : compileSafe(renderer, scene, cam), new Promise((r) => setTimeout(r, 5000))]).catch(() => {});
    if (fade) {
      const mats: Mat[] = [...floors.flatMap((fl) => fl.mats), ...envParts.flatMap((p) => p.mats), ...(campusPart?.mats ?? [])];
      for (const m of mats) if (!m.transparent) { fadeHeld.add(m); m.transparent = true; m.needsUpdate = true; }
      ultra?.adopt(scene); // วัสดุคู่ของ Ultra คัดลอกค่าโปร่งแสงจากวัสดุเดิม (sync)
    }
    compile()
      .then(() => {
        if (!fade || g !== warmGen) return;
        for (const m of fadeHeld) if (m.transparent) { m.transparent = false; m.needsUpdate = true; }
        fadeHeld.clear(); fadeWanted = false; ultra?.adopt(scene);
        return compile();
      })
      // เวลาที่รอคอมไพล์ไม่นับเป็นเวลาของแอนิเมชัน — ไม่งั้นเฟรมแรกหลังรอกระโดดไปเกือบถึงปลายทาง (กล้องและการจางของกดเข้าอาคารไม่เห็นการเคลื่อน)
      .finally(() => { if (g === warmGen) { warming = false; lastT = performance.now(); flush(); prewarmSoon(); } after?.(); });
  };
  /**
   * shader ของอีกโหมดกลางวัน/กลางคืน คอมไพล์ล่วงหน้าเบื้องหลังหลังฉากพร้อมทุกครั้ง (precompileVariant ใน compile-safe.ts) — กดสลับแล้ววัสดุใหม่ได้โปรแกรมจากแคช
   * ไฟของโหมดนั้น = ไฟชุดเดียวกับฉากตอนนี้ ± ไฟใต้ชายคา (EAVE_LIGHTS มีเฉพาะกลางคืน) · หมอก (Ultra กลางวันมีหมอก) ตาม applyAtmos
   * ไม่ทำระหว่างเปิดฉากครั้งแรก (ฉากยังจะถูกสร้างใหม่) · ระหว่างอุ่นหรือฉากเปลี่ยน = เลิกกลางทาง รอบหน้าเริ่มใหม่
   */
  let preGen = 0;
  const prewarmSoon = () => {
    const g = ++preGen;
    setTimeout(() => {
      if (dead || g !== preGen || warming || booting) return;
      const other = !dark, live = scene, fake = new THREE.Scene();
      live.traverseVisible((o) => { const l = o as THREE.Light; if (l.isLight && !l.userData.eave) fake.add(l.clone(false)); });
      if (other) for (const code of ["111", "115"] as const) if (buildings.some((b) => b.skin === code)) for (let i = 0; i < EAVE_LIGHTS[code].length; i++) fake.add(new THREE.PointLight());
      const w = atmos.weather;
      if (w === "fog" || w === "rain" || (!!ultra && !other)) fake.fog = new THREE.Fog(0, 1, 2); // ในคีย์ shader มีแค่ว่ามีหมอกแบบเส้นตรงหรือไม่
      fake.environment = live.environment;
      const alive = () => !dead && g === preGen && scene === live && !warming && dark !== other;
      void (ultra ? ultra.variant(live, cam, fake, alive) : precompileVariant(renderer, live, cam, fake, alive)).catch(() => {});
    }, 1500);
  };
  /** เริ่มหลังงานปัจจุบัน (setTimeout 0): ออกจากอาคารขณะเปิด Ultra หน้าเว็บสั่ง setUltra ตามมาทันที — รอบของ Ultra รับช่วงพร้อม fadeWanted ไม่ต้องคอมไพล์ชุดของโหมดปกติทิ้งเปล่า */
  const warmFade = () => {
    if (dead) return; warming = true; fadeWanted = true;
    const g = ++warmGen;
    setTimeout(() => { if (!dead && g === warmGen) warmThenFlush(); }, 0);
  };
  /**
   * ภาพนิ่งของเฟรมปัจจุบันวางทับเวที แล้วคืนฟังก์ชันที่จางภาพนั้นออก 1.2 วิ — เปิด Ultra แล้วภาพค่อย ๆ เปลี่ยน ไม่สลับวูบ และบังช่วงที่จอค้างระหว่างคอมไพล์ shader
   * วางถัดจาก canvas (ใต้ชั้นป้ายลอย) · ผู้ใช้ตั้งลดการเคลื่อนไหว = เอาออกทันทีไม่จาง
   */
  const coverFade = (): (() => void) => {
    const parent = els.canvas.parentElement; if (dead || !parent || !viewEl.clientWidth) return () => {};
    const cv = document.createElement("canvas"); cv.width = els.canvas.width; cv.height = els.canvas.height;
    // วาดเฟรมใหม่แล้วคัดลอกทันทีในงานเดียวกัน (บัฟเฟอร์ของ WebGL ยังไม่ถูกล้างจนกว่าจะส่งขึ้นจอ)
    frame(performance.now()); const g = cv.getContext("2d"); if (!g) return () => {};
    g.drawImage(els.canvas, 0, 0);
    Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", transition: "opacity 1.2s ease" });
    parent.insertBefore(cv, els.canvas.nextSibling);
    return () => {
      if (opts.reduceMotion || dead) { cv.remove(); return; }
      // ภาพปิดทับถูกวางไว้ก่อนคอมไพล์นานแล้ว ตั้งความทึบได้ทันที (ไม่รอ requestAnimationFrame — แท็บเบื้องหลังไม่เรียก ภาพปิดทับจะค้าง)
      cv.style.opacity = "0"; setTimeout(() => cv.remove(), 1300);
    };
  };
  // โมเดลสำเร็จรูปของของวางรอบแคมปัส (รถ ต้นไม้) โหลดตามหลัง — เสร็จแล้วสร้างของวางใหม่หนึ่งรอบ ระหว่างรอใช้รูปทรงที่ปั้นด้วยโค้ด
  // รวมการสร้างใหม่: ไฟล์โมเดลทยอยมาถึงหลายชุด (ของวาง · รถคมชัด · ของตกแต่ง) ห่างกันไม่กี่ร้อยมิลลิวินาที — เดิมสร้างของวางใหม่ทุกชุด (ชุดละ ~0.5–2 วิ บล็อกหน้าเว็บ)
  // และของตกแต่งสร้างซ้ำสองรอบ (build() สร้างของวางให้อยู่แล้ว) = เปิดเมนูแล้วค้างเป็นพัก ๆ (ผู้ใช้แจ้ง 2569-10-16) · ตอนนี้รอเงียบ 0.4 วิแล้วสร้างครั้งเดียว
  let rebuildTimer: ReturnType<typeof setTimeout> | undefined, rebuildAll = false;
  const rebuildSoon = (all: boolean) => { if (booting) return; rebuildAll ||= all; clearTimeout(rebuildTimer); rebuildTimer = setTimeout(() => { if (dead) return; if (rebuildAll) build(); else buildCampus(); rebuildAll = false; warmThenFlush(); }, 400); };
  if (!campusModelsReady()) void loadCampusModels().then((ok) => { if (ok && !dead) rebuildSoon(false); });
  // รถบริษัทแบบคมชัดโหลดตามหลัง — เสร็จแล้ววาดของวางรอบแคมปัสใหม่
  onHQModelsReady(() => { if (!dead && campusModelsReady() && modelDetail()) rebuildSoon(false); });
  // ของตกแต่งคมชัด (รถ supercar แบบบ้าน ของในชั้น) โหลดเมื่อมีชิ้นในผัง — เสร็จแล้ววาดใหม่ทั้งฉาก (build สร้างของวางด้วย) · เลิกฟังตอนปิดฉาก (dispose)
  // ระหว่าง loadDetailModels (สวิตช์ยังปิด) ไฟล์ที่มาถึงไม่ต้องสร้างใหม่ — สร้างครั้งเดียวตอนครบ (applyDetail)
  const offDecor = onDecorReady(() => { if (!dead && modelDetail()) rebuildSoon(true); });
  /**
   * โมเดลละเอียดเปิดเมื่อโหลดครบทุกไฟล์แล้วเท่านั้น แล้วสร้างฉากใหม่ครั้งเดียว (ผู้ใช้สั่ง 2569-10-17: เปิดหน้าเป็น poly ก่อน แล้วค่อยเปลี่ยนเป็นละเอียด)
   * ทยอยสลับทีละไฟล์ไม่ได้: แต่ละรอบสร้างของวางแคมปัสใหม่ ~1 วิ (ไฟล์มาห่างกันหลายวินาที = ค้างเป็นพัก ๆ)
   */
  let wantDetail = opts.detail ?? true, detailGen = 0;
  // สวิตช์อยู่ระดับโมดูล (แคชโมเดลใช้ร่วมทุกฉาก) — ฉากใหม่ที่ขอ poly ต้องปิดก่อนสร้างครั้งแรก · ฉากที่ขอละเอียดและไฟล์อยู่ในแคชแล้ว (กลับมาหน้านี้อีกครั้ง) ใช้ละเอียดได้เลย
  if (!wantDetail) setModelDetail(false);
  // แผนที่สะท้อนเดิมผูกกับ renderer ของฉากก่อน (ปิดไปแล้ว) — ฉากที่เปิดด้วยโมเดลละเอียดทันทีต้องสร้างของตัวเองก่อนสร้างครั้งแรก
  if (modelDetail()) ensureVehicleEnv();
  const applyDetail = () => {
    const g = ++detailGen;
    if (!wantDetail) { if (modelDetail()) { setModelDetail(false); build(); warmThenFlush(); } return; }
    if (modelDetail()) return;
    void loadDetailModels([...campusProps.map((p) => p.type), ...props.map((p) => p.type)]).then(() => {
      if (dead || g !== detailGen || !wantDetail || modelDetail()) return;
      ensureVehicleEnv(); setModelDetail(true); clearTimeout(rebuildTimer); build(); warmThenFlush();
    });
  };

  function aimRay(e: MouseEvent) {
    const r = viewEl.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
  }
  const cast = (e: MouseEvent, objs: THREE.Object3D[]) => { aimRay(e); return ray.intersectObjects(objs, false)[0] ?? null; };
  /** ของวางรอบแคมปัสทุกชิ้นที่แนวเล็งผ่าน เรียงจากใกล้กล้องไปไกล — ตัวเลือกชิ้นอยู่ที่ pickCampusProp */
  const castCampus = (e: MouseEvent) => { aimRay(e); return campusPart ? ray.intersectObjects(campusPart.hits, false).flatMap((h) => { const p = campusProps.find((c) => c.id === h.object.userData.campus); return p ? [{ p, distance: h.distance }] : []; }) : []; };
  let lastPick: { x: number; y: number } | null = null;
  /**
   * ชิ้นที่การกดค้างตรงนี้จะลาก — ชิ้นที่เลือกอยู่ถ้าแนวเล็งผ่านมัน (แม้ถูกบัง) · ไม่งั้นชิ้นบนสุดถ้าเป็นของชิ้นเล็กที่ลากได้เลย (fresh) · null = หมุนกล้อง
   * เลือกพื้นราบอยู่แล้วกดลงบนของที่ตั้งอยู่บนมัน = ไม่ลากพื้น (ผู้ใช้กำลังจะจับของชิ้นนั้น)
   */
  function campusGrab(e: PointerEvent): { p: CampusProp; fresh: boolean } | null {
    const hs = castCampus(e), sel = view.selCampus != null ? campusProps.find((p) => p.id === view.selCampus) : undefined;
    if (sel && hs.some((h) => h.p.id === sel.id) && !(isCampusGround(sel.type) && hs.some((h) => !isCampusGround(h.p.type)))) return { p: sel, fresh: false };
    const top = campusProps.find((p) => p.id === pickCampusProp(hs.map((h) => h.p), null, false));
    return top && campusDragsDirect(top) ? { p: top, fresh: true } : null;
  }
  const frac = (fl: FloorG, world: THREE.Vector3) => { const l = fl.g.worldToLocal(world.clone()); return { x: clamp((l.x + PLATE_W / 2) / PLATE_W, 0, 1), y: clamp((l.z + PLATE_D / 2) / PLATE_D, 0, 1) }; };

  function onDown(e: PointerEvent) {
    const t = e.target as HTMLElement, pinEl = t.closest<HTMLElement>("[data-pid]");
    if (e.pointerType === "touch" && !t.closest("button, input, a, select, [data-ui]")) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) { pinch = { d: touchGap() || 1, zoom }; drag = null; itemDrag = null; campDrag = null; pinDrag = null; return; }
      if (touches.size > 2) return;
    }
    if (pinEl && view.canMove && level() === "floor") { pinDrag = { pid: Number(pinEl.dataset.pid), el: pinEl, sx: e.clientX, sy: e.clientY, moved: false, x: 0, y: 0 }; return; }
    if (t.closest("button, input, a, select, [data-ui]")) return;
    if (view.edit && level() === "floor" && !view.armed && !view.wall && !view.pan && !view.shell && e.button === 0 && !e.shiftKey) {
      const fl = floorOf(view.b!, view.f!), h = fl ? cast(e, [...fl.propHits, ...fl.deskHits]) : null, pid = h?.object.userData.prop as number | undefined, did = h?.object.userData.desk as number | undefined;
      // ผลตรวจ UX 2569-10-14: กดค้างที่ของวางหรือโต๊ะชิ้นไหนก็ได้แล้วลากได้เลย ไม่ต้องกดเลือกก่อน (ชิ้นที่ล็อกไม่อยู่ใน propHits)
      const it = pid !== undefined ? props.find((p) => p.id === pid) : did !== undefined ? desks.find((d) => d.id === did) : undefined, l = fl && it ? floorPoint(fl, e) : null;
      if (fl && it && l) { const [ix0, iz0] = toLocal(it.x, it.y), kind = pid !== undefined ? "prop" : "desk"; itemDrag = { kind, id: it.id, fl, ox: l.x - ix0, oz: l.z - iz0, x: it.x, y: it.y, sx: e.clientX, sy: e.clientY, moved: false, fresh: kind === "prop" ? pid !== selId : did !== view.selDesk }; return; }
    }
    if (view.edit && level() === "campus" && !view.campusGhost && !view.pan && campusPart && e.button === 0 && !e.shiftKey) {
      const it = campusGrab(e);
      if (it && ray.ray.intersectPlane(ground, groundHit)) { hoverCampus(null, "move"); campDrag = { id: it.p.id, ox: groundHit.x - envOrigin.x - it.p.x, oz: groundHit.z - envOrigin.z - it.p.z, x: it.p.x, z: it.p.z, sx: e.clientX, sy: e.clientY, moved: false, fresh: it.fresh }; return; }
    }
    drag = { x: e.clientX, y: e.clientY, yaw: goal.yaw, el: goal.el, moved: false, pan: !!view.pan || e.shiftKey || e.button === 1 || e.button === 2, gx: goal.x, gz: goal.z };
  }
  function onMove(e: PointerEvent) {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) { if (touches.size >= 2) zoom = clamp(pinch.zoom * (touchGap() / pinch.d), 0.5, zoomMax()); return; }
    if (itemDrag) {
      const d = itemDrag; if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 5) d.moved = true;
      if (d.moved && d.fresh) { d.fresh = false; if (d.kind === "prop") events.onProp?.(d.id); else events.onDesk(d.id); }
      const l = d.moved ? floorPoint(d.fl, e) : null;
      if (l) { const lx = snapL(l.x - d.ox), lz = snapL(l.z - d.oz); d.x = clamp((lx + PLATE_W / 2) / PLATE_W, 0, 1); d.y = clamp((lz + PLATE_D / 2) / PLATE_D, 0, 1); if (d.kind === "prop" && selId === d.id && selMesh?.visible) selMesh.position.set(lx, 0.05, lz); }
      return;
    }
    if (campDrag) {
      if (Math.abs(e.clientX - campDrag.sx) + Math.abs(e.clientY - campDrag.sy) > 5) campDrag.moved = true;
      aimRay(e);
      if (campDrag.moved && campDrag.fresh) { campDrag.fresh = false; events.onCampusProp?.(campDrag.id); }
      if (campDrag.moved && ray.ray.intersectPlane(ground, groundHit)) {
        campDrag.x = Math.round((groundHit.x - envOrigin.x - campDrag.ox) / CAMPUS_SNAP) * CAMPUS_SNAP; campDrag.z = Math.round((groundHit.z - envOrigin.z - campDrag.oz) / CAMPUS_SNAP) * CAMPUS_SNAP;
        if (campSel && view.selCampus === campDrag.id) { campSel.position.x = envOrigin.x + campDrag.x; campSel.position.z = envOrigin.z + campDrag.z; }
      }
      return;
    }
    if (pinDrag) {
      if (Math.abs(e.clientX - pinDrag.sx) + Math.abs(e.clientY - pinDrag.sy) > 6) pinDrag.moved = true;
      // ลากบนระนาบที่ความสูงของหัวหมุด (ไม่ใช่พื้นชั้น) — หัวหมุดจึงอยู่ใต้เคอร์เซอร์พอดีทุกมุมกล้อง
      const fl = pinDrag.moved ? floorOf(view.b!, view.f!) : undefined, hitP = new THREE.Vector3();
      if (fl) {
        aimRay(e);
        if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(fl.g.position.y + PIN_H)), hitP)) {
          const p = frac(fl, hitP), [x, z] = toLocal(p.x, p.y);
          pinDrag.x = p.x; pinDrag.y = p.y; pinDrag.el.dataset.at = `${view.b}|${view.f}|${x}|${PIN_H}|${z}`;
        }
      }
      return;
    }
    if (view.wall && wallGhost && !drag?.moved && level() === "floor" && viewEl.contains(e.target as Node)) {
      const fl = floorOf(view.b!, view.f!), hit = fl ? cast(e, [fl.plate]) : null, rooms = buildings[view.b!]?.floors[view.f!] ?? [];
      const l = fl && hit ? fl.g.worldToLocal(hit.point.clone()) : null, near = l ? nearestWallRun(rooms.map((r) => r.runs), l.x + PLATE_W / 2, l.z + PLATE_D / 2, view.wall.width, 3, buildings[view.b!]?.size) : null;
      wallGhost.visible = !!near; wallAim = null;
      if (near) {
        const { run, along } = near, r = rooms[near.room], at = run.at - (run.horiz ? PLATE_D : PLATE_W) / 2, a = along - (run.horiz ? PLATE_W : PLATE_D) / 2;
        wallGhost.position.set(run.horiz ? a : at, (WALL_H + 0.1) / 2, run.horiz ? at : a); wallGhost.rotation.y = run.horiz ? 0 : Math.PI / 2; wallGhost.scale.x = view.wall.width * (run.horiz ? fl!.ix : fl!.iz);
        wallAim = { room: near.room, side: run.side!, pos: run.horiz ? (along - r.x * PLATE_W) / (r.w * PLATE_W) : (along - r.y * PLATE_D) / (r.h * PLATE_D) };
      }
    }
    if (campGhost && view.campusGhost && level() === "campus" && !drag?.moved && viewEl.contains(e.target as Node)) {
      aimRay(e);
      if (ray.ray.intersectPlane(ground, groundHit)) { campGhost.position.set(Math.round((groundHit.x - envOrigin.x) / CAMPUS_SNAP) * CAMPUS_SNAP + envOrigin.x, Math.max(view.campusGhost.h, 1.2) / 2 - 0.25, Math.round((groundHit.z - envOrigin.z) / CAMPUS_SNAP) * CAMPUS_SNAP + envOrigin.z); campGhost.visible = true; }
    }
    if (ghost && !drag?.moved && viewEl.contains(e.target as Node)) {
      const fl = floorOf(view.b!, view.f!), hit = fl ? cast(e, [fl.plate]) : null;
      if (fl && hit) { const l = fl.g.worldToLocal(hit.point.clone()); ghost.position.set(snapL(l.x), 0, snapL(l.z)); ghost.visible = true; }
    }
    if (!drag && view.edit && level() === "campus" && !view.campusGhost && !view.pan && campusPart) {
      if (viewEl.contains(e.target as Node) && !(e.target as HTMLElement).closest("button, input, a, select, [data-ui]")) {
        const grab = campusGrab(e), top = grab?.p ?? campusProps.find((p) => p.id === pickCampusProp(castCampus(e).map((h) => h.p), null, false));
        hoverCampus(top ?? null, grab ? "move" : top ? "pointer" : "");
      } else hoverCampus(null);
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
    if (drag.moved && drag.pan) panTo(drag.gx, drag.gz, dx, dy);
    else if (drag.moved && level() === "campus" && zoom > 4 && showcase === null) {
      // ซูมใกล้ระดับแคมปัส (อยู่ในร้าน): ลากแล้ว "หันมองรอบตัว" กล้องอยู่กับที่ ย้ายจุดที่มองแทน — เดิมหมุนรอบจุดข้างหน้า 1.5 ม. กล้องเหวี่ยงทะลุผนัง (ผู้ใช้แจ้ง 2569-10-15 หมุนยาก)
      // มองเงยได้ (el ติดลบ) ต่างจากมุมมองปกติที่มองลงอย่างเดียว
      const r = goal.r / zoom, liftAt = (el: number, yaw: number) => [Math.cos(el) * Math.sin(yaw) * r, Math.sin(el) * r, Math.cos(el) * Math.cos(yaw) * r];
      if (!lookFrom) { const [ox, oy, oz] = liftAt(drag.el, drag.yaw); lookFrom = { x: drag.gx + ox, y: goal.y + oy, z: drag.gz + oz }; }
      goal.yaw = drag.yaw - dx * 0.005; goal.el = clamp(drag.el + dy * 0.004, -0.9, 1.4);
      const [ox, oy, oz] = liftAt(goal.el, goal.yaw); goal.x = lookFrom.x - ox; goal.y = lookFrom.y - oy; goal.z = lookFrom.z - oz;
    }
    // ระดับแคมปัส: มุมก้มต่ำสุดตามความสูงกล้อง — ลงได้จนกล้องอยู่ราว 1.6 ม. เหนือพื้น (ผู้ใช้แจ้ง 2569-10-15 "มุมสูงต่ำปรับยาก บางทีมองต่ำได้ บางทีไม่ได้":
    // เดิมล็อก 0.12 เรเดียน ส่วนตอนซูมใกล้มาก (มองรอบตัว) ก้มเงยได้เต็ม ผู้ใช้จึงเจอสองพฤติกรรมสลับกันตามระยะซูม) · ระดับอาคาร/ชั้นคงเดิม
    else if (drag.moved) { const rr = Math.max(1, goal.r / zoom), elMin = level() === "campus" ? Math.max(0.02, Math.asin(clamp((1.6 - goal.y) / rr, -1, 1))) : 0.12; goal.yaw = drag.yaw - dx * 0.006; goal.el = clamp(drag.el + dy * 0.005, Math.min(elMin, 0.12), 1.53); }
  }
  function onUp(e: PointerEvent) {
    touches.delete(e.pointerId); lookFrom = null;
    // ยกนิ้วระหว่างบีบซูม: จบการบีบเมื่อเหลือนิ้วน้อยกว่าสอง และไม่นับเป็นการกด
    if (pinch) { if (touches.size < 2) { pinch = null; touches.clear(); } return; }
    if (itemDrag) {
      const d = itemDrag; itemDrag = null;
      if (d.moved) { (d.kind === "prop" ? events.onPropMove : events.onDeskMove)?.(d.id, d.x, d.y); return; }
      // กดแล้วไม่ได้ลาก = กดเลือกตามปกติ (ทางเดียวกับการกดในฉาก)
      drag = { x: e.clientX, y: e.clientY, yaw: goal.yaw, el: goal.el, moved: false, pan: false, gx: goal.x, gz: goal.z };
    }
    if (campDrag) {
      const d = campDrag; campDrag = null; viewEl.style.cursor = "";
      if (d.moved) { events.onCampusMove?.(d.id, d.x, d.z); return; }
      // กดแล้วไม่ได้ลาก = กดเลือกตามปกติ (รวมการกดซ้ำที่จุดเดิมเพื่อเลื่อนไปชิ้นถัดไป)
      drag = { x: e.clientX, y: e.clientY, yaw: goal.yaw, el: goal.el, moved: false, pan: false, gx: goal.x, gz: goal.z };
    }
    if (pinDrag) { const d = pinDrag; pinDrag = null; if (d.moved) { swallowClick = true; if (d.x || d.y) events.onMove(d.pid, d.x, d.y); } return; }
    if (!drag) return;
    const d = drag; drag = null;
    if (d.moved) return;
    const lv = level(), edit = !!view.edit, here = lv === "floor" ? floorOf(view.b!, view.f!) : undefined;
    if (lv !== "campus" && view.shell) return;
    if (here && view.wall) { if (wallAim) events.onOpening?.(wallAim.room, wallAim.side, wallAim.pos); return; }
    if (here && !view.armed) {
      const dh = cast(e, [...here.propHits, ...here.deskHits, ...(events.onOpeningPick && edit ? here.openHits : [])]);
      if (dh?.object.userData.open) { const o = dh.object.userData.open as { room: number; i: number }; events.onOpeningPick!(o.room, o.i); return; }
      if (dh) { if (dh.object.userData.prop !== undefined) events.onProp?.(dh.object.userData.prop as number); else events.onDesk(dh.object.userData.desk as number); return; }
      events.onProp?.(null);
    }
    if (lv === "campus" && view.campusGhost) {
      aimRay(e);
      if (ray.ray.intersectPlane(ground, groundHit)) events.onCampusPlace?.(Math.round((groundHit.x - envOrigin.x) / CAMPUS_SNAP) * CAMPUS_SNAP, Math.round((groundHit.z - envOrigin.z) / CAMPUS_SNAP) * CAMPUS_SNAP);
      return;
    }
    const hit = cast(e, floors.filter((x) => x.a > 0.5).map((x) => x.plate));
    if (lv === "campus") {
      // อาคารใต้เคอร์เซอร์: แผ่นชั้นหรือผิวนอก ชิ้นที่ใกล้กล้องที่สุดชนะ
      let best: { b: number; d: number; part?: string } | null = hit ? { b: (hit.object.userData.fl as FloorG).b, d: hit.distance } : null;
      for (const s of skinPick) { const h = cast(e, s.objs.filter((o) => o.visible)); if (h && (!best || h.distance < best.d)) best = { b: s.b, d: h.distance, part: h.object.userData.part as string | undefined }; }
      // นอกโหมดแก้ไข: กดอาคาร = เข้าอาคาร ของวางรอบแคมปัสกดไม่ติด · โหมดแก้ไข: กดของวางหรืออาคารเพื่อเลือก ไม่เปลี่ยนระดับ
      // ของวางที่บังอยู่หน้าอาคาร (ร้านกาแฟ) ไม่ให้กดทะลุไปเข้าอาคารข้างหลัง · ซูมใกล้เกินเพดานเดิม (ดูของ/เดินในร้าน) กดไม่เข้าอาคาร
      // — ผู้ใช้แจ้ง 2569-10-15: อยู่ในร้านแล้วกดหมุนกล้อง เด้งเข้าผังอาคาร 123 ที่อยู่ด้านหลัง
      if (!edit) { const front = castCampus(e).reduce((m, h) => Math.min(m, h.distance), Infinity); if (best && zoom <= 4 && front > best.d) events.onBuilding(best.b); return; }
      // ของที่ซ้อนกัน: ของที่ตั้งบนพื้นชนะพื้นราบ · กดซ้ำที่จุดเดิม = เลื่อนไปชิ้นถัดไปที่อยู่ใต้เคอร์เซอร์
      const hs = castCampus(e), again = !!lastPick && Math.abs(e.clientX - lastPick.x) + Math.abs(e.clientY - lastPick.y) <= 6;
      const id = pickCampusProp(hs.map((h) => h.p), view.selCampus ?? null, again), ch = hs.find((h) => h.p.id === id);
      lastPick = { x: e.clientX, y: e.clientY };
      if (ch && (again || !best || ch.distance < best.d)) { events.onCampusProp?.(ch.p.id); return; }
      events.onCampusProp?.(null);
      if (best?.part) events.onPartPick?.(best.part); else if (best) events.onBuildingPick?.(best.b);
      return;
    }
    if (!hit) return;
    const fl = hit.object.userData.fl as FloorG;
    if (lv === "building") { if (edit) return; if (fl.b === view.b) events.onFloor(fl.b, fl.f); else events.onBuilding(fl.b); }
    else if (view.armed && fl === here) {
      const l = fl.g.worldToLocal(hit.point.clone());
      if (view.ghost) { l.x = snapL(l.x); l.z = snapL(l.z); }
      const p = frac(fl, fl.g.localToWorld(l)); events.onPlace(p.x, p.y);
    }
  }
  // ระดับแคมปัส: ซูมเข้าหาจุดที่เมาส์ชี้บนพื้น (ชี้ร้านแล้วหมุนล้อเข้าไปได้เลย) และก้าวละมากขึ้น เพราะช่วงซูมยาวถึงระยะ 1.5 ม.
  // โหมดนำเสนอคงซูมเข้ากลางจอ (aim() ตั้งจุดหมุนรอบอาคารเอง)
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const z0 = zoom, camp = level() === "campus", max = zoomMax();
    zoom = clamp(zoom * (camp ? Math.exp(-e.deltaY * 0.002) : 1 - e.deltaY * 0.001), 0.5, max);
    if (!camp || showcase !== null) return;
    // ซูมออกพ้นระยะใกล้: คืนระดับความสูงของจุดที่มอง (ตอนหันมองรอบตัวในร้านเลื่อนขึ้นลงได้)
    if (zoom <= 4 && z0 > 4) goal.y = home.y;
    const to =(x: number, z: number) => { goal.x = clamp(x, home.x - PAN_MAX, home.x + PAN_MAX); goal.z = clamp(z, home.z - PAN_MAX, home.z + PAN_MAX); };
    if (zoom !== z0) {
      // จุดที่เมาส์ชี้: ตัวของวางก่อน (ชี้หลังคาร้านแล้วไม่ไปจบที่พื้นหลังร้าน) ไม่โดนอะไร = พื้น
      const hit = campusPart ? cast(e, campusPart.hits) : null;
      if (hit) groundHit.copy(hit.point); else if (!ray.ray.intersectPlane(ground, groundHit)) return;
      const f = 1 - z0 / zoom; to(goal.x + (groundHit.x - goal.x) * f, goal.z + (groundHit.z - goal.z) * f);
    } else if (zoom >= max && e.deltaY < 0) {
      // ซูมสุดแล้วยังหมุนเข้า = เดินหน้าไปตามทิศที่กล้องมอง (ผ่านประตู/ผนังเข้าไปในร้านได้)
      const dx = cur.x - cam.position.x, dz = cur.z - cam.position.z, l = Math.hypot(dx, dz) || 1, step = Math.min(1.2, -e.deltaY * 0.005);
      to(goal.x + (dx / l) * step, goal.z + (dz / l) * step);
    }
  };
  // ปุ่ม W A S D (+ Shift) — ไม่ทำงานตอนพิมพ์ในช่องกรอกหรือมีหน้าต่างเปิด และตอนกดคู่ Ctrl/Alt/Meta · ปล่อยหมดเมื่อหน้าต่างเสียโฟกัส
  const WALK = new Set(["w", "a", "s", "d"]);
  // โหมดเต็มจอ (ผู้ใช้ขอ 2569-10-16 "เหมือนในเกม"): Space บินขึ้นแนวดิ่ง · Ctrl ดิ่งลง · Shift เร็วขึ้น (กดก่อนหรือหลังก็ได้) · Ctrl+W/A/S/D ใช้เดินพร้อมดิ่งได้
  // (Ctrl+W ปิดแท็บของเบราว์เซอร์ — nx-floorplan ขอ Keyboard Lock ตอนเข้าเต็มจอเพื่อรับคีย์นี้แทน) · นอกเต็มจอ Space/Ctrl ทำงานแบบเดิมของหน้า
  const flying = () => !!document.fullscreenElement && level() === "campus";
  const onKey = (e: KeyboardEvent) => {
    const k = e.key === " " ? "space" : e.key.toLowerCase();
    if (e.type === "keyup") { walkKeys.delete(k); if (k === "space" && flying()) e.preventDefault(); return; }
    if (e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable], [role='dialog']")) return;
    const fly = flying();
    if (fly && (k === "space" || k === "control")) { walkKeys.add(k); e.preventDefault(); return; }
    if (e.ctrlKey && !fly) return;
    if (WALK.has(k) || (k === "shift" && (walkKeys.size || fly))) { walkKeys.add(k); if (WALK.has(k)) e.preventDefault(); }
  };
  const onBlurKeys = () => walkKeys.clear();
  const onContext = (e: MouseEvent) => e.preventDefault();
  const onClickCapture = (e: MouseEvent) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } };

  viewEl.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  viewEl.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("blur", onBlurKeys);
  const onCancel = (e: PointerEvent) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; };
  window.addEventListener("pointercancel", onCancel);
  viewEl.addEventListener("click", onClickCapture, true);
  viewEl.addEventListener("contextmenu", onContext);
  const ro = new ResizeObserver(() => { size(); flush(); });
  ro.observe(viewEl);
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
  io.observe(viewEl);

  build(); aim(); Object.assign(cur, goal, { r: goal.r });
  raf = requestAnimationFrame(loop);
  // ── เปิดฉากครั้งแรก: อาคาร → รอไฟล์โมเดล (เพดาน 8 วิ — ช้ากว่านั้นใช้รูปทรงสำรองไปก่อน ไฟล์มาถึงทีหลังสร้างใหม่ตามปกติ) → สร้างของวางครั้งเดียว → คอมไพล์ shader + เฟรมแรก ──
  // ระหว่างขั้นคืนงานให้เบราว์เซอร์ (ป้ายความคืบหน้าวาดขั้นใหม่ได้) · หน้าเว็บแสดงแถบบาง + ป้ายมุมล่างจน done (ไม่บังการกด)
  {
    const report = (pct: number, step: string, done = false) => { if (!dead) opts.onLoad?.({ pct, step, done }); };
    const breathe = () => new Promise<void>((r) => setTimeout(r, 40));
    const warmed = () => new Promise<void>((r) => warmThenFlush(r));
    void (async () => {
      report(12, "วาดอาคาร"); await warmed(); if (dead) return;
      // เปิดฉากด้วยรถแบบรวมสี (~3 MB) และรูปทรงสำรอง (poly) — โมเดลละเอียดโหลดเบื้องหลังหลังพร้อมใช้งาน (applyDetail)
      report(30, "โหลดรถ");
      await Promise.race([loadCampusModels(), new Promise((r) => setTimeout(r, 8000))]); if (dead) return;
      report(62, "วางของรอบแคมปัส"); await breathe(); if (dead) return;
      // หยุดวาดตั้งแต่สร้างจนอุ่น shader เสร็จ: ช่วงพักให้การ์ดวาดขั้นใหม่ (breathe) วงวาดจะวาดฉากใหม่ที่ยังไม่คอมไพล์ = คอมไพล์ในเฟรมนั้นทั้งหมด หน้าค้าง ~4 วิ (วัดในชุดวัดหน้า React 2569-10-16)
      booting = false; clearTimeout(rebuildTimer); warming = true; build();
      report(84, "เตรียมภาพ"); await breathe(); await warmed();
      report(100, "พร้อมใช้งาน", true);
      if (!dead) applyDetail();
    })();
  }

  return {
    setView(v) {
      const key = [v.b, v.f, v.stacked, v.top, v.focus?.x, v.focus?.y, !!v.flat, !!v.shell].join(), lv0 = level();
      view = v;
      // ออกจากระดับแคมปัสขณะเปิด Ultra: ปิด Ultra ก่อนวาดเฟรมแรกของมุมใหม่ (หน้าเว็บสั่ง setUltra(0) ตามมาทีหลังในเฟรมเดียวกัน)
      // ผู้ใช้แจ้ง 2569-10-15 กดเข้าอาคารแล้ว Chrome ค้าง — เดิมเฟรมแรกในอาคารวาดเป็น Ultra = คอมไพล์ shader Ultra ของห้องทุกชั้นทั้งหมดในเฟรมเดียว (วัดได้ 2–3 วิ)
      if (ultra && v.b !== null) { ultra.release(scene); ultra = null; renderer.toneMapping = THREE.NoToneMapping; applyAtmos(false); }
      if (key !== aimKey) { aimKey = key; aim(); }
      syncGhost(); syncOpening(); syncCampus();
      if (level() !== lv0) warmFade(); else flush();
    },
    setBuildings(next) { buildings = next; build(); flush(); },
    setCampusProps(list) { campusProps = list; buildCampus(); flush(); },
    setContent(nextPins, nextDesks, nextProps, nextTours) { pins = nextPins; desks = nextDesks; if (nextProps) props = nextProps; if (nextTours) tours = nextTours; build(); flush(); },
    setSelected(id) { selId = id; syncSel(); flush(); },
    // สร้างใหม่แล้วคอมไพล์ shader เบื้องหลังก่อนวาด (warmThenFlush) — เดิม flush() วาดทันที หน้าค้างรอคอมไพล์ทั้งฉาก (สลับเป็นกลางวันครั้งแรกค้าง 10 วิบน production 2569-10-17)
    setDark(d) { if (d === dark) return; dark = d; build(); warmThenFlush(); },
    setAtmos(a) { atmos = a; applyAtmos(true); flush(); },
    setHiddenParts(list) { hiddenParts = new Set(list); applyHidden(); flush(); },
    setLights(on) { if (on === lightsOn) return; lightsOn = on; build(); warmThenFlush(); },
    setDetail(on) { if (on === wantDetail) return; wantDetail = on; if (!booting) applyDetail(); },
    zoomBy(factor) { zoom = clamp(zoom * factor, 0.5, zoomMax()); },
    panBy(dx, dy) { panTo(goal.x, goal.z, dx, dy); },
    resetView() { aim(); },
    yaw() { return cur.yaw; },
    setShowcase(i) { if (i === showcase) return; showcase = i; aim(); },
    snapshot() { if (dead) return Promise.resolve(null); shadowDirty = true; frame(performance.now()); return new Promise((res) => els.canvas.toBlob(res, "image/png")); },
    setQuality(q) { quality = q; size(); flush(); },
    setHideKinds(kinds) { hideKinds = new Set(kinds); applyHideKinds(); flush(); },
    fps() { return onScreen ? fpsVal : 0; },
    async photo(kind) {
      if (dead) return null;
      ultraKit ??= import("./ultra").then((m) => m.loadUltra(renderer)).catch(() => null);
      const kit = await ultraKit; if (!kit || dead) return null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2), vw = viewEl.clientWidth, vh = viewEl.clientHeight;
      const W = kind === "4k" ? 3840 : Math.round(vw * dpr), H = kind === "4k" ? 2160 : Math.round(vh * dpr), ss = kind === "4k" ? 1 : 2;
      const maxTex = renderer.capabilities.maxTextureSize, k = Math.min(1, maxTex / Math.max(W * ss, H * ss));
      const RW = Math.floor(W * ss * k), RH = Math.floor(H * ss * k);
      const wasOn = ultra === kit, prevTier = kit.tier(), prevPR = renderer.getPixelRatio(), aspect = cam.aspect;
      warming = true;
      try {
        if (!wasOn) { ultra = kit; applyAtmos(false); kit.adopt(scene); }
        kit.setTier(3); kit.setHQ(true, scene);
        renderer.setPixelRatio(1); renderer.setSize(RW, RH, false); cam.aspect = W / H; cam.updateProjectionMatrix();
        await kit.warm(scene, cam);
        // วาดสามรอบ: รอบแรกสร้างแผนที่เงา 8K รอบสองวาดภาพสะท้อน รอบสามคือภาพจริง — อ่านภาพทันทีหลังวาด (บริบทไม่ได้เก็บภาพไว้หลังส่งขึ้นจอ)
        let out: HTMLCanvasElement | null = null;
        for (let i = 0; i < 3; i++) { renderer.shadowMap.needsUpdate = true; kit.render(scene, cam); }
        out = document.createElement("canvas"); out.width = W; out.height = H;
        const g = out.getContext("2d"); if (!g) return null;
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(els.canvas, 0, 0, W, H);
        return await new Promise<Blob | null>((res) => out!.toBlob(res, "image/png"));
      } catch { return null; }
      finally {
        kit.setHQ(false, scene); kit.setTier(prevTier);
        if (!wasOn) { kit.release(scene); ultra = null; renderer.toneMapping = THREE.NoToneMapping; applyAtmos(false); }
        renderer.setPixelRatio(prevPR); cam.aspect = aspect; size(); warming = false; flush();
      }
    },
    async setUltra(tier) {
      const my = ++ultraGen;
      if (!tier) {
        if (ultra) { ultra.release(scene); ultra = null; renderer.toneMapping = THREE.NoToneMapping; applyAtmos(false); flush(); }
        return true;
      }
      // ครั้งแรกที่เปิด Ultra (หรือระดับปลายทางใหม่): การ์ดโหลดแบบเดียวกับตอนเปิดหน้า (ผู้ใช้ขอ 2569-10-16 — GTX 1060 Ultra C บางมุม fps หลักเดียว ตอนรถคมชัด/shader โหลดกลางทาง)
      // บังการกดจนโหลดไฟล์ Ultra + รถคมชัด และอุ่น shader ครบ · ครั้งต่อไป (กลับจากอาคาร ลดระดับเอง) ไม่มีงานหนัก ไม่ขึ้นการ์ด
      const vk = tier >= 2 ? "hdr" : "ldr", heavy = !ultraKit || !vehWarmed.has(vk);
      const report = (pct: number, step: string, done = false) => { if (heavy && !dead && my === ultraGen) opts.onLoad?.({ pct, step, done }); };
      report(8, "โหลดไฟล์โหมด Ultra");
      ultraKit ??= import("./ultra").then((m) => m.loadUltra(renderer)).catch(() => null);
      const kit = await ultraKit;
      if (!kit) report(100, "เปิด Ultra ไม่ได้", true);
      if (!kit) { ultraKit = null; return false; }
      // ระหว่างโหลดผู้ใช้เปลี่ยนใจ (กดระดับอื่นหรือปิด) หรือปิดหน้าไปแล้ว — ทำตามคำสั่งล่าสุด
      if (dead || my !== ultraGen) return true;
      kit.setTier(tier);
      // รถคมชัดโหลดเสร็จ: อุ่น shader + ส่งลายผิวขึ้นการ์ดจอไว้ก่อน (ใต้พื้นลึก มองไม่เห็น) แล้วเอาออก — รถคันแรกที่เข้าใกล้กล้องไม่กระตุก
      // ครั้งเดียวต่อชนิดปลายทาง (A วาดลงจอ · B ขึ้นไปลงบัฟเฟอร์ HalfFloat) — วัสดุของรถคมชัดแคชไว้ตลอด shader ที่อุ่นแล้วไม่หาย
      // เดิมอุ่นทุกครั้งที่เปิด Ultra (กลับจากอาคารทุกครั้ง) = คัดลอกรถ 6 แบบ + คอมไพล์ทั้งฉากซ้ำ หน้าค้างช่วงสั้น ๆ ทุกครั้ง
      report(30, "โหลดรถคมชัด");
      const cars = vehWarmed.has(vk) ? Promise.resolve() : loadVehicleHQ().then(async () => {
        if (dead || !ultra || vehWarmed.has(vk)) return;
        vehWarmed.add(vk); report(55, "เตรียมรถคมชัด");
        const g = new THREE.Group(); g.position.set(home.x, -500, home.z); for (const o of vehicleHQWarmSet()) g.add(o); scene.add(g); g.updateMatrixWorld(true);
        g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; for (const mt of ([] as THREE.Material[]).concat(m.material)) for (const v of Object.values(mt)) if ((v as THREE.Texture)?.isTexture) renderer.initTexture(v as THREE.Texture); });
        // วัสดุคู่ของ Ultra ให้ชุดอุ่นด้วย (ชุดเพิ่งเข้าฉาก — adopt รอบก่อนไม่เห็น) แล้วคอมไพล์ + วาดทดลองหนึ่งครั้ง
        try { ultra.adopt(scene); await ultra.prewarm(scene, cam); if (ultra && !dead) ultra.touch(scene, g); } finally { scene.remove(g); }
      }).catch(() => {});
      // ระหว่างรอคอมไพล์อยู่แล้ว (ออกจากอาคาร — warmFade) จอค้างภาพเฟรมก่อนอยู่ ไม่ต้องวาดภาพปิดทับ: coverFade วาดเฟรมปกติของมุมใหม่ทันที = คอมไพล์ shader ของโหมดปกติแบบหน้าค้าง (~0.5 วิ)
      if (!ultra) { const fade = warming ? () => {} : coverFade(); ultra = kit; applyAtmos(false); report(42, "เตรียมภาพโหมด Ultra"); await new Promise<void>((r) => warmThenFlush(() => { fade(); r(); })); } else flush();
      if (heavy) {
        await Promise.race([cars, new Promise((r) => setTimeout(r, 25000))]);
        // วาดทดลองทั้งฉากหนึ่งครั้งด้วยกล้องที่เห็นทั้งแคมปัส: ของที่ยังไม่เคยเข้าจอ (สุนัข ป่า ร้านไกล ๆ) จ่ายค่าเริ่มใช้ shader ตอนนี้ใต้การ์ด — เดิม fps วูบ 120 → 20 ตอนหันกล้องไปทางใหม่ (ผู้ใช้แจ้ง 2569-10-16)
        report(90, "เตรียมภาพทั้งแคมปัส"); await new Promise((r) => setTimeout(r, 30));
        if (ultra && !dead && my === ultraGen) { ultra.adopt(scene); ultra.touch(scene, campusPart?.group ?? scene); }
        report(100, "พร้อมใช้งาน", true);
      }
      return true;
    },
    dispose() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); offDecor();
      viewEl.removeEventListener("pointerdown", onDown); window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp);
      viewEl.removeEventListener("wheel", onWheel); window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", onBlurKeys); viewEl.removeEventListener("click", onClickCapture, true); viewEl.removeEventListener("contextmenu", onContext); window.removeEventListener("pointercancel", onCancel);
      for (const old of stale) disposeTree(old); stale = []; disposeTree(scene); void ultraKit?.then((k) => k?.dispose()); renderer.dispose();
    },
  };
}
