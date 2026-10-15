/**
 * คลังของวางบนผังอาคาร (แบบ C) — เฟอร์นิเจอร์และอุปกรณ์ที่ผู้ใช้เลือกมาวาง ย้าย หมุน ย่อ/ขยายเองได้ · ตรรกะล้วน ไม่แตะ three.js
 * ของทุกชิ้นปั้นจากกล่องและทรงกระบอก (ไม่มีไฟล์โมเดล): PROP_BUILDERS[type] เรียก kit.box / kit.cyl — scene/prop-mesh.ts แปลงเป็น geometry
 * หน่วยเดียวกับแผ่นชั้น (คนสูง ~1.4 ผนังสูง 1.5 ผิวโต๊ะ 0.66) · ด้านหน้าของของหันไปทาง +z (หมุน 0 = หน้าหันลงล่างของผัง เหมือนเก้าอี้ของโต๊ะ)
 * w, d, h ใน PROP_CATALOG = กรอบของชิ้นงาน ใช้เป็นกล่องรับการกด พื้นที่ที่คนต้องเดินอ้อม (propFootprint) และกรอบตอนเลือก
 * asset = รหัสหมวดทรัพย์สินที่ผูกทะเบียนกับของชิ้นนี้ได้ (ไม่มี = ของตกแต่งล้วน)
 * เพิ่มของ 1 ชนิด = เพิ่มทั้งใน PROP_CATALOG และ PROP_BUILDERS (เทสต์บังคับว่าครบและไม่ล้นกรอบ)
 */
import { PLATE_D, PLATE_W, type PlateSize } from "./floor-walk.pure";

export type PropMat = "white" | "steel" | "dark" | "wood" | "blue" | "green" | "glass" | "red" | "screen" | "fabric" | "yellow" | "carton" | "teal" | "skin";
export const PROP_COLORS: Record<PropMat, number> = {
  white: 0xf1f3f5, steel: 0xaab3bd, dark: 0x2a2f37, wood: 0xcfb58a, blue: 0x2f7fd6, green: 0x35a87c, glass: 0xa9d6ec,
  red: 0xd9534f, screen: 0x3aa0e8, fabric: 0x6f7f95, yellow: 0xe8a530, carton: 0xc79a62, teal: 0x4fb7b0, skin: 0xe3b98f,
};
export interface PropKit {
  /** กล่อง: ขนาด w × h × d วางให้ก้นอยู่ที่ความสูง y0 กึ่งกลางที่ (x, z) */
  box(w: number, h: number, d: number, x: number, y0: number, z: number, m: PropMat): void;
  /** ทรงกระบอก: แกนตั้ง = ก้นอยู่ที่ y0 · แกน x หรือ z (ล้อ ท่อ) = (x, y0, z) เป็นจุดกึ่งกลาง · rTop = รัศมีด้านบน (ทรงสอบ) */
  cyl(r: number, h: number, x: number, y0: number, z: number, m: PropMat, rTop?: number, axis?: "x" | "y" | "z"): void;
  /**
   * เจ้าหน้าที่ประจำจุดนั่งที่ (x, z) หันหน้าไปทาง dir (1 = +z · -1 = -z) — ถ้า kit มีฟังก์ชันนี้ ตัวปั้นจะไม่ปั้นตัวคนติดกับของ (เหลือแต่เก้าอี้)
   * ฉากใช้ทางนี้: เจ้าหน้าที่เป็นคนในฉากที่ลุกเดินได้ (propStaffSeats) · ภาพย่อในคลังและเงาตัวอย่างไม่ส่ง จึงยังเห็นคนนั่งอยู่
   */
  person?(x: number, z: number, dir: 1 | -1, shirt: PropMat): void;
}
export type PropGroup = "device" | "office" | "it" | "lounge" | "ward" | "check" | "lab" | "cold" | "misc";
export const PROP_GROUPS: { key: PropGroup; label: string }[] = [
  { key: "device", label: "อุปกรณ์ติดตั้ง" },
  { key: "office", label: "สำนักงาน" }, { key: "it", label: "ไอที" }, { key: "lounge", label: "พักผ่อน" }, { key: "ward", label: "โรงพยาบาล" }, { key: "check", label: "จุดตรวจสุขภาพ" },
  { key: "lab", label: "ห้องแลป" }, { key: "cold", label: "ห้องเย็นและคลัง" }, { key: "misc", label: "ทั่วไป" },
];
/**
 * air = ของที่ติดเพดาน ติดผนัง หรือวางบนโต๊ะ — ไม่กันทางเดินของคน (propFootprint คืน null)
 * fov = กล้อง: กรวยมุมมองโดยประมาณบนพื้น (r = ระยะ หน่วยของแผ่นชั้น · deg = มุมกว้าง) ฉากวาดให้ตามทิศที่ของหัน (+z)
 */
export interface PropDef { type: string; label: string; group: PropGroup; w: number; d: number; h: number; asset?: string[]; air?: boolean; fov?: { r: number; deg: number } }
/** ชนิดของวางที่ใช้แทนหมุดของอุปกรณ์แต่ละหมวดทรัพย์สิน (ผู้ใช้สั่ง 2569-10-13: อุปกรณ์บนผังเป็นโมเดลติดตั้งจริง ไม่ใช่หมุด) */
export const DEVICE_PROP_BY_CATEGORY: Record<string, string> = { "11": "ap_ceiling", "12": "cam_dome", "06": "deskphone", "13": "switch_wall", "10": "doorctl" };
export const PROP_SCALE_MIN = 0.5, PROP_SCALE_MAX = 2, PROP_SNAP = 0.25;

export const PROP_CATALOG: PropDef[] = [
  { type: "copier", label: "เครื่องถ่ายเอกสารตั้งพื้น", group: "it", w: 1.1, d: 0.8, h: 1.0, asset: ["14"] },
  { type: "printer", label: "เครื่องพิมพ์บนตู้", group: "it", w: 0.6, d: 0.55, h: 0.8, asset: ["14"] },
  { type: "filing", label: "ตู้เอกสาร 4 ลิ้นชัก", group: "office", w: 0.5, d: 0.6, h: 1.1 },
  { type: "bookshelf", label: "ชั้นหนังสือ", group: "office", w: 1.0, d: 0.36, h: 1.4 },
  { type: "locker", label: "ตู้ล็อกเกอร์", group: "office", w: 0.9, d: 0.45, h: 1.4 },
  { type: "whiteboard", label: "ไวท์บอร์ดขาตั้ง", group: "office", w: 1.4, d: 0.45, h: 1.4 },
  { type: "meeting", label: "โต๊ะประชุม", group: "office", w: 2.4, d: 1.1, h: 0.66 },
  { type: "chair", label: "เก้าอี้สำนักงาน", group: "office", w: 0.5, d: 0.5, h: 0.9 },
  { type: "partition", label: "ฉากกั้น", group: "office", w: 1.4, d: 0.3, h: 1.2 },
  { type: "rack", label: "ตู้เซิร์ฟเวอร์ (Rack)", group: "it", w: 0.6, d: 0.9, h: 1.55, asset: ["13", "01"] },
  // โมเดลจริงที่ผู้ใช้ส่งไฟล์ 2569-10-15 (public/models/floorplan/decor · โหลดเมื่อมีชิ้นในผังเท่านั้น)
  { type: "rack3d", label: "ตู้ Rack 42U (โมเดลจริง)", group: "it", w: 0.8, d: 1.14, h: 2.07, asset: ["13", "01"] },
  { type: "wallcab", label: "ตู้ Network ติดผนัง", group: "it", w: 0.6, d: 0.4, h: 1.45, asset: ["13"] },
  { type: "tv", label: "ทีวี / จอประชุม", group: "it", w: 1.3, d: 0.4, h: 1.25, asset: ["08"] },
  { type: "ups", label: "เครื่องสำรองไฟตั้งพื้น", group: "it", w: 0.3, d: 0.5, h: 0.55, asset: ["05"] },
  { type: "cafe", label: "โต๊ะกาแฟทรงกลม", group: "lounge", w: 0.8, d: 0.8, h: 0.64 },
  { type: "stool", label: "เก้าอี้นั่งกินกาแฟ", group: "lounge", w: 0.42, d: 0.42, h: 0.75 },
  { type: "sofa", label: "โซฟา", group: "lounge", w: 1.6, d: 0.75, h: 0.65 },
  { type: "armchair", label: "เก้าอี้นั่งเล่น", group: "lounge", w: 0.8, d: 0.75, h: 0.65 },
  { type: "fridge", label: "ตู้เย็น", group: "lounge", w: 0.6, d: 0.6, h: 1.45 },
  { type: "water", label: "ตู้กดน้ำ", group: "lounge", w: 0.35, d: 0.35, h: 1.2 },
  { type: "vending", label: "ตู้ขายของอัตโนมัติ", group: "lounge", w: 0.9, d: 0.7, h: 1.5 },
  { type: "pantry", label: "เคาน์เตอร์ชงกาแฟ", group: "lounge", w: 1.6, d: 0.55, h: 1.1 },
  { type: "bed", label: "เตียงผู้ป่วย", group: "ward", w: 0.9, d: 1.9, h: 0.85 },
  { type: "waiting", label: "เก้าอี้พักคอย 3 ที่นั่ง", group: "ward", w: 1.6, d: 0.5, h: 0.8 },
  { type: "counter", label: "เคาน์เตอร์พยาบาล / ต้อนรับ", group: "ward", w: 2.2, d: 0.7, h: 1.08 },
  { type: "wheelchair", label: "รถเข็นผู้ป่วย", group: "ward", w: 0.6, d: 0.8, h: 0.85 },
  { type: "ivpole", label: "เสาน้ำเกลือ", group: "ward", w: 0.4, d: 0.4, h: 1.5 },
  { type: "medcab", label: "ตู้ยา", group: "ward", w: 0.9, d: 0.4, h: 1.45 },
  { type: "trolley", label: "รถเข็นเครื่องมือ", group: "ward", w: 0.6, d: 0.45, h: 0.85 },
  { type: "labbench", label: "โต๊ะแลปพร้อมอ่างล้าง", group: "lab", w: 1.84, d: 0.7, h: 1.35 },
  { type: "scope", label: "โต๊ะกล้องจุลทรรศน์", group: "lab", w: 1.2, d: 0.65, h: 1.05 },
  { type: "analyzer", label: "เครื่องตรวจวิเคราะห์", group: "lab", w: 1.0, d: 0.7, h: 1.1 },
  { type: "hood", label: "ตู้ปลอดเชื้อ", group: "lab", w: 1.3, d: 0.75, h: 1.55 },
  { type: "labfridge", label: "ตู้เย็นเก็บตัวอย่าง", group: "lab", w: 0.7, d: 0.65, h: 1.5 },
  { type: "labstool", label: "เก้าอี้แลป", group: "lab", w: 0.4, d: 0.4, h: 0.55 },
  { type: "shelf", label: "ชั้นวางของเหล็ก 4 ชั้น", group: "cold", w: 1.5, d: 0.5, h: 1.62 },
  { type: "palletrack", label: "ชั้นวางพาเลต", group: "cold", w: 2.2, d: 0.8, h: 1.55 },
  { type: "pallet", label: "พาเลตพร้อมกล่อง", group: "cold", w: 1.0, d: 1.0, h: 0.9 },
  { type: "freezer", label: "ตู้แช่แข็งฝาบน", group: "cold", w: 1.3, d: 0.6, h: 0.75 },
  { type: "crates", label: "ลังพลาสติกซ้อน", group: "cold", w: 0.5, d: 0.4, h: 0.9 },
  { type: "coldunit", label: "คอยล์เย็นห้องเย็น", group: "cold", w: 1.2, d: 0.45, h: 1.45 },
  { type: "plant", label: "ต้นไม้กระถาง", group: "misc", w: 0.6, d: 0.6, h: 1.2 },
  { type: "bin", label: "ถังขยะ", group: "misc", w: 0.4, d: 0.4, h: 0.48 },
  { type: "extinguisher", label: "ถังดับเพลิง", group: "misc", w: 0.25, d: 0.25, h: 0.6 },
  { type: "deskpc", label: "โต๊ะทำงานพร้อม PC", group: "office", w: 1.5, d: 1.3, h: 1.2, asset: ["01"] },
  { type: "desk3d-office", label: "โต๊ะทำงานมีฉากกั้น + PC (โมเดลจริง)", group: "office", w: 1.5, d: 1.89, h: 1.47, asset: ["01"] },
  { type: "desk3d-pc", label: "โต๊ะไม้ + PC (โมเดลจริง)", group: "office", w: 1.2, d: 0.54, h: 0.89, asset: ["01"] },
  { type: "desk3d-gaming", label: "โต๊ะคอมเกมมิ่ง + เก้าอี้ (โมเดลจริง)", group: "office", w: 1.8, d: 1.65, h: 1.73, asset: ["01"] },
  { type: "pc3d", label: "ชุดคอม PC จอ คีย์บอร์ด (วางบนโต๊ะ · โมเดลจริง)", group: "office", w: 0.95, d: 0.51, h: 0.5, asset: ["01"] },
  { type: "desknb", label: "โต๊ะทำงานพร้อม Notebook", group: "office", w: 1.2, d: 1.25, h: 0.92, asset: ["01"] },
  { type: "lowcab", label: "ตู้เตี้ยเก็บเอกสาร", group: "office", w: 1.2, d: 0.45, h: 0.75 },
  { type: "shredder", label: "เครื่องทำลายเอกสาร", group: "office", w: 0.4, d: 0.32, h: 0.6, asset: ["14"] },
  { type: "safe", label: "ตู้เซฟ", group: "office", w: 0.55, d: 0.55, h: 0.7 },
  { type: "openrack", label: "Rack เปิด 2 เสา", group: "it", w: 0.6, d: 0.7, h: 1.55, asset: ["13"] },
  { type: "tabletcab", label: "ตู้ชาร์จแท็บเล็ต", group: "it", w: 0.7, d: 0.5, h: 1.0 },
  { type: "chargecart", label: "รถเข็นชาร์จ Notebook", group: "it", w: 0.8, d: 0.55, h: 1.0 },
  { type: "walltv", label: "ทีวีติดผนัง", group: "it", w: 1.3, d: 0.2, h: 1.45, asset: ["08"] },
  { type: "kiosk", label: "ตู้ Kiosk / กดบัตรคิว", group: "it", w: 0.5, d: 0.45, h: 1.35, asset: ["01"] },
  { type: "cow", label: "รถเข็นคอมพิวเตอร์", group: "it", w: 0.55, d: 0.55, h: 1.3, asset: ["01"] },
  { type: "projscreen", label: "จอโปรเจกเตอร์ขาตั้ง", group: "it", w: 1.8, d: 0.5, h: 1.55 },
  { type: "timeclock", label: "เครื่องสแกนนิ้ว / หน้า", group: "it", w: 0.4, d: 0.4, h: 1.2, asset: ["10"] },
  { type: "exambed", label: "เตียงตรวจ", group: "ward", w: 0.7, d: 1.8, h: 0.8 },
  { type: "vitals", label: "เครื่องวัดสัญญาณชีพ", group: "ward", w: 0.45, d: 0.45, h: 1.3 },
  { type: "crashcart", label: "รถฉุกเฉิน", group: "ward", w: 0.75, d: 0.5, h: 1.15 },
  { type: "oxygen", label: "ถังออกซิเจน", group: "ward", w: 0.34, d: 0.34, h: 1.2 },
  { type: "scale", label: "เครื่องชั่งน้ำหนักวัดส่วนสูง", group: "ward", w: 0.45, d: 0.55, h: 1.5 },
  { type: "ultrasound", label: "เครื่องอัลตราซาวด์", group: "ward", w: 0.55, d: 0.75, h: 1.3 },
  { type: "hematology", label: "เครื่องตรวจเลือด (CBC)", group: "lab", w: 1.2, d: 0.65, h: 1.12 },
  { type: "chemistry", label: "เครื่องตรวจเคมีคลินิก", group: "lab", w: 1.7, d: 0.8, h: 1.3 },
  { type: "toxic", label: "เครื่องตรวจสารพิษ (LC-MS)", group: "lab", w: 1.6, d: 0.7, h: 1.45 },
  { type: "urine", label: "เครื่องตรวจปัสสาวะ", group: "lab", w: 1.0, d: 0.6, h: 0.98 },
  { type: "centrifuge", label: "เครื่องปั่นเหวี่ยง", group: "lab", w: 0.7, d: 0.7, h: 0.82 },
  { type: "incubator", label: "ตู้บ่มเชื้อ", group: "lab", w: 0.7, d: 0.65, h: 1.3 },
  { type: "autoclave", label: "หม้อนึ่งฆ่าเชื้อ", group: "lab", w: 0.7, d: 0.75, h: 1.1 },
  { type: "deepfreezer", label: "ตู้แช่แข็ง -80°C", group: "lab", w: 0.8, d: 0.8, h: 1.55 },
  { type: "bloodfridge", label: "ตู้เก็บเลือด", group: "lab", w: 0.7, d: 0.65, h: 1.5 },
  { type: "eyewash", label: "อ่างล้างตาฉุกเฉิน", group: "lab", w: 0.5, d: 0.68, h: 1.5 },
  { type: "reg", label: "จุดลงทะเบียน", group: "check", w: 1.8, d: 1.4, h: 1.25 },
  { type: "bp", label: "จุดวัดความดัน", group: "check", w: 1.3, d: 1.5, h: 1.2 },
  { type: "eye", label: "จุดตรวจตา", group: "check", w: 0.9, d: 2.6, h: 1.5 },
  { type: "blood", label: "จุดเจาะเลือด", group: "check", w: 1.6, d: 1.3, h: 1.2 },
  { type: "lung", label: "จุดตรวจสมรรถภาพปอด", group: "check", w: 1.4, d: 1.66, h: 1.2 },
  { type: "hearing", label: "ตู้ตรวจการได้ยิน", group: "check", w: 2.4, d: 1.5, h: 1.55 },
  { type: "xray", label: "เครื่องเอกซเรย์", group: "check", w: 2.6, d: 1.7, h: 1.55 },
  { type: "labwork", label: "โต๊ะแลปมีเจ้าหน้าที่", group: "lab", w: 1.5, d: 1.3, h: 1.2 },
  // เพิ่ม 2569-10-12 หลังไล่ตรวจทุกหมวด (ผู้ใช้แจ้งว่าหมวดจุดตรวจขาดจุดชั่งน้ำหนักวัดส่วนสูง)
  { type: "weigh", label: "จุดชั่งน้ำหนักวัดส่วนสูง", group: "check", w: 1.6, d: 1.4, h: 1.5 },
  { type: "urinedrop", label: "จุดรับ-ส่งตัวอย่างปัสสาวะ", group: "check", w: 1.4, d: 1.3, h: 1.2 },
  { type: "ekg", label: "จุดตรวจคลื่นไฟฟ้าหัวใจ (EKG)", group: "check", w: 2.2, d: 1.9, h: 1.2 },
  { type: "doctor", label: "จุดพบแพทย์", group: "check", w: 1.5, d: 1.7, h: 1.2 },
  { type: "result", label: "จุดรับผลตรวจ / ชำระเงิน", group: "check", w: 1.8, d: 1.4, h: 1.25 },
  { type: "labelprinter", label: "เครื่องพิมพ์สติกเกอร์ / บาร์โค้ด", group: "it", w: 0.6, d: 0.55, h: 0.86, asset: ["14"] },
  { type: "dining", label: "โต๊ะอาหาร 4 ที่นั่ง", group: "lounge", w: 1.5, d: 1.6, h: 0.78 },
  { type: "microwave", label: "ตู้วางไมโครเวฟ", group: "lounge", w: 0.7, d: 0.5, h: 1.15 },
  { type: "stretcher", label: "เปลนอนเข็นผู้ป่วย", group: "ward", w: 0.75, d: 2.0, h: 0.85 },
  { type: "biobin", label: "ถังขยะติดเชื้อ", group: "lab", w: 0.45, d: 0.45, h: 0.7 },
  { type: "handpallet", label: "รถลากพาเลต", group: "cold", w: 0.7, d: 1.5, h: 1.15 },
  { type: "sink", label: "อ่างล้างมือ", group: "misc", w: 0.6, d: 0.5, h: 1.1 },
  { type: "aed", label: "ตู้ AED", group: "ward", w: 0.45, d: 0.3, h: 1.4 },
  { type: "queue", label: "เสากั้นจัดคิว", group: "misc", w: 1.6, d: 0.36, h: 0.95 },
  // อุปกรณ์ติดตั้ง: ติดเพดาน (สูงเท่าสันผนัง 1.5) ติดผนัง (หลังชิดผนัง หน้าหัน +z) หรือวางบนโต๊ะ — ผูกทะเบียนได้ตามหมวด
  { type: "ap_ceiling", label: "Access Point ติดเพดาน", group: "device", w: 0.4, d: 0.4, h: 1.5, asset: ["11"], air: true },
  { type: "cam_dome", label: "กล้องโดม", group: "device", w: 0.3, d: 0.3, h: 1.5, asset: ["12"], air: true, fov: { r: 5.5, deg: 100 } },
  { type: "cam_bullet", label: "กล้องกระบอก", group: "device", w: 0.3, d: 0.5, h: 1.5, asset: ["12"], air: true, fov: { r: 8, deg: 62 } },
  { type: "deskphone", label: "โทรศัพท์ตั้งโต๊ะ", group: "device", w: 0.3, d: 0.3, h: 0.85, asset: ["06"], air: true },
  { type: "switch_wall", label: "สวิตช์ติดผนัง", group: "device", w: 0.5, d: 0.3, h: 1.3, asset: ["13"], air: true },
  { type: "doorctl", label: "เครื่องสแกนนิ้ว / ควบคุมประตู (ติดผนัง)", group: "device", w: 0.2, d: 0.12, h: 1.15, asset: ["10"], air: true },
  { type: "ac_ceiling", label: "แอร์ฝังเพดาน", group: "device", w: 0.8, d: 0.8, h: 1.5, air: true },
  { type: "downlight", label: "ไฟดาวน์ไลท์", group: "device", w: 0.2, d: 0.2, h: 1.5, air: true },
  // เครื่องจักรงานเอกสาร (หน้าห้องชั้น 4 อาคาร 115 — รูปจากผู้ใช้ 2569-10-13)
  { type: "papercutter", label: "เครื่องตัดกระดาษ", group: "office", w: 0.8, d: 0.9, h: 1.2 },
  { type: "gluebinder", label: "เครื่องเข้าสันกาว", group: "office", w: 2.2, d: 1.0, h: 1.3 },
  { type: "steelcab", label: "ตู้เหล็กเก็บเอกสาร 2 บาน", group: "office", w: 0.9, d: 0.45, h: 1.45 },
  { type: "cubicle", label: "แผงกั้นคอกโต๊ะ", group: "office", w: 1.5, d: 0.08, h: 1.1 },
  { type: "builtin", label: "ตู้บิ้วอินตั้งพื้น", group: "office", w: 1.8, d: 0.5, h: 0.8 },
  { type: "bartable", label: "โต๊ะบาร์กาแฟแบบยืน", group: "lounge", w: 1.4, d: 0.5, h: 0.95 },
  { type: "barstool", label: "เก้าอี้บาร์สูง", group: "lounge", w: 0.4, d: 0.4, h: 0.95 },
  { type: "microwave_top", label: "ไมโครเวฟ (วางบนเคาน์เตอร์)", group: "lounge", w: 0.5, d: 0.4, h: 1.0, air: true },
];
export const PROP_BY_TYPE: Record<string, PropDef> = Object.fromEntries(PROP_CATALOG.map((p) => [p.type, p]));

const wheels = (k: PropKit, hx: number, hz: number, r = 0.05) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(r, 0.04, sx * hx, r, sz * hz, "dark", r, "x"); };
const legs = (k: PropKit, hx: number, hz: number, h: number, m: PropMat = "steel", r = 0.025) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(r, h, sx * hx, 0, sz * hz, m); };
/** เจ้าหน้าที่นั่งประจำจุด พร้อมเก้าอี้กลม — dir 1 = หันหน้าไปทาง +z · -1 = หันไปทาง -z */
const staff = (k: PropKit, x: number, z: number, shirt: PropMat, dir: 1 | -1 = 1) => {
  k.cyl(0.17, 0.05, x, 0.34, z, "dark"); k.cyl(0.03, 0.34, x, 0, z, "steel");
  if (k.person) { k.person(x, z, dir, shirt); return; }
  k.box(0.34, 0.44, 0.22, x, 0.4, z, shirt); k.box(0.3, 0.13, 0.36, x, 0.39, z + 0.2 * dir, "dark");
  for (const s of [-1, 1]) k.box(0.09, 0.1, 0.34, x + s * 0.2, 0.62, z + 0.18 * dir, shirt); k.cyl(0.035, 0.05, x, 0.84, z, "skin"); k.cyl(0.12, 0.2, x, 0.89, z, "skin", 0.11); k.cyl(0.125, 0.07, x, 1.05, z - 0.01 * dir, "dark", 0.1);
};
/** เก้าอี้ผู้รับบริการ (หันหน้าไปทาง -z เข้าหาเจ้าหน้าที่) */
const guestChair = (k: PropKit, x: number, z: number) => { k.box(0.42, 0.06, 0.4, x, 0.34, z, "blue"); k.box(0.42, 0.36, 0.05, x, 0.4, z + 0.2, "blue"); for (const sx of [-0.17, 0.17]) for (const sz of [-0.16, 0.16]) k.cyl(0.018, 0.34, x + sx, 0, z + sz, "steel"); };
const smallDesk = (k: PropKit, w: number, d: number, z: number, top: PropMat = "white") => { k.box(w, 0.05, d, 0, 0.61, z, top); for (const sx of [-1, 1]) k.box(0.05, 0.61, d - 0.06, sx * (w / 2 - 0.04), 0, z, "steel"); };
const seat = (k: PropKit, x: number, m: PropMat) => { k.box(0.44, 0.07, 0.42, x, 0.34, 0.02, m); k.box(0.44, 0.38, 0.06, x, 0.4, -0.2, m); };

export const PROP_BUILDERS: Record<string, (k: PropKit) => void> = {
  // แบบโมเดลจริง (scene/campus-models.ts DECOR_FILES): รูปทรงย่อระหว่างโหลดไฟล์ / ภาพย่อในคลัง — กรอบตรงกับไฟล์
  rack3d(k) { k.box(0.8, 2.0, 1.1, 0, 0.05, 0, "dark"); k.box(0.7, 1.8, 0.02, 0, 0.15, 0.56, "glass"); },
  "desk3d-office"(k) { k.box(1.5, 0.04, 0.75, 0, 0.72, -0.5, "wood"); k.box(0.04, 1.45, 1.5, -0.73, 0, -0.18, "wood"); k.box(0.5, 0.35, 0.05, 0, 0.76, -0.75, "screen"); k.box(0.5, 0.9, 0.5, 0.1, 0, 0.55, "blue"); },
  "desk3d-pc"(k) { k.box(1.2, 0.04, 0.54, 0, 0.72, 0, "wood"); for (const x of [-0.55, 0.55]) k.box(0.05, 0.72, 0.5, x, 0, 0, "wood"); k.box(0.5, 0.17, 0.04, 0, 0.72, -0.1, "screen"); },
  "desk3d-gaming"(k) { k.box(1.8, 0.04, 0.7, 0, 0.72, -0.45, "wood"); k.box(0.7, 0.4, 0.05, 0, 0.76, -0.7, "screen"); k.box(0.6, 1.3, 0.6, 0, 0, 0.5, "dark"); k.box(0.2, 0.5, 0.45, 0.75, 0.76, -0.5, "dark"); },
  pc3d(k) { k.box(0.2, 0.42, 0.4, -0.38, 0, 0, "dark"); k.box(0.55, 0.36, 0.04, 0.15, 0.12, -0.15, "screen"); k.box(0.42, 0.03, 0.15, 0.15, 0, 0.15, "dark"); },
  copier(k) {
    k.box(0.8, 0.72, 0.72, 0.1, 0, 0, "white"); k.box(0.8, 0.07, 0.72, 0.1, 0.72, 0, "steel"); k.box(0.62, 0.13, 0.5, 0.1, 0.79, -0.08, "white");
    for (const y of [0.12, 0.3]) k.box(0.68, 0.03, 0.02, 0.1, y, 0.365, "dark");
    k.box(0.3, 0.04, 0.16, 0.32, 0.79, 0.27, "dark"); k.box(0.16, 0.01, 0.1, 0.32, 0.83, 0.27, "screen"); k.box(0.3, 0.03, 0.45, -0.44, 0.48, 0, "steel");
  },
  printer(k) {
    k.box(0.58, 0.5, 0.52, 0, 0, 0, "wood"); k.box(0.02, 0.4, 0.01, 0, 0.05, 0.265, "dark");
    k.box(0.46, 0.24, 0.42, 0, 0.5, 0, "white"); k.box(0.36, 0.03, 0.02, 0, 0.58, 0.215, "dark"); k.box(0.26, 0.012, 0.22, 0, 0.74, -0.04, "steel"); k.box(0.1, 0.02, 0.05, 0.14, 0.74, 0.16, "screen");
  },
  filing(k) {
    k.box(0.5, 1.1, 0.6, 0, 0, 0, "steel");
    for (let i = 0; i < 4; i++) { k.box(0.44, 0.02, 0.01, 0, 0.27 * i + 0.27, 0.303, "dark"); k.box(0.16, 0.03, 0.03, 0, 0.27 * i + 0.14, 0.31, "dark"); }
  },
  bookshelf(k) {
    k.box(0.04, 1.4, 0.36, -0.48, 0, 0, "wood"); k.box(0.04, 1.4, 0.36, 0.48, 0, 0, "wood"); k.box(0.96, 1.4, 0.03, 0, 0, -0.165, "wood");
    const tones: PropMat[] = ["red", "blue", "green", "yellow", "teal", "fabric"];
    for (let i = 0; i < 5; i++) {
      k.box(0.94, 0.04, 0.34, 0, i * 0.34, 0, "wood");
      if (i < 4) for (let j = 0; j < 6; j++) k.box(0.1, 0.2 + ((i + j) % 3) * 0.03, 0.22, -0.36 + j * 0.13, i * 0.34 + 0.04, 0.02, tones[(i * 2 + j) % tones.length]);
    }
  },
  locker(k) {
    k.box(0.9, 1.4, 0.45, 0, 0, 0, "steel");
    for (const x of [-0.3, 0, 0.3]) { k.box(0.27, 1.3, 0.012, x, 0.05, 0.226, "teal"); k.box(0.03, 0.1, 0.02, x + 0.09, 0.7, 0.235, "dark"); k.box(0.14, 0.05, 0.005, x, 1.18, 0.234, "dark"); }
  },
  whiteboard(k) {
    for (const x of [-0.6, 0.6]) { k.cyl(0.025, 1.4, x, 0, 0, "steel"); k.box(0.06, 0.04, 0.44, x, 0, 0, "steel"); }
    k.box(1.3, 0.82, 0.04, 0, 0.56, 0, "white"); k.box(1.34, 0.03, 0.06, 0, 0.53, 0, "steel"); k.box(1.34, 0.03, 0.06, 0, 1.37, 0, "steel"); k.box(0.5, 0.03, 0.08, 0, 0.5, 0.05, "steel");
    k.box(0.5, 0.012, 0.005, -0.2, 1.1, 0.023, "blue"); k.box(0.36, 0.012, 0.005, -0.27, 0.95, 0.023, "red");
  },
  meeting(k) {
    k.box(2.4, 0.06, 1.1, 0, 0.6, 0, "wood"); k.box(0.12, 0.6, 0.7, -0.8, 0, 0, "dark"); k.box(0.12, 0.6, 0.7, 0.8, 0, 0, "dark"); k.box(1.5, 0.08, 0.08, 0, 0.3, 0, "dark");
  },
  chair(k) {
    k.cyl(0.22, 0.04, 0, 0, 0, "dark"); k.cyl(0.035, 0.3, 0, 0.04, 0, "dark"); k.box(0.46, 0.07, 0.46, 0, 0.34, 0, "blue"); k.box(0.44, 0.44, 0.07, 0, 0.46, -0.2, "blue");
  },
  partition(k) {
    k.box(1.36, 1.1, 0.06, 0, 0.1, 0, "fabric"); k.box(1.4, 0.04, 0.08, 0, 1.16, 0, "steel");
    for (const x of [-0.6, 0.6]) k.box(0.06, 0.1, 0.3, x, 0, 0, "steel");
  },
  rack(k) {
    k.box(0.6, 1.55, 0.9, 0, 0, 0, "dark"); k.box(0.5, 1.38, 0.012, 0, 0.1, 0.452, "glass"); k.box(0.52, 0.03, 0.6, 0, 1.55, 0, "steel");
    for (let i = 0; i < 9; i++) { k.box(0.44, 0.02, 0.006, 0, 0.2 + i * 0.14, 0.46, "dark"); k.box(0.03, 0.02, 0.008, -0.17 + (i % 4) * 0.06, 0.25 + i * 0.14, 0.46, i % 3 ? "green" : "yellow"); }
  },
  wallcab(k) {
    k.box(0.06, 0.95, 0.06, 0, 0, -0.15, "steel"); k.box(0.6, 0.5, 0.4, 0, 0.95, 0, "dark"); k.box(0.5, 0.4, 0.012, 0, 1.0, 0.202, "glass");
    for (let i = 0; i < 3; i++) { k.box(0.42, 0.02, 0.006, 0, 1.08 + i * 0.11, 0.21, "dark"); k.box(0.03, 0.02, 0.008, -0.12 + i * 0.08, 1.11 + i * 0.11, 0.21, "green"); }
  },
  tv(k) {
    k.box(0.7, 0.04, 0.36, 0, 0, 0, "dark"); k.cyl(0.04, 0.55, 0, 0.04, -0.05, "dark"); k.box(1.28, 0.74, 0.05, 0, 0.5, -0.02, "dark"); k.box(1.2, 0.66, 0.01, 0, 0.54, 0.01, "screen");
  },
  ups(k) {
    k.box(0.3, 0.55, 0.5, 0, 0, 0, "dark"); k.box(0.16, 0.08, 0.008, 0, 0.4, 0.252, "screen"); k.box(0.03, 0.03, 0.008, -0.08, 0.3, 0.252, "green"); k.box(0.24, 0.14, 0.008, 0, 0.06, 0.252, "steel");
  },
  cafe(k) { k.cyl(0.26, 0.03, 0, 0, 0, "dark"); k.cyl(0.04, 0.57, 0, 0.03, 0, "dark"); k.cyl(0.4, 0.04, 0, 0.6, 0, "wood"); },
  stool(k) {
    k.cyl(0.2, 0.05, 0, 0.36, 0, "wood"); for (const [x, z] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) k.cyl(0.02, 0.36, x, 0, z, "dark");
    k.box(0.36, 0.22, 0.04, 0, 0.53, -0.18, "wood"); k.box(0.03, 0.14, 0.03, -0.14, 0.4, -0.18, "dark"); k.box(0.03, 0.14, 0.03, 0.14, 0.4, -0.18, "dark");
  },
  sofa(k) {
    k.box(1.6, 0.28, 0.75, 0, 0.04, 0, "fabric"); k.box(1.6, 0.36, 0.18, 0, 0.29, -0.285, "fabric");
    for (const x of [-0.72, 0.72]) k.box(0.16, 0.22, 0.75, x, 0.29, 0, "fabric");
    for (const x of [-0.32, 0.32]) k.box(0.6, 0.08, 0.5, x, 0.32, 0.07, "teal");
  },
  armchair(k) {
    k.box(0.8, 0.28, 0.75, 0, 0.04, 0, "fabric"); k.box(0.8, 0.36, 0.18, 0, 0.29, -0.285, "fabric");
    for (const x of [-0.33, 0.33]) k.box(0.14, 0.22, 0.75, x, 0.29, 0, "fabric");
    k.box(0.5, 0.08, 0.5, 0, 0.32, 0.07, "yellow");
  },
  fridge(k) {
    k.box(0.6, 1.45, 0.6, 0, 0, 0, "white"); k.box(0.6, 0.015, 0.01, 0, 1.0, 0.301, "dark"); k.box(0.03, 0.3, 0.03, 0.22, 0.6, 0.31, "steel"); k.box(0.03, 0.2, 0.03, 0.22, 1.1, 0.31, "steel");
  },
  water(k) {
    k.box(0.35, 0.85, 0.35, 0, 0, 0, "white"); k.cyl(0.13, 0.3, 0, 0.85, 0, "glass"); k.cyl(0.05, 0.05, 0, 1.15, 0, "glass");
    k.box(0.22, 0.2, 0.02, 0, 0.5, 0.172, "dark"); k.box(0.04, 0.04, 0.03, -0.05, 0.64, 0.185, "blue"); k.box(0.04, 0.04, 0.03, 0.05, 0.64, 0.185, "red");
  },
  vending(k) {
    k.box(0.9, 1.5, 0.7, 0, 0, 0, "red"); k.box(0.56, 0.95, 0.012, -0.12, 0.42, 0.352, "glass"); k.box(0.2, 0.6, 0.012, 0.31, 0.7, 0.352, "dark"); k.box(0.12, 0.08, 0.006, 0.31, 1.15, 0.36, "screen"); k.box(0.56, 0.16, 0.012, -0.12, 0.14, 0.352, "dark");
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) k.box(0.08, 0.14, 0.02, -0.33 + j * 0.14, 0.5 + i * 0.22, 0.34, (["yellow", "blue", "green", "white"] as PropMat[])[(i + j) % 4]);
  },
  pantry(k) {
    k.box(1.6, 0.68, 0.53, 0, 0, 0, "white"); k.box(1.64, 0.04, 0.55, 0, 0.68, 0, "wood");
    for (const x of [-0.53, 0, 0.53]) k.box(0.02, 0.56, 0.01, x - 0.24, 0.06, 0.267, "dark");
    k.box(0.3, 0.36, 0.32, -0.5, 0.72, -0.05, "dark"); k.box(0.12, 0.14, 0.02, -0.5, 0.74, 0.12, "steel"); k.box(0.08, 0.03, 0.02, -0.5, 1.0, 0.115, "red");
    k.box(0.42, 0.26, 0.32, 0.45, 0.72, -0.05, "white"); k.box(0.26, 0.18, 0.01, 0.4, 0.76, 0.112, "dark");
    k.cyl(0.04, 0.09, -0.08, 0.72, 0.05, "white"); k.cyl(0.04, 0.09, 0.05, 0.72, 0.1, "teal");
  },
  bed(k) {
    k.box(0.84, 0.06, 1.84, 0, 0.34, 0, "steel"); k.box(0.8, 0.13, 1.78, 0, 0.4, 0, "white"); k.box(0.86, 0.5, 0.05, 0, 0.34, -0.92, "white"); k.box(0.86, 0.32, 0.05, 0, 0.34, 0.92, "white");
    k.box(0.5, 0.07, 0.3, 0, 0.53, -0.66, "glass"); k.box(0.82, 0.03, 1.05, 0, 0.53, 0.3, "teal");
    for (const x of [-0.42, 0.42]) k.box(0.02, 0.18, 0.8, x, 0.5, -0.2, "steel");
    legs(k, 0.36, 0.8, 0.34, "steel", 0.03); wheels(k, 0.36, 0.8);
  },
  waiting(k) {
    k.box(1.56, 0.05, 0.08, 0, 0.28, 0, "steel"); for (const x of [-0.66, 0.66]) { k.box(0.05, 0.28, 0.05, x, 0, 0, "steel"); k.box(0.05, 0.04, 0.46, x, 0, 0, "steel"); }
    for (const x of [-0.52, 0, 0.52]) seat(k, x, "blue");
  },
  counter(k) {
    k.box(2.2, 1.0, 0.1, 0, 0, 0.3, "wood"); k.box(2.24, 0.04, 0.26, 0, 1.0, 0.24, "white"); k.box(2.2, 0.05, 0.56, 0, 0.61, -0.03, "steel");
    for (const x of [-1.07, 1.07]) k.box(0.06, 0.61, 0.6, x, 0, -0.03, "wood");
    k.box(1.6, 0.06, 0.012, 0, 0.5, 0.356, "teal"); k.box(0.5, 0.32, 0.04, -0.5, 0.74, -0.1, "dark"); k.box(0.44, 0.26, 0.01, -0.5, 0.77, -0.125, "screen"); k.box(0.06, 0.08, 0.06, -0.5, 0.66, -0.1, "dark");
  },
  wheelchair(k) {
    k.box(0.42, 0.05, 0.42, 0, 0.38, 0, "dark"); k.box(0.42, 0.42, 0.04, 0, 0.43, -0.2, "dark");
    for (const x of [-0.25, 0.25]) { k.cyl(0.28, 0.04, x, 0.28, -0.08, "steel", 0.28, "x"); k.cyl(0.08, 0.04, x * 0.8, 0.08, 0.32, "dark", 0.08, "x"); k.box(0.03, 0.03, 0.4, x * 0.92, 0.56, -0.02, "steel"); k.box(0.03, 0.12, 0.03, x * 0.92, 0.85 - 0.12, -0.24, "steel"); }
    k.box(0.36, 0.02, 0.14, 0, 0.1, 0.34, "steel");
  },
  ivpole(k) {
    k.cyl(0.2, 0.03, 0, 0, 0, "steel"); k.cyl(0.015, 1.47, 0, 0.03, 0, "steel"); k.box(0.3, 0.02, 0.02, 0, 1.46, 0, "steel"); k.box(0.1, 0.18, 0.04, -0.12, 1.26, 0, "glass"); k.box(0.1, 0.14, 0.04, 0.12, 1.3, 0, "yellow");
  },
  medcab(k) {
    k.box(0.9, 0.6, 0.4, 0, 0, 0, "white"); k.box(0.02, 0.5, 0.01, 0, 0.05, 0.201, "dark"); k.box(0.9, 0.85, 0.36, 0, 0.6, -0.02, "white"); k.box(0.82, 0.75, 0.012, 0, 0.65, 0.162, "glass");
    const tones: PropMat[] = ["red", "white", "blue", "yellow", "green"];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) k.box(0.09, 0.13, 0.08, -0.33 + j * 0.13, 0.68 + i * 0.25, 0.1, tones[(i + j) % 5]);
    k.box(0.16, 0.16, 0.01, 0, 1.2, 0.17, "red");
  },
  trolley(k) {
    for (const y of [0.14, 0.42, 0.7]) k.box(0.58, 0.03, 0.43, 0, y, 0, "steel");
    legs(k, 0.27, 0.19, 0.78, "steel", 0.018); wheels(k, 0.27, 0.19); k.box(0.3, 0.1, 0.22, -0.08, 0.73, 0, "white"); k.cyl(0.04, 0.12, 0.18, 0.73, 0.05, "teal"); k.box(0.26, 0.12, 0.2, 0, 0.45, 0, "blue");
  },
  labbench(k) {
    k.box(1.8, 0.62, 0.66, 0, 0, 0, "white"); k.box(1.84, 0.05, 0.7, 0, 0.62, 0, "dark");
    for (const x of [-0.6, 0, 0.6]) { k.box(0.02, 0.5, 0.01, x - 0.28, 0.06, 0.332, "steel"); k.box(0.02, 0.5, 0.01, x + 0.28, 0.06, 0.332, "steel"); }
    k.box(0.44, 0.02, 0.36, 0.6, 0.665, 0.04, "steel"); k.cyl(0.02, 0.24, 0.6, 0.67, -0.2, "steel"); k.box(0.03, 0.03, 0.16, 0.6, 0.9, -0.13, "steel");
    for (const x of [-0.88, 0.2]) k.box(0.04, 0.68, 0.04, x, 0.67, -0.31, "steel");
    k.box(1.14, 0.03, 0.24, -0.34, 1.05, -0.22, "steel"); k.box(1.14, 0.03, 0.24, -0.34, 1.32, -0.22, "steel");
    const tones: PropMat[] = ["blue", "yellow", "red", "glass", "green", "white"];
    for (let i = 0; i < 6; i++) k.cyl(0.045, 0.15 + (i % 2) * 0.05, -0.8 + i * 0.18, 1.08, -0.22, tones[i]);
    k.cyl(0.06, 0.1, -0.5, 0.67, 0.08, "glass", 0.03); k.box(0.24, 0.1, 0.16, -0.1, 0.67, 0.1, "teal");
  },
  scope(k) {
    k.box(1.2, 0.05, 0.65, 0, 0.61, 0, "dark"); k.box(1.14, 0.61, 0.04, 0, 0, -0.28, "white"); k.box(0.04, 0.61, 0.6, -0.56, 0, 0, "white"); k.box(0.04, 0.61, 0.6, 0.56, 0, 0, "white");
    k.box(0.2, 0.04, 0.26, -0.28, 0.66, 0.02, "white"); k.box(0.07, 0.3, 0.07, -0.28, 0.7, -0.07, "white"); k.box(0.14, 0.02, 0.14, -0.28, 0.8, 0.05, "dark"); k.cyl(0.035, 0.16, -0.28, 0.86, 0.05, "dark"); k.box(0.12, 0.07, 0.2, -0.28, 0.98, 0, "white");
    k.box(0.5, 0.32, 0.04, 0.26, 0.74, -0.12, "dark"); k.box(0.44, 0.26, 0.01, 0.26, 0.77, -0.095, "screen"); k.box(0.06, 0.08, 0.06, 0.26, 0.66, -0.12, "dark");
  },
  analyzer(k) {
    k.box(1.0, 0.7, 0.7, 0, 0, 0, "white"); k.box(0.94, 0.36, 0.5, 0, 0.7, -0.07, "glass"); k.box(1.0, 0.04, 0.7, 0, 1.06, 0, "white"); k.box(0.04, 0.36, 0.56, -0.48, 0.7, -0.07, "white"); k.box(0.04, 0.36, 0.56, 0.48, 0.7, -0.07, "white");
    k.box(0.3, 0.2, 0.012, 0.28, 0.4, 0.352, "screen"); k.box(0.4, 0.3, 0.012, -0.22, 0.2, 0.352, "steel"); k.box(0.05, 0.03, 0.01, -0.36, 0.6, 0.352, "green");
    for (let i = 0; i < 5; i++) k.cyl(0.03, 0.14, -0.3 + i * 0.15, 0.7, 0.24, i % 2 ? "red" : "yellow");
  },
  hood(k) {
    legs(k, 0.6, 0.32, 0.62, "steel", 0.03); k.box(1.3, 0.06, 0.75, 0, 0.6, 0, "steel"); k.box(1.3, 0.83, 0.08, 0, 0.66, -0.335, "white");
    for (const x of [-0.62, 0.62]) k.box(0.06, 0.83, 0.67, x, 0.66, 0.04, "white");
    k.box(1.3, 0.3, 0.75, 0, 1.25, 0, "white"); k.box(1.18, 0.4, 0.012, 0, 0.86, 0.36, "glass"); k.box(0.3, 0.1, 0.01, 0.38, 1.35, 0.377, "screen"); k.box(0.5, 0.03, 0.3, 0, 1.55 - 0.03, 0, "steel");
  },
  labfridge(k) {
    k.box(0.7, 1.5, 0.65, 0, 0, 0, "white"); k.box(0.58, 1.1, 0.012, 0, 0.14, 0.326, "glass"); k.box(0.58, 0.14, 0.012, 0, 1.3, 0.326, "dark"); k.box(0.16, 0.06, 0.006, 0.14, 1.34, 0.334, "red"); k.box(0.03, 0.4, 0.03, 0.31, 0.6, 0.34, "steel");
    for (let i = 0; i < 4; i++) { k.box(0.56, 0.015, 0.006, 0, 0.36 + i * 0.24, 0.334, "white"); for (let j = 0; j < 4; j++) k.box(0.08, 0.1, 0.006, -0.2 + j * 0.13, 0.25 + i * 0.24, 0.334, (["teal", "yellow", "red", "blue"] as PropMat[])[(i + j) % 4]); }
  },
  labstool(k) { k.cyl(0.2, 0.03, 0, 0, 0, "steel"); k.cyl(0.025, 0.47, 0, 0.03, 0, "steel"); k.cyl(0.17, 0.05, 0, 0.5, 0, "dark"); k.cyl(0.14, 0.015, 0, 0.2, 0, "steel"); },
  shelf(k) {
    legs(k, 0.72, 0.22, 1.5, "steel", 0.025);
    const tones: PropMat[] = ["carton", "blue", "carton", "white", "carton", "teal"];
    for (let i = 0; i < 4; i++) {
      k.box(1.5, 0.03, 0.5, 0, 0.1 + i * 0.4, 0, "steel");
      for (let j = 0; j < 4; j++) if ((i + j) % 5 !== 4) k.box(0.3, 0.2 + ((i * 3 + j) % 3) * 0.05, 0.36, -0.54 + j * 0.36, 0.13 + i * 0.4, 0, tones[(i * 2 + j) % tones.length]);
    }
  },
  palletrack(k) {
    for (const x of [-1.06, 0, 1.06]) for (const z of [-0.36, 0.36]) k.box(0.07, 1.55, 0.07, x, 0, z, "blue");
    for (const y of [0.5, 1.05]) { for (const z of [-0.36, 0.36]) k.box(2.2, 0.08, 0.05, 0, y, z, "yellow"); for (const x of [-0.53, 0.53]) { k.box(0.9, 0.07, 0.7, x, y + 0.08, 0, "wood"); k.box(0.8, 0.3, 0.6, x, y + 0.15, 0, x * y > 0 ? "carton" : "white"); } }
    for (const x of [-0.53, 0.53]) { k.box(0.9, 0.07, 0.7, x, 0, 0, "wood"); k.box(0.8, 0.34, 0.6, x, 0.07, 0, "carton"); }
  },
  pallet(k) {
    k.box(1.0, 0.04, 1.0, 0, 0.08, 0, "wood"); for (const x of [-0.42, 0, 0.42]) k.box(0.12, 0.08, 1.0, x, 0, 0, "wood");
    for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) k.box(0.46, 0.38, 0.46, x, 0.12, z, "carton");
    k.box(0.46, 0.38, 0.46, -0.25, 0.5, -0.25, "carton"); k.box(0.46, 0.38, 0.46, 0.25, 0.5, 0.2, "white"); k.box(0.48, 0.03, 0.06, -0.25, 0.3, 0.02, "blue");
  },
  freezer(k) {
    k.box(1.3, 0.66, 0.6, 0, 0, 0, "white"); k.box(1.32, 0.07, 0.62, 0, 0.66, 0, "steel"); k.box(0.4, 0.03, 0.03, 0, 0.66, 0.31, "dark"); k.box(0.2, 0.1, 0.01, 0.48, 0.14, 0.302, "dark"); k.box(0.06, 0.03, 0.006, 0.48, 0.2, 0.31, "red");
  },
  crates(k) {
    (["blue", "yellow", "blue"] as PropMat[]).forEach((m, i) => { k.box(0.5, 0.26, 0.4, 0, i * 0.3, 0, m); k.box(0.52, 0.03, 0.42, 0, i * 0.3 + 0.24, 0, m); k.box(0.18, 0.05, 0.01, 0, i * 0.3 + 0.14, 0.202, "dark"); });
  },
  coldunit(k) {
    for (const x of [-0.52, 0.52]) k.box(0.05, 1.0, 0.05, x, 0, -0.15, "steel");
    k.box(1.2, 0.45, 0.45, 0, 1.0, 0, "white"); for (const x of [-0.3, 0.3]) { k.cyl(0.17, 0.02, x, 1.22, 0.23, "dark", 0.17, "z"); k.cyl(0.05, 0.03, x, 1.22, 0.24, "steel", 0.05, "z"); }
    k.box(1.1, 0.04, 0.3, 0, 0.96, 0.05, "steel"); k.box(0.12, 0.05, 0.01, 0.48, 1.36, 0.226, "screen");
  },
  plant(k) { k.cyl(0.18, 0.32, 0, 0, 0, "white", 0.24); k.cyl(0.03, 0.3, 0, 0.32, 0, "wood"); k.cyl(0.3, 0.45, 0, 0.5, 0, "green", 0.12); k.cyl(0.22, 0.4, 0, 0.8, 0, "green", 0.02); },
  bin(k) { k.cyl(0.16, 0.44, 0, 0, 0, "steel", 0.2); k.cyl(0.2, 0.04, 0, 0.44, 0, "dark"); },
  extinguisher(k) { k.cyl(0.08, 0.42, 0, 0, 0, "red"); k.cyl(0.035, 0.08, 0, 0.42, 0, "dark"); k.box(0.1, 0.03, 0.03, 0.03, 0.5, 0, "dark"); k.box(0.02, 0.2, 0.02, 0.1, 0.3, 0, "dark"); k.box(0.1, 0.12, 0.005, 0, 0.18, 0.08, "white"); },
  deskpc(k) {
    k.box(1.5, 0.08, 0.75, 0, 0.58, -0.27, "wood"); for (const x of [-0.68, 0.68]) k.box(0.07, 0.58, 0.68, x, 0, -0.27, "wood"); k.box(1.3, 0.3, 0.03, 0, 0.22, -0.6, "wood");
    k.box(0.62, 0.4, 0.05, -0.1, 0.78, -0.45, "dark"); k.box(0.56, 0.34, 0.01, -0.1, 0.81, -0.42, "screen"); k.box(0.08, 0.14, 0.08, -0.1, 0.66, -0.45, "dark");
    k.box(0.42, 0.02, 0.14, -0.1, 0.66, -0.14, "dark"); k.box(0.07, 0.03, 0.11, 0.25, 0.66, -0.14, "dark"); k.box(0.2, 0.44, 0.44, 0.5, 0.04, -0.3, "dark"); k.box(0.03, 0.03, 0.01, 0.5, 0.4, -0.075, "green");
    k.cyl(0.22, 0.04, 0, 0, 0.37, "dark"); k.cyl(0.035, 0.3, 0, 0.04, 0.37, "dark"); k.box(0.46, 0.07, 0.46, 0, 0.34, 0.37, "blue"); k.box(0.44, 0.44, 0.07, 0, 0.46, 0.58, "blue");
  },
  desknb(k) {
    k.box(1.2, 0.06, 0.65, 0, 0.6, -0.28, "white"); for (const x of [-0.55, 0.55]) for (const z of [-0.55, -0.02]) k.cyl(0.025, 0.6, x, 0, z, "steel");
    k.box(0.36, 0.02, 0.25, 0, 0.66, -0.22, "steel"); k.box(0.36, 0.24, 0.02, 0, 0.68, -0.35, "steel"); k.box(0.32, 0.2, 0.006, 0, 0.7, -0.337, "screen");
    k.cyl(0.04, 0.09, 0.38, 0.66, -0.3, "teal"); k.box(0.2, 0.02, 0.28, -0.4, 0.66, -0.25, "yellow");
    k.cyl(0.22, 0.04, 0, 0, 0.35, "dark"); k.cyl(0.035, 0.3, 0, 0.04, 0.35, "dark"); k.box(0.46, 0.07, 0.46, 0, 0.34, 0.35, "teal"); k.box(0.44, 0.44, 0.07, 0, 0.46, 0.56, "teal");
  },
  lowcab(k) {
    k.box(1.2, 0.72, 0.45, 0, 0, 0, "wood"); k.box(1.24, 0.03, 0.47, 0, 0.72, 0, "white");
    for (const x of [-0.4, 0, 0.4]) { k.box(0.36, 0.6, 0.01, x, 0.06, 0.226, "white"); k.box(0.02, 0.12, 0.02, x + 0.13, 0.36, 0.235, "dark"); }
  },
  shredder(k) { k.box(0.38, 0.42, 0.3, 0, 0, 0, "dark"); k.box(0.4, 0.17, 0.32, 0, 0.42, 0, "white"); k.box(0.28, 0.012, 0.03, 0, 0.59, 0, "dark"); k.box(0.2, 0.2, 0.008, 0, 0.1, 0.152, "glass"); k.box(0.04, 0.03, 0.006, 0.13, 0.5, 0.162, "green"); },
  safe(k) { k.box(0.55, 0.7, 0.55, 0, 0, 0, "dark"); k.box(0.45, 0.58, 0.015, 0, 0.06, 0.277, "steel"); k.cyl(0.07, 0.03, -0.06, 0.42, 0.3, "dark", 0.07, "z"); k.box(0.04, 0.18, 0.03, 0.13, 0.33, 0.295, "dark"); },
  openrack(k) {
    for (const x of [-0.27, 0.27]) { k.box(0.05, 1.5, 0.06, x, 0.03, 0, "steel"); k.box(0.1, 0.03, 0.68, x, 0, 0, "steel"); }
    k.box(0.59, 0.05, 0.06, 0, 1.5, 0, "steel");
    for (let i = 0; i < 7; i++) {
      const y = 0.25 + i * 0.17, deep = i % 3 === 0;
      k.box(0.5, 0.08, deep ? 0.5 : 0.24, 0, y, deep ? -0.05 : 0.04, i === 3 ? "steel" : "dark");
      for (let j = 0; j < 6; j++) k.box(0.03, 0.02, 0.008, -0.19 + j * 0.075, y + 0.03, (deep ? 0.2 : 0.16) + 0.004, j % 4 === 3 ? "yellow" : "green");
    }
    k.box(0.04, 1.1, 0.04, 0.2, 0.25, -0.24, "blue"); k.box(0.04, 1.1, 0.04, -0.2, 0.25, -0.24, "yellow");
  },
  tabletcab(k) {
    k.box(0.7, 1.0, 0.5, 0, 0, 0, "white"); k.box(0.6, 0.86, 0.012, 0, 0.07, 0.252, "glass"); k.box(0.03, 0.14, 0.03, 0.26, 0.5, 0.265, "dark");
    for (let i = 0; i < 4; i++) { k.box(0.58, 0.012, 0.008, 0, 0.12 + i * 0.21, 0.262, "steel"); for (let j = 0; j < 8; j++) k.box(0.022, 0.15, 0.008, -0.245 + j * 0.07, 0.14 + i * 0.21, 0.262, "dark"); k.box(0.03, 0.015, 0.008, 0.27, 0.3 + i * 0.21 - 0.14, 0.262, "green"); }
  },
  chargecart(k) {
    k.box(0.72, 0.78, 0.5, -0.02, 0.12, 0, "teal"); k.box(0.76, 0.04, 0.54, -0.02, 0.9, 0, "steel"); wheels(k, 0.3, 0.2, 0.06);
    for (const x of [-0.2, 0.16]) { k.box(0.33, 0.68, 0.01, x, 0.17, 0.252, "white"); k.box(0.02, 0.1, 0.02, x + 0.12, 0.5, 0.262, "dark"); }
    for (let i = 0; i < 4; i++) k.box(0.01, 0.02, 0.3, -0.385, 0.3 + i * 0.12, 0, "dark");
    k.box(0.03, 0.03, 0.44, 0.38, 0.95, 0, "steel"); for (const z of [-0.22, 0.22]) k.box(0.03, 0.14, 0.03, 0.38, 0.84, z, "steel");
  },
  walltv(k) { k.box(0.3, 0.3, 0.06, 0, 0.9, -0.06, "steel"); k.box(1.28, 0.74, 0.05, 0, 0.7, 0, "dark"); k.box(1.2, 0.66, 0.01, 0, 0.74, 0.03, "screen"); },
  kiosk(k) {
    k.box(0.46, 0.05, 0.42, 0, 0, 0, "dark"); k.box(0.34, 0.85, 0.22, 0, 0.05, -0.04, "white"); k.box(0.46, 0.42, 0.1, 0, 0.9, 0, "white"); k.box(0.38, 0.3, 0.01, 0, 0.98, 0.052, "screen");
    k.box(0.2, 0.03, 0.01, 0, 0.72, 0.072, "dark"); k.box(0.16, 0.012, 0.05, 0, 0.7, 0.09, "white"); k.box(0.34, 0.06, 0.01, 0, 0.3, 0.072, "teal");
  },
  cow(k) {
    k.box(0.5, 0.05, 0.5, 0, 0.1, 0, "steel"); wheels(k, 0.21, 0.21); k.cyl(0.035, 1.05, 0, 0.15, -0.12, "steel");
    k.box(0.52, 0.04, 0.42, 0, 0.74, 0.02, "white"); k.box(0.42, 0.03, 0.2, 0, 0.66, 0.16, "steel"); k.box(0.36, 0.015, 0.12, 0, 0.69, 0.17, "dark");
    k.box(0.5, 0.32, 0.04, 0, 0.94, -0.1, "dark"); k.box(0.44, 0.26, 0.008, 0, 0.97, -0.077, "screen"); k.box(0.3, 0.16, 0.2, 0, 0.3, -0.02, "dark"); k.box(0.2, 0.16, 0.14, 0, 0.5, -0.02, "steel");
  },
  projscreen(k) {
    k.cyl(0.025, 1.5, 0, 0, -0.1, "dark"); for (const [x, z] of [[-0.2, 0.1], [0.2, 0.1], [0, -0.2]]) k.box(0.05, 0.03, 0.05, x, 0, z, "dark");
    k.box(0.45, 0.02, 0.04, 0, 0.02, 0.0, "dark"); k.box(0.04, 0.02, 0.3, 0, 0.02, -0.08, "dark");
    k.box(1.74, 1.0, 0.015, 0, 0.48, -0.07, "white"); k.box(1.8, 0.06, 0.06, 0, 1.48, -0.07, "dark"); k.box(1.76, 0.03, 0.03, 0, 0.46, -0.07, "dark");
  },
  timeclock(k) { k.cyl(0.17, 0.03, 0, 0, 0, "dark"); k.cyl(0.03, 0.95, 0, 0.03, 0, "steel"); k.box(0.2, 0.24, 0.07, 0, 0.94, 0.02, "dark"); k.box(0.15, 0.11, 0.008, 0, 1.05, 0.058, "screen"); k.box(0.06, 0.06, 0.008, 0, 0.96, 0.058, "green"); },
  exambed(k) {
    legs(k, 0.28, 0.75, 0.48, "steel", 0.03); k.box(0.62, 0.04, 1.66, 0, 0.26, 0, "steel"); k.box(0.66, 0.1, 1.2, 0, 0.48, 0.28, "teal"); k.box(0.66, 0.1, 0.56, 0, 0.58, -0.6, "teal");
    k.box(0.4, 0.07, 0.24, 0, 0.68, -0.68, "white"); k.cyl(0.06, 0.5, 0, 0.74, -0.84, "white", 0.06, "x"); k.box(0.5, 0.012, 1.0, 0, 0.58, 0.3, "white");
  },
  vitals(k) {
    k.cyl(0.21, 0.04, 0, 0.06, 0, "steel"); wheels(k, 0.15, 0.15, 0.04); k.cyl(0.02, 1.0, 0, 0.1, 0, "steel"); k.box(0.3, 0.24, 0.14, 0, 1.02, 0.02, "white"); k.box(0.24, 0.17, 0.008, 0, 1.06, 0.094, "screen");
    k.box(0.26, 0.14, 0.18, 0, 0.62, 0.05, "steel"); k.cyl(0.05, 0.12, 0.1, 0.64, 0.05, "blue"); k.box(0.03, 0.03, 0.03, 0.12, 1.26, 0.02, "red");
  },
  crashcart(k) {
    k.box(0.62, 0.72, 0.46, -0.03, 0.14, 0, "red"); wheels(k, 0.26, 0.18, 0.06); k.box(0.66, 0.04, 0.5, -0.03, 0.86, 0, "steel");
    for (let i = 0; i < 5; i++) { k.box(0.56, 0.012, 0.008, -0.03, 0.26 + i * 0.13, 0.232, "dark"); k.box(0.14, 0.025, 0.02, -0.03, 0.2 + i * 0.13, 0.24, "steel"); }
    k.box(0.3, 0.2, 0.24, -0.14, 0.9, -0.05, "dark"); k.box(0.2, 0.12, 0.008, -0.14, 0.94, 0.072, "screen"); k.box(0.16, 0.12, 0.14, 0.14, 0.9, 0.05, "yellow");
    k.cyl(0.06, 0.6, 0.33, 0.3, -0.1, "green"); k.cyl(0.02, 0.06, 0.33, 0.9, -0.1, "dark"); k.cyl(0.012, 0.3, -0.33, 0.86, -0.2, "steel");
  },
  oxygen(k) { k.box(0.32, 0.03, 0.32, 0, 0.05, 0, "steel"); wheels(k, 0.12, 0.12, 0.04); k.cyl(0.11, 0.85, 0, 0.08, 0, "green"); k.cyl(0.11, 0.1, 0, 0.93, 0, "green", 0.04); k.cyl(0.03, 0.08, 0, 1.03, 0, "dark"); k.box(0.12, 0.05, 0.05, 0.03, 1.1, 0, "steel"); k.cyl(0.012, 0.9, 0, 0.08, -0.15, "steel"); k.box(0.2, 0.02, 0.02, 0, 0.98, -0.15, "steel"); },
  scale(k) { k.box(0.4, 0.06, 0.5, 0, 0, 0, "dark"); k.box(0.34, 0.012, 0.44, 0, 0.06, 0, "steel"); k.cyl(0.02, 1.4, 0, 0.06, -0.22, "steel"); k.box(0.24, 0.16, 0.06, 0, 0.9, -0.2, "white"); k.box(0.18, 0.09, 0.008, 0, 0.94, -0.166, "screen"); k.box(0.26, 0.02, 0.2, 0, 1.44, -0.13, "steel"); },
  ultrasound(k) {
    k.box(0.46, 0.5, 0.56, 0, 0.12, -0.04, "white"); wheels(k, 0.2, 0.26, 0.06); k.box(0.5, 0.05, 0.36, 0, 0.72, 0.16, "steel"); k.box(0.4, 0.012, 0.24, 0, 0.77, 0.16, "dark");
    k.cyl(0.03, 0.35, 0, 0.62, -0.18, "steel"); k.box(0.48, 0.34, 0.05, 0, 0.94, -0.16, "dark"); k.box(0.42, 0.28, 0.008, 0, 0.97, -0.13, "screen");
    for (const x of [-0.25, 0.25]) k.cyl(0.025, 0.14, x, 0.72, 0.06, "glass"); k.box(0.3, 0.14, 0.01, 0, 0.3, 0.242, "teal"); k.box(0.36, 0.03, 0.03, 0, 0.66, -0.3, "steel");
  },
  hematology(k) {
    k.box(1.2, 0.05, 0.65, 0, 0.61, 0, "dark"); k.box(1.14, 0.61, 0.04, 0, 0, -0.28, "white"); for (const x of [-0.56, 0.56]) k.box(0.04, 0.61, 0.6, x, 0, 0, "white");
    k.box(0.62, 0.44, 0.48, -0.22, 0.66, -0.04, "white"); k.box(0.62, 0.1, 0.02, -0.22, 0.95, 0.2, "red"); k.box(0.2, 0.15, 0.008, -0.38, 0.76, 0.202, "screen"); k.box(0.26, 0.16, 0.14, -0.1, 0.66, 0.24, "steel");
    for (let i = 0; i < 5; i++) k.cyl(0.014, 0.1, -0.2 + i * 0.045, 0.74, 0.26, "red");
    k.cyl(0.07, 0.24, 0.3, 0.66, -0.12, "glass"); k.cyl(0.07, 0.2, 0.46, 0.66, -0.12, "yellow"); k.box(0.24, 0.1, 0.22, 0.38, 0.66, 0.14, "white");
  },
  chemistry(k) {
    k.box(1.3, 0.78, 0.78, -0.18, 0, 0, "white"); k.box(1.3, 0.06, 0.02, -0.18, 0.5, 0.392, "teal"); k.box(1.3, 0.04, 0.78, -0.18, 0.78, 0, "steel");
    k.box(0.56, 0.2, 0.6, -0.5, 0.82, -0.04, "glass"); k.box(0.56, 0.2, 0.6, 0.12, 0.82, -0.04, "glass"); k.cyl(0.2, 0.06, -0.5, 0.82, -0.04, "steel"); k.cyl(0.2, 0.06, 0.12, 0.82, -0.04, "steel");
    for (let i = 0; i < 6; i++) k.cyl(0.02, 0.09, -0.5 + Math.cos(i) * 0.14, 0.88, -0.04 + Math.sin(i) * 0.14, i % 2 ? "red" : "yellow");
    for (const x of [-0.6, -0.18, 0.24]) k.box(0.36, 0.5, 0.01, x, 0.06, 0.392, "steel");
    k.box(0.36, 0.7, 0.6, 0.66, 0, -0.05, "white"); k.cyl(0.025, 0.3, 0.66, 0.7, -0.2, "steel"); k.box(0.36, 0.28, 0.04, 0.66, 0.98, -0.18, "dark"); k.box(0.3, 0.22, 0.008, 0.66, 1.01, -0.157, "screen"); k.box(0.3, 0.02, 0.14, 0.66, 0.7, 0.14, "dark");
  },
  toxic(k) {
    k.box(1.6, 0.05, 0.7, 0, 0.61, 0, "dark"); k.box(1.54, 0.61, 0.04, 0, 0, -0.3, "white"); for (const x of [-0.76, 0.76]) k.box(0.04, 0.61, 0.64, x, 0, 0, "white");
    for (let i = 0; i < 4; i++) { k.box(0.36, 0.14, 0.46, -0.52, 0.66 + i * 0.15, -0.06, "white"); k.box(0.36, 0.04, 0.01, -0.52, 0.7 + i * 0.15, 0.172, i === 1 ? "screen" : "dark"); }
    k.box(0.38, 0.03, 0.3, -0.52, 1.26, -0.06, "steel"); (["glass", "yellow", "glass", "blue"] as PropMat[]).forEach((m, i) => k.cyl(0.04, 0.14, -0.64 + i * 0.08, 1.29, -0.06, m));
    k.box(0.74, 0.5, 0.56, 0.14, 0.66, -0.03, "white"); k.box(0.74, 0.12, 0.01, 0.14, 1.0, 0.252, "blue"); k.box(0.2, 0.2, 0.12, -0.14, 0.72, 0.28, "steel"); k.cyl(0.02, 0.2, -0.3, 0.9, 0.1, "steel", 0.02, "x");
    k.box(0.3, 0.26, 0.04, 0.58, 0.72, -0.1, "dark"); k.box(0.26, 0.2, 0.008, 0.58, 0.75, -0.078, "screen"); k.box(0.24, 0.015, 0.1, 0.58, 0.66, 0.14, "dark");
  },
  urine(k) {
    k.box(1.0, 0.05, 0.6, 0, 0.61, 0, "dark"); k.box(0.94, 0.61, 0.04, 0, 0, -0.26, "white"); for (const x of [-0.46, 0.46]) k.box(0.04, 0.61, 0.56, x, 0, 0, "white");
    k.box(0.44, 0.3, 0.4, -0.2, 0.66, -0.03, "white"); k.box(0.44, 0.06, 0.01, -0.2, 0.86, 0.172, "yellow"); k.box(0.16, 0.1, 0.008, -0.3, 0.72, 0.172, "screen"); k.box(0.2, 0.03, 0.12, -0.08, 0.66, 0.22, "steel");
    for (let i = 0; i < 4; i++) k.cyl(0.03, 0.08, 0.2 + i * 0.07, 0.66, 0.12, "yellow"); k.box(0.22, 0.12, 0.2, 0.3, 0.66, -0.14, "white");
  },
  centrifuge(k) { k.box(0.7, 0.72, 0.7, 0, 0, 0, "white"); k.cyl(0.29, 0.07, 0, 0.72, -0.03, "steel"); k.cyl(0.08, 0.03, 0, 0.79, -0.03, "dark"); k.box(0.5, 0.16, 0.01, 0, 0.48, 0.352, "dark"); k.box(0.2, 0.09, 0.008, -0.1, 0.52, 0.36, "screen"); k.cyl(0.035, 0.02, 0.16, 0.56, 0.36, "steel", 0.035, "z"); },
  incubator(k) {
    for (const y of [0.08, 0.7]) { k.box(0.7, 0.58, 0.65, 0, y, 0, "white"); k.box(0.52, 0.42, 0.012, -0.04, y + 0.06, 0.327, "glass"); k.box(0.56, 0.06, 0.01, -0.04, y + 0.5, 0.327, "dark"); k.box(0.12, 0.035, 0.008, 0.1, y + 0.512, 0.334, "red"); k.box(0.03, 0.26, 0.03, 0.29, y + 0.16, 0.34, "steel"); }
    legs(k, 0.3, 0.27, 0.08, "dark", 0.03);
  },
  autoclave(k) {
    k.box(0.7, 1.0, 0.7, 0, 0, -0.02, "steel"); k.cyl(0.27, 0.06, 0, 0.6, 0.35, "white", 0.27, "z"); k.cyl(0.06, 0.04, 0, 0.6, 0.37, "dark", 0.06, "z"); k.box(0.34, 0.03, 0.03, 0, 0.6, 0.39, "dark");
    k.box(0.5, 0.1, 0.01, 0, 0.92, 0.332, "dark"); k.box(0.14, 0.06, 0.008, -0.12, 0.94, 0.34, "screen"); k.cyl(0.035, 0.02, 0.14, 0.97, 0.34, "white", 0.035, "z"); k.cyl(0.04, 0.1, 0.2, 1.0, -0.2, "steel");
  },
  deepfreezer(k) {
    k.box(0.8, 1.55, 0.78, 0, 0, -0.01, "white"); k.box(0.7, 1.2, 0.012, 0, 0.1, 0.386, "steel"); k.box(0.7, 0.16, 0.012, 0, 1.34, 0.386, "dark"); k.box(0.2, 0.07, 0.008, -0.14, 1.38, 0.394, "red"); k.box(0.05, 0.6, 0.05, 0.3, 0.45, 0.375, "dark"); k.box(0.26, 0.05, 0.006, -0.1, 1.2, 0.394, "blue");
  },
  bloodfridge(k) {
    k.box(0.7, 1.5, 0.65, 0, 0, 0, "white"); k.box(0.58, 1.1, 0.012, 0, 0.14, 0.326, "glass"); k.box(0.58, 0.14, 0.012, 0, 1.3, 0.326, "red"); k.box(0.16, 0.06, 0.006, 0.14, 1.34, 0.334, "screen"); k.box(0.03, 0.4, 0.03, 0.31, 0.6, 0.34, "steel");
    for (let i = 0; i < 4; i++) { k.box(0.56, 0.015, 0.006, 0, 0.36 + i * 0.24, 0.334, "white"); for (let j = 0; j < 5; j++) k.box(0.07, 0.13, 0.006, -0.22 + j * 0.11, 0.2 + i * 0.24, 0.334, "red"); }
  },
  eyewash(k) {
    k.cyl(0.2, 0.03, 0, 0, 0, "yellow"); k.cyl(0.03, 1.46, 0, 0.03, 0, "yellow"); k.cyl(0.08, 0.1, 0, 0.8, 0.14, "steel", 0.2); k.box(0.04, 0.04, 0.16, 0, 0.82, 0.07, "yellow");
    k.box(0.04, 0.04, 0.24, 0, 1.44, 0.1, "yellow"); k.cyl(0.11, 0.06, 0, 1.36, 0.2, "yellow", 0.04); k.box(0.2, 0.14, 0.01, 0, 1.05, 0.04, "green"); k.box(0.02, 0.26, 0.02, 0.1, 1.1, 0.2, "steel");
  },
  reg(k) {
    k.box(1.8, 0.95, 0.1, 0, 0, 0.16, "teal"); k.box(1.84, 0.04, 0.3, 0, 0.95, 0.1, "white"); k.box(1.8, 0.05, 0.55, 0, 0.61, -0.16, "white"); for (const x of [-0.87, 0.87]) k.box(0.06, 0.61, 0.6, x, 0, -0.16, "teal");
    k.box(0.46, 0.3, 0.04, 0.35, 0.74, -0.12, "dark"); k.box(0.4, 0.24, 0.01, 0.35, 0.77, -0.145, "screen"); k.box(0.06, 0.08, 0.06, 0.35, 0.66, -0.12, "dark"); k.box(0.3, 0.02, 0.22, -0.4, 0.66, -0.12, "white");
    k.box(0.5, 0.22, 0.02, 0, 1.02, 0.22, "white"); k.box(0.36, 0.05, 0.005, 0, 1.1, 0.232, "teal"); staff(k, 0.1, -0.5, "teal");
  },
  bp(k) {
    smallDesk(k, 1.0, 0.6, -0.1); k.box(0.3, 0.2, 0.22, -0.2, 0.66, -0.12, "white"); k.box(0.2, 0.1, 0.01, -0.2, 0.72, -0.005, "screen"); k.cyl(0.07, 0.16, 0.22, 0.66, -0.05, "dark", 0.07, "x"); k.box(0.02, 0.02, 0.3, 0.05, 0.68, -0.06, "dark");
    staff(k, -0.2, -0.62, "white"); guestChair(k, 0.2, 0.46);
  },
  eye(k) {
    k.cyl(0.2, 0.03, 0, 0, -1.1, "steel"); k.cyl(0.025, 1.0, 0, 0.03, -1.1, "steel"); k.box(0.6, 0.8, 0.04, 0, 0.68, -1.1, "white");
    for (let i = 0; i < 6; i++) k.box(0.44 - i * 0.05, 0.05 - i * 0.004, 0.006, 0, 1.36 - i * 0.11, -1.076, "dark");
    k.box(0.9, 0.012, 0.06, 0, 0, 0.55, "yellow"); guestChair(k, 0, 0.95); k.cyl(0.02, 0.9, 0.38, 0, 0.9, "steel"); k.box(0.14, 0.1, 0.03, 0.38, 0.88, 0.9, "dark");
  },
  blood(k) {
    k.box(0.5, 0.1, 0.5, 0.35, 0.36, 0.2, "blue"); k.box(0.5, 0.5, 0.08, 0.35, 0.46, 0.44, "blue"); k.box(0.08, 0.3, 0.44, 0.1, 0, 0.2, "steel"); k.box(0.08, 0.3, 0.44, 0.6, 0, 0.2, "steel"); k.box(0.36, 0.06, 0.22, 0.02, 0.6, 0.08, "blue");
    for (const y of [0.3, 0.62]) k.box(0.5, 0.03, 0.4, -0.45, y, 0.1, "steel"); for (const sx of [-0.68, -0.22]) for (const sz of [-0.08, 0.28]) k.cyl(0.015, 0.65, sx, 0, sz, "steel");
    for (let i = 0; i < 5; i++) k.cyl(0.018, 0.1, -0.6 + i * 0.07, 0.65, 0.2, i % 2 ? "red" : "yellow"); k.box(0.18, 0.08, 0.14, -0.36, 0.65, 0.02, "white"); k.box(0.14, 0.14, 0.14, -0.6, 0.33, 0.1, "yellow");
    staff(k, -0.3, -0.4, "white");
  },
  lung(k) {
    smallDesk(k, 1.1, 0.6, -0.1); k.box(0.26, 0.16, 0.2, -0.28, 0.66, -0.12, "white"); k.cyl(0.03, 0.26, -0.05, 0.74, -0.08, "white", 0.03, "x"); k.cyl(0.05, 0.08, 0.1, 0.74, -0.08, "blue", 0.05, "x");
    k.box(0.36, 0.02, 0.24, 0.3, 0.66, -0.1, "steel"); k.box(0.36, 0.24, 0.02, 0.3, 0.68, -0.22, "steel"); k.box(0.32, 0.2, 0.006, 0.3, 0.7, -0.208, "screen");
    staff(k, 0.25, -0.64, "teal"); guestChair(k, -0.2, 0.48);
  },
  hearing(k) {
    k.box(1.3, 1.5, 1.3, -0.5, 0, 0, "steel"); k.box(1.36, 0.05, 1.36, -0.5, 1.5, 0, "dark"); k.box(0.6, 0.5, 0.02, -0.5, 0.75, 0.655, "glass"); k.box(0.02, 1.2, 0.6, 0.155, 0.05, 0.1, "white"); k.box(0.03, 0.14, 0.04, 0.17, 0.6, 0.34, "dark");
    k.box(0.9, 0.05, 0.5, 0.7, 0.61, -0.2, "white"); for (const sx of [0.3, 1.1]) k.box(0.05, 0.61, 0.44, sx, 0, -0.2, "steel");
    k.box(0.4, 0.12, 0.3, 0.6, 0.66, -0.2, "dark"); k.box(0.3, 0.02, 0.2, 0.6, 0.78, -0.2, "screen"); k.cyl(0.07, 0.04, 0.98, 0.66, -0.15, "dark"); staff(k, 0.7, 0.3, "white", -1);
  },
  xray(k) {
    k.box(0.5, 0.06, 0.5, -0.95, 0, 0, "steel"); k.box(0.1, 1.45, 0.14, -0.95, 0.06, -0.12, "steel"); k.box(0.62, 0.72, 0.08, -0.95, 0.62, 0.02, "white"); k.box(0.5, 0.6, 0.01, -0.95, 0.68, 0.066, "dark");
    k.box(0.5, 0.08, 1.0, 0.1, 0, 0.3, "steel"); k.box(0.14, 1.5, 0.14, 0.1, 0.05, 0.7, "white"); k.box(0.12, 0.1, 0.7, 0.1, 1.05, 0.3, "white"); k.box(0.34, 0.3, 0.3, 0.1, 0.9, -0.05, "white"); k.cyl(0.1, 0.12, 0.1, 0.78, -0.05, "yellow", 0.14);
    k.box(0.06, 1.3, 0.9, 0.75, 0, -0.3, "white"); k.box(0.02, 0.4, 0.5, 0.75, 0.75, -0.3, "glass"); k.box(0.5, 0.05, 0.6, 1.05, 0.61, -0.3, "white"); k.box(0.05, 0.61, 0.56, 1.26, 0, -0.3, "steel");
    k.box(0.3, 0.24, 0.03, 1.05, 0.72, -0.52, "dark"); k.box(0.26, 0.2, 0.006, 1.05, 0.74, -0.5, "screen"); k.box(0.16, 0.18, 0.005, 0.72, 1.05, 0.0, "yellow");
  },
  weigh(k) {
    // เครื่องชั่งพร้อมเสาวัดส่วนสูงทางซ้าย · โต๊ะจดผลพร้อมเจ้าหน้าที่ทางขวา
    k.box(0.44, 0.07, 0.5, -0.5, 0, 0.2, "steel"); k.box(0.36, 0.01, 0.42, -0.5, 0.07, 0.2, "dark"); k.box(0.06, 1.4, 0.05, -0.5, 0.07, -0.04, "steel");
    k.box(0.3, 0.03, 0.2, -0.5, 1.42, 0.08, "white"); k.box(0.22, 0.14, 0.05, -0.5, 1.0, 0.0, "white"); k.box(0.16, 0.08, 0.006, -0.5, 1.03, 0.028, "screen");
    k.box(0.8, 0.05, 0.5, 0.35, 0.61, -0.1, "white"); for (const sx of [0.0, 0.7]) k.box(0.05, 0.61, 0.44, sx, 0, -0.1, "steel");
    k.box(0.26, 0.02, 0.2, 0.25, 0.66, -0.05, "white"); k.box(0.3, 0.2, 0.02, 0.5, 0.66, -0.22, "dark"); k.box(0.26, 0.16, 0.006, 0.5, 0.68, -0.208, "screen");
    staff(k, 0.35, -0.52, "teal");
  },
  urinedrop(k) {
    smallDesk(k, 1.2, 0.55, -0.05); k.box(0.5, 0.16, 0.34, -0.3, 0.66, -0.05, "steel");
    for (let i = 0; i < 4; i++) k.cyl(0.035, 0.09, -0.45 + i * 0.1, 0.82, -0.05, i % 2 ? "yellow" : "white");
    k.box(0.34, 0.3, 0.3, 0.3, 0.66, -0.08, "white"); k.box(0.26, 0.2, 0.01, 0.3, 0.71, 0.075, "glass"); k.box(0.3, 0.2, 0.01, 0.0, 0.95, 0.2, "white"); k.cyl(0.015, 0.34, 0.0, 0.61, 0.2, "steel");
    k.cyl(0.16, 0.5, 0.55, 0, 0.42, "yellow", 0.18); staff(k, -0.1, -0.52, "white");
  },
  ekg(k) {
    // เตียงตรวจทางซ้าย · รถเข็นเครื่อง EKG และเจ้าหน้าที่ทางขวา
    k.box(0.7, 0.1, 1.8, -0.7, 0.5, 0, "blue"); k.box(0.7, 0.08, 0.4, -0.7, 0.6, -0.68, "white"); for (const sx of [-0.3, 0.3]) for (const sz of [-0.8, 0.8]) k.cyl(0.025, 0.5, -0.7 + sx, 0, sz, "steel");
    k.box(0.5, 0.03, 0.4, 0.35, 0.3, 0.1, "steel"); k.box(0.5, 0.03, 0.4, 0.35, 0.72, 0.1, "steel"); for (const sx of [-0.22, 0.22]) for (const sz of [-0.17, 0.17]) k.cyl(0.015, 0.72, 0.35 + sx, 0.05, 0.1 + sz, "steel");
    for (const sx of [-0.22, 0.22]) for (const sz of [-0.17, 0.17]) k.cyl(0.05, 0.04, 0.35 + sx, 0.05, 0.1 + sz, "dark", 0.05, "x");
    k.box(0.4, 0.14, 0.3, 0.35, 0.75, 0.1, "white"); k.box(0.34, 0.24, 0.02, 0.35, 0.89, -0.03, "dark"); k.box(0.3, 0.2, 0.006, 0.35, 0.91, -0.016, "screen"); k.box(0.3, 0.012, 0.1, 0.35, 0.89, 0.2, "white");
    staff(k, 0.8, -0.5, "white");
  },
  doctor(k) {
    k.box(1.3, 0.05, 0.65, 0, 0.61, -0.1, "wood"); k.box(1.24, 0.5, 0.03, 0, 0.11, 0.2, "wood"); for (const sx of [-0.62, 0.62]) k.box(0.04, 0.61, 0.6, sx, 0, -0.1, "wood");
    k.box(0.44, 0.28, 0.03, -0.3, 0.72, -0.18, "dark"); k.box(0.4, 0.24, 0.006, -0.3, 0.74, -0.2, "screen"); k.box(0.06, 0.07, 0.06, -0.3, 0.66, -0.18, "dark"); k.box(0.34, 0.015, 0.12, -0.3, 0.66, 0.0, "dark");
    k.box(0.24, 0.02, 0.3, 0.25, 0.66, -0.02, "white"); k.cyl(0.05, 0.1, 0.52, 0.66, -0.2, "teal"); k.cyl(0.012, 0.3, 0.5, 0.66, 0.1, "dark", 0.012, "x");
    staff(k, 0.0, -0.62, "white"); guestChair(k, 0.0, 0.62);
  },
  result(k) {
    k.box(1.8, 0.95, 0.1, 0, 0, 0.16, "white"); k.box(1.84, 0.04, 0.3, 0, 0.95, 0.1, "steel"); k.box(1.8, 0.05, 0.55, 0, 0.61, -0.16, "white"); for (const x of [-0.87, 0.87]) k.box(0.06, 0.61, 0.6, x, 0, -0.16, "steel");
    k.box(0.4, 0.26, 0.04, -0.3, 0.72, -0.14, "dark"); k.box(0.34, 0.2, 0.01, -0.3, 0.75, -0.165, "screen"); k.box(0.3, 0.14, 0.26, 0.4, 0.66, -0.16, "dark"); k.box(0.18, 0.1, 0.02, 0.4, 0.8, -0.1, "screen");
    k.box(0.3, 0.1, 0.24, 0.0, 0.66, -0.18, "white"); k.box(0.26, 0.01, 0.16, 0.0, 0.76, -0.1, "white"); k.box(0.5, 0.22, 0.02, 0, 1.02, 0.22, "white"); k.box(0.36, 0.05, 0.005, 0, 1.1, 0.232, "yellow");
    staff(k, -0.15, -0.5, "teal");
  },
  labelprinter(k) {
    k.box(0.58, 0.5, 0.52, 0, 0, 0, "wood"); k.box(0.02, 0.4, 0.01, 0, 0.05, 0.265, "dark");
    k.box(0.3, 0.26, 0.4, -0.08, 0.5, 0, "dark"); k.box(0.22, 0.02, 0.06, -0.08, 0.6, 0.21, "white"); k.box(0.1, 0.05, 0.01, -0.08, 0.68, 0.201, "screen"); k.cyl(0.09, 0.2, 0.2, 0.62, -0.05, "white", 0.09, "x");
    k.box(0.22, 0.012, 0.3, -0.08, 0.76, 0.0, "steel"); k.cyl(0.03, 0.1, 0.2, 0.76, 0.15, "yellow");
  },
  dining(k) {
    k.box(1.2, 0.05, 0.75, 0, 0.61, 0, "wood"); legs(k, 0.52, 0.3, 0.61, "steel", 0.03);
    for (const sx of [-0.32, 0.32]) for (const sz of [-1, 1]) { k.box(0.4, 0.05, 0.38, sx, 0.36, sz * 0.58, "fabric"); k.box(0.4, 0.36, 0.05, sx, 0.41, sz * 0.75, "fabric"); for (const a of [-0.16, 0.16]) for (const c of [-0.14, 0.14]) k.cyl(0.016, 0.36, sx + a, 0, sz * 0.58 + c, "steel"); }
  },
  microwave(k) {
    k.box(0.7, 0.72, 0.5, 0, 0, 0, "white"); for (const y of [0.24, 0.48]) k.box(0.62, 0.015, 0.01, 0, y, 0.252, "dark"); k.box(0.72, 0.03, 0.52, 0, 0.72, 0, "wood");
    k.box(0.5, 0.3, 0.36, -0.05, 0.75, 0, "steel"); k.box(0.32, 0.2, 0.01, -0.11, 0.8, 0.181, "dark"); k.box(0.1, 0.22, 0.01, 0.13, 0.79, 0.181, "dark"); k.cyl(0.05, 0.1, 0.27, 1.05, 0, "red", 0.04);
  },
  stretcher(k) {
    k.box(0.68, 0.1, 1.9, 0, 0.62, 0, "blue"); k.box(0.62, 0.07, 0.4, 0, 0.72, -0.7, "white"); k.box(0.7, 0.04, 1.94, 0, 0.58, 0, "steel");
    for (const sx of [-0.3, 0.3]) for (const sz of [-0.8, 0.8]) k.cyl(0.02, 0.5, sx, 0.08, sz, "steel"); wheels(k, 0.3, 0.8, 0.06);
    for (const sx of [-0.34, 0.34]) { k.box(0.02, 0.02, 1.2, sx, 0.84, 0.05, "steel"); for (const sz of [-0.5, 0.6]) k.cyl(0.012, 0.14, sx, 0.71, sz, "steel"); }
  },
  biobin(k) {
    k.cyl(0.2, 0.6, 0, 0, 0, "red", 0.22); k.cyl(0.22, 0.05, 0, 0.6, 0, "dark", 0.2); k.box(0.2, 0.2, 0.01, 0, 0.25, 0.21, "yellow"); k.box(0.24, 0.03, 0.1, 0, 0, 0.2, "dark");
  },
  handpallet(k) {
    for (const sx of [-0.2, 0.2]) { k.box(0.16, 0.06, 1.15, sx, 0.06, 0.15, "yellow"); k.cyl(0.04, 0.12, sx, 0.04, 0.62, "dark", 0.04, "x"); }
    k.box(0.56, 0.3, 0.2, 0, 0.06, -0.5, "yellow"); k.cyl(0.09, 0.1, 0, 0.09, -0.55, "dark", 0.09, "x"); k.cyl(0.025, 0.8, 0, 0.32, -0.6, "dark"); k.box(0.4, 0.04, 0.04, 0, 1.1, -0.6, "dark");
  },
  sink(k) {
    k.box(0.6, 0.78, 0.46, 0, 0, 0, "white"); k.box(0.02, 0.6, 0.01, 0, 0.08, 0.232, "dark"); k.box(0.6, 0.06, 0.5, 0, 0.78, 0, "steel"); k.box(0.42, 0.02, 0.3, 0, 0.82, 0.03, "dark");
    k.cyl(0.02, 0.2, 0, 0.84, -0.18, "steel"); k.box(0.03, 0.03, 0.16, 0, 1.02, -0.11, "steel"); k.cyl(0.04, 0.16, 0.22, 0.84, -0.16, "teal"); k.box(0.3, 0.02, 0.04, 0, 1.08, -0.22, "white");
  },
  aed(k) {
    k.cyl(0.03, 0.9, 0, 0, 0, "steel"); k.cyl(0.18, 0.03, 0, 0, 0, "steel"); k.box(0.42, 0.46, 0.2, 0, 0.9, 0, "white"); k.box(0.36, 0.4, 0.01, 0, 0.93, 0.101, "glass");
    k.box(0.24, 0.2, 0.1, 0, 0.98, 0.0, "red"); k.box(0.3, 0.06, 0.01, 0, 1.3, 0.102, "green"); k.box(0.1, 0.04, 0.04, 0, 1.36, 0, "red");
  },
  queue(k) {
    for (const sx of [-0.62, 0.62]) { k.cyl(0.16, 0.03, sx, 0, 0, "dark"); k.cyl(0.025, 0.88, sx, 0.03, 0, "steel"); k.cyl(0.04, 0.04, sx, 0.91, 0, "dark"); }
    k.box(1.2, 0.06, 0.015, 0, 0.82, 0, "blue");
  },
  labwork(k) {
    k.box(1.4, 0.05, 0.6, 0, 0.61, -0.25, "dark"); k.box(1.34, 0.61, 0.04, 0, 0, -0.52, "white"); for (const x of [-0.66, 0.66]) k.box(0.04, 0.61, 0.56, x, 0, -0.25, "white");
    k.box(0.2, 0.04, 0.26, -0.1, 0.66, -0.2, "white"); k.box(0.07, 0.28, 0.07, -0.1, 0.7, -0.29, "white"); k.cyl(0.035, 0.14, -0.1, 0.84, -0.18, "dark"); k.box(0.12, 0.07, 0.2, -0.1, 0.96, -0.22, "white");
    for (let i = 0; i < 5; i++) k.cyl(0.02, 0.11, 0.3 + i * 0.06, 0.68, -0.3, i % 2 ? "red" : "teal"); k.box(0.36, 0.03, 0.08, 0.42, 0.66, -0.3, "white"); k.cyl(0.06, 0.12, -0.5, 0.66, -0.3, "glass", 0.035);
    staff(k, -0.1, 0.3, "white", -1);
  },
  ap_ceiling(k) { k.cyl(0.17, 0.05, 0, 1.43, 0, "white"); k.cyl(0.05, 0.012, 0, 1.418, 0, "steel"); k.box(0.03, 0.012, 0.03, 0.1, 1.418, 0.06, "green"); },
  cam_dome(k) { k.cyl(0.11, 0.04, 0, 1.45, 0, "white"); k.cyl(0.05, 0.08, 0, 1.37, 0, "dark", 0.1); k.box(0.04, 0.03, 0.02, 0, 1.385, 0.075, "glass"); },
  cam_bullet(k) { k.box(0.08, 0.14, 0.04, 0, 1.24, -0.22, "white"); k.box(0.04, 0.04, 0.12, 0, 1.29, -0.15, "white"); k.cyl(0.055, 0.3, 0, 1.31, 0.02, "white", 0.055, "z"); k.cyl(0.045, 0.03, 0, 1.31, 0.18, "dark", 0.045, "z"); k.box(0.13, 0.015, 0.2, 0, 1.365, 0.06, "white"); },
  deskphone(k) { k.box(0.22, 0.04, 0.2, 0, 0.66, 0, "dark"); k.box(0.07, 0.035, 0.2, -0.07, 0.7, 0, "dark"); k.box(0.1, 0.06, 0.012, 0.045, 0.7, -0.07, "screen"); for (let i = 0; i < 3; i++) k.box(0.09, 0.008, 0.02, 0.045, 0.7, -0.02 + i * 0.035, "steel"); },
  switch_wall(k) { k.box(0.46, 0.2, 0.26, 0, 1.0, 0, "dark"); k.box(0.42, 0.045, 0.01, 0, 1.08, 0.132, "steel"); for (let i = 0; i < 8; i++) k.box(0.025, 0.02, 0.012, -0.17 + i * 0.048, 1.09, 0.135, i % 3 ? "green" : "yellow"); k.box(0.5, 0.03, 0.28, 0, 0.97, 0, "steel"); },
  doorctl(k) { k.box(0.11, 0.2, 0.05, 0, 0.9, 0, "dark"); k.box(0.08, 0.07, 0.008, 0, 1.01, 0.027, "screen"); k.box(0.05, 0.05, 0.008, 0, 0.93, 0.027, "green"); },
  ac_ceiling(k) { k.box(0.78, 0.05, 0.78, 0, 1.44, 0, "white"); k.box(0.46, 0.012, 0.46, 0, 1.43, 0, "steel"); for (const s of [-1, 1]) { k.box(0.6, 0.012, 0.06, 0, 1.43, s * 0.33, "dark"); k.box(0.06, 0.012, 0.6, s * 0.33, 1.43, 0, "dark"); } },
  downlight(k) { k.cyl(0.085, 0.02, 0, 1.47, 0, "white"); k.cyl(0.06, 0.012, 0, 1.46, 0, "yellow"); },
  papercutter(k) {
    // ตู้ฐานดำ ขาตั้ง · ตัวเครื่องเทา โต๊ะตัดยื่นหน้า แผงปุ่มดำ ช่องป้อนกระดาษ การ์ดข้างสองฝั่ง
    k.box(0.62, 0.55, 0.6, 0, 0.08, -0.05, "dark"); for (const sx of [-0.28, 0.28]) for (const sz of [-0.3, 0.2]) k.box(0.05, 0.08, 0.05, sx, 0, sz, "dark");
    k.box(0.76, 0.1, 0.84, 0, 0.63, 0, "steel"); k.box(0.76, 0.1, 0.02, 0, 0.6, 0.42, "dark"); k.box(0.7, 0.3, 0.34, 0, 0.73, -0.12, "steel"); k.box(0.5, 0.06, 0.02, 0, 0.76, 0.055, "white"); k.box(0.52, 0.012, 0.3, 0, 0.73, 0.22, "white");
    for (const sx of [-0.36, 0.36]) k.box(0.04, 0.26, 0.4, sx, 0.73, 0.14, "steel"); for (const [x, m] of [[-0.28, "blue"], [-0.16, "green"], [0.16, "white"], [0.28, "blue"]] as const) k.cyl(0.025, 0.02, x, 0.61, 0.425, m, 0.025, "z");
  },
  gluebinder(k) {
    // ตัวเครื่องหลัก (ซ้าย): ตู้ล่างสองบาน คาดส้ม ตัวบนลาดเอียงมีจอและช่องกระจก · ชุดป้อนปก (ขวา) เตี้ยกว่า มีถาดกระดาษ · ถาดรับเล่มด้านหน้า · ล้อ
    k.box(1.4, 0.52, 0.9, -0.38, 0.08, -0.03, "steel"); k.box(1.4, 0.06, 0.92, -0.38, 0.6, -0.03, "yellow"); k.box(1.4, 0.36, 0.9, -0.38, 0.66, -0.03, "steel"); k.box(1.2, 0.22, 0.6, -0.42, 1.02, -0.16, "steel");
    k.box(0.5, 0.16, 0.012, -0.1, 1.04, 0.145, "glass"); k.box(0.16, 0.12, 0.03, -0.55, 1.06, 0.15, "screen"); k.cyl(0.035, 0.03, -0.72, 0.84, 0.43, "red", 0.035, "z"); for (const x of [-0.58, -0.46]) k.cyl(0.04, 0.02, x, 0.8, 0.43, "white", 0.04, "z");
    for (const x of [-0.88, -0.38]) k.box(0.44, 0.44, 0.012, x, 0.12, 0.425, "white"); k.box(0.34, 0.06, 0.26, -0.8, 1.24, -0.2, "white");
    k.box(0.72, 0.78, 0.86, 0.72, 0.08, 0, "steel"); k.box(0.62, 0.04, 0.6, 0.76, 0.9, 0.02, "white"); k.box(0.72, 0.12, 0.03, 0.72, 0.86, -0.42, "steel"); k.box(0.3, 0.03, 0.5, 0.94, 0.86, 0.1, "steel");
    k.box(0.5, 0.3, 0.36, -0.1, 0.08, 0.3, "white"); k.box(0.56, 0.03, 0.2, -0.1, 0.06, 0.39, "dark");
    for (const x of [-1.0, 0.2, 0.44, 1.0]) for (const z of [-0.4, 0.38]) k.cyl(0.04, 0.05, x, 0.04, z, "dark", 0.04, "x");
  },
  steelcab(k) { k.box(0.9, 1.42, 0.45, 0, 0, 0, "steel"); for (const s of [-1, 1]) { k.box(0.42, 1.3, 0.012, s * 0.22, 0.06, 0.226, "white"); k.box(0.02, 0.14, 0.02, s * 0.04, 0.7, 0.24, "dark"); } k.box(0.92, 0.03, 0.47, 0, 1.42, 0, "dark"); },
  cubicle(k) { k.box(1.5, 0.95, 0.05, 0, 0.1, 0, "fabric"); k.box(1.5, 0.04, 0.07, 0, 1.05, 0, "steel"); k.box(1.5, 0.04, 0.07, 0, 0.06, 0, "steel"); for (const sx of [-0.72, 0.72]) { k.box(0.05, 1.08, 0.07, sx, 0, 0, "steel"); k.box(0.07, 0.03, 0.08, sx, 0, 0, "dark"); } },
  builtin(k) { k.box(1.8, 0.74, 0.5, 0, 0, 0, "wood"); k.box(1.84, 0.04, 0.52, 0, 0.74, 0, "white"); for (let i = 0; i < 4; i++) { k.box(0.42, 0.62, 0.012, -0.675 + i * 0.45, 0.07, 0.252, "wood"); k.box(0.02, 0.1, 0.02, -0.5 + i * 0.45 - (i % 2 ? 0.35 : 0), 0.4, 0.262, "steel"); } k.box(1.8, 0.06, 0.48, 0, 0, 0, "dark"); },
  bartable(k) { k.box(1.4, 0.05, 0.5, 0, 0.9, 0, "wood"); for (const sx of [-0.6, 0.6]) { k.box(0.05, 0.9, 0.05, sx, 0, 0, "dark"); k.box(0.2, 0.03, 0.42, sx, 0, 0, "dark"); } k.box(1.2, 0.03, 0.04, 0, 0.25, 0, "steel"); },
  barstool(k) { k.cyl(0.16, 0.05, 0, 0.72, 0, "fabric"); k.box(0.3, 0.2, 0.03, 0, 0.74, -0.16, "fabric"); k.cyl(0.025, 0.7, 0, 0.02, 0, "steel"); k.cyl(0.18, 0.02, 0, 0, 0, "dark"); k.cyl(0.13, 0.015, 0, 0.3, 0, "steel"); },
  microwave_top(k) { k.box(0.48, 0.28, 0.36, 0, 0.7, 0, "white"); k.box(0.3, 0.2, 0.01, -0.06, 0.74, 0.182, "dark"); k.box(0.09, 0.2, 0.01, 0.18, 0.74, 0.182, "steel"); k.cyl(0.02, 0.012, 0.18, 0.78, 0.19, "dark", 0.02, "z"); },
};

/** ของที่คนในฉากเดินมาแวะ (ยืนด้านหน้า) */
const PROP_VISIT = new Set(["copier", "printer", "water", "pantry", "vending", "fridge", "filing", "shredder", "kiosk", "cafe", "reg", "bp", "eye", "blood", "lung", "hearing", "xray", "scale", "weigh", "urinedrop", "ekg", "doctor", "result", "labelprinter", "microwave", "sink"]);
/** จุดยืนหน้าของชิ้นนี้ (สัดส่วน 0..1) — null = ไม่ใช่ของที่คนแวะ */
/** size = ขนาดจริงของอาคาร (ระยะเป็นเมตรจริง จึงหารด้วยขนาดจริง ไม่ใช่ขนาดแผ่นชั้น) */
export function propVisitSpot(p: PlacedProp, size?: PlateSize | null): [number, number] | null {
  const def = PROP_BY_TYPE[p.type]; if (!def || !PROP_VISIT.has(p.type)) return null;
  const a = (p.rotation * Math.PI) / 180, reach = (def.d / 2) * p.scale + 0.6;
  return [p.x + (-Math.sin(a) * reach) / (size?.[0] || PLATE_W), p.y + (Math.cos(a) * reach) / (size?.[1] || PLATE_D)];
}
/**
 * สถานะของของวางที่ผูกทะเบียน จากสถานะเครื่องและวันหมดประกัน — ฉากวาดไฟสถานะเหนือของ การ์ดแสดงข้อความ
 * crit = ชำรุด/สูญหาย/โอนออกแต่ยังอยู่บนผัง · warn = ส่งซ่อม หรือประกันจะหมดใน 30 วัน · ok = ปกติ (ประกันที่หมดไปแล้วไม่นับเป็นเตือน — มีมากเกินไป)
 */
export function propTone(status: string, warrantyDays: number | null, openTicket = false): "ok" | "warn" | "crit" {
  // มีใบซ่อมเปิดอยู่ = ต้องตาม (แดง) แม้สถานะในทะเบียนยังเป็นใช้งาน — ผู้ใช้ตกลง 2569-10-14 (ปุ่มกรอง "มีปัญหา" บนผัง)
  if (openTicket || status === "retired" || status === "lost" || status === "transferred") return "crit";
  if (status === "repair" || (warrantyDays !== null && warrantyDays >= 0 && warrantyDays <= 30)) return "warn";
  return "ok";
}

/** ลำดับจุดตรวจสุขภาพเริ่มต้น (ชนิดของวาง) — ผู้ใช้แก้ได้ที่แท็บ "ของวาง" › หมวดจุดตรวจสุขภาพ เก็บใน AppSetting floorplan_check_sequence */
export const CHECK_SEQUENCE_DEFAULT = ["reg", "weigh", "scale", "bp", "eye", "hearing", "lung", "blood", "xray"];
/** ชนิดของวางที่ใส่ในลำดับการตรวจได้ */
export const CHECK_STATION_TYPES = ["reg", "weigh", "scale", "bp", "eye", "hearing", "lung", "blood", "urinedrop", "xray", "ekg", "doctor", "result", "vitals", "exambed", "ultrasound", "waiting"];

/** มุมที่ของวางในชั้นหมุนได้: ทีละ 15° (เดิมเฉพาะมุมฉาก) */
export const PROP_ROT_STEP = 15;
export const isPropRotation = (r: number): boolean => Number.isInteger(r) && r >= 0 && r < 360 && r % PROP_ROT_STEP === 0;
export interface PlacedProp { x: number; y: number; type: string; rotation: number; scale: number }
export const clampPropScale = (s: number) => Math.max(PROP_SCALE_MIN, Math.min(PROP_SCALE_MAX, Math.round(s * 20) / 20));
/** ปัดตำแหน่ง (สัดส่วน 0..1) ให้ลงตารางย่อย PROP_SNAP หน่วย — ของวางเรียงชิดกันได้ */
export const snapPropPos = (x: number, y: number): [number, number] => [Math.round((x * PLATE_W) / PROP_SNAP) * PROP_SNAP / PLATE_W, Math.round((y * PLATE_D) / PROP_SNAP) * PROP_SNAP / PLATE_D];
/** พื้นที่ที่ของชิ้นนี้กินบนแผ่นชั้น (สัดส่วน 0..1 มุมบนซ้าย + ขนาด) — หมุน 90/270 สลับกว้างกับลึก · null = ไม่รู้จักชนิด */
export function propFootprint(p: PlacedProp, size?: PlateSize | null): { x: number; y: number; w: number; h: number } | null {
  const def = PROP_BY_TYPE[p.type]; if (!def || def.air) return null;
  // กรอบที่ชิ้นกินพื้นเมื่อหมุนมุมใดก็ได้ (ทีละ 15°): กล่องขนานแกนที่ครอบชิ้นที่หมุนแล้ว — มุมฉากได้ค่าเดิม
  const a = (p.rotation * Math.PI) / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
  const w = ((def.w * c + def.d * sn) * p.scale) / (size?.[0] || PLATE_W), h = ((def.w * sn + def.d * c) * p.scale) / (size?.[1] || PLATE_D);
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

/** ที่นั่งของเจ้าหน้าที่ประจำจุดในกรอบของชิ้นงาน (ก่อนหมุน/ย่อขยาย) — ได้จากตัวปั้นเอง จึงตรงกับเก้าอี้ที่ปั้นไว้เสมอ */
const STAFF_SEATS: Record<string, { x: number; z: number; dir: 1 | -1; shirt: PropMat }[]> = Object.fromEntries(Object.entries(PROP_BUILDERS).map(([type, build]) => {
  const seats: { x: number; z: number; dir: 1 | -1; shirt: PropMat }[] = [];
  build({ box() {}, cyl() {}, person: (x, z, dir, shirt) => { seats.push({ x, z, dir, shirt }); } });
  return [type, seats];
}));
/** ของชนิดนี้มีเจ้าหน้าที่ประจำจุดไหม */
export const propHasStaff = (type: string) => (STAFF_SEATS[type]?.length ?? 0) > 0;
/**
 * ที่นั่งของเจ้าหน้าที่ประจำจุดบนแผ่นชั้น: x, y = สัดส่วน 0..1 · yaw = ทิศที่หันตอนนั่ง (เรเดียน แบบเดียวกับ PersonSpec.seatYaw)
 * side = จุดยืนข้างเก้าอี้ (ลุกแล้วก้าวออกข้าง) · หมุนและย่อขยายตามของชิ้นนั้น
 */
export function propStaffSeats(p: PlacedProp, size?: PlateSize | null): { x: number; y: number; yaw: number; side: [number, number]; shirt: PropMat }[] {
  const a = (p.rotation * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
  const at = (lx: number, lz: number): [number, number] => [p.x + ((lx * c - lz * sn) * p.scale) / (size?.[0] || PLATE_W), p.y + ((lx * sn + lz * c) * p.scale) / (size?.[1] || PLATE_D)];
  return (STAFF_SEATS[p.type] ?? []).map((st) => { const [x, y] = at(st.x, st.z); return { x, y, yaw: (st.dir === 1 ? 0 : Math.PI) - a, side: at(st.x + 0.42, st.z), shirt: st.shirt }; });
}
