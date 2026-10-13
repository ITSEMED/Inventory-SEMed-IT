/**
 * วัสดุพื้นและสีผนังของห้องบนผังอาคาร 3 มิติ (FloorRoom.floorFinish / wallFinish) — ผู้ใช้เลือกเองรายห้องในโหมดแก้ไข (แถบคลัง › พื้นและผนัง)
 * ตรรกะล้วน ไม่แตะ three.js · ลายของพื้นวาดที่ scene/finishes.ts · swatch = สีตัวอย่างบนปุ่มเลือก
 * ไม่ตั้ง (null) = พื้นตามชนิดห้องที่เดาจากชื่อ (floor-view.pure.ts roomFloorKindOf) และผนังสีมาตรฐานของฉาก
 */
export interface FinishDef { key: string; label: string; swatch: string }
export const FLOOR_FINISHES: FinishDef[] = [
  { key: "marble", label: "กระเบื้องขาวลายหินอ่อน", swatch: "#f1f1ee" },
  { key: "laminate", label: "ไม้ลามิเนต", swatch: "#c39a63" },
  { key: "tile", label: "กระเบื้องเทา", swatch: "#b9bec4" },
  { key: "carpet", label: "พรม", swatch: "#6f7f95" },
  { key: "concrete", label: "คอนกรีตขัดมัน", swatch: "#b5b5b0" },
];
export const WALL_FINISHES: (FinishDef & { color: number })[] = [
  { key: "wood", label: "ผนังลายไม้", swatch: "#b98b5e", color: 0xb98b5e },
  { key: "cream", label: "ผนังครีม", swatch: "#e9dcae", color: 0xe9dcae },
  { key: "grey", label: "ผนังเทา", swatch: "#9aa3ad", color: 0x9aa3ad },
  { key: "green", label: "ผนังเขียวอ่อน", swatch: "#bfd8c2", color: 0xbfd8c2 },
  { key: "blue", label: "ผนังฟ้าอ่อน", swatch: "#bcd0e6", color: 0xbcd0e6 },
];
export const isFloorFinish = (k: string | null | undefined): k is string => !!k && FLOOR_FINISHES.some((f) => f.key === k);
export const isWallFinish = (k: string | null | undefined): k is string => !!k && WALL_FINISHES.some((f) => f.key === k);
export const wallFinishColor = (k: string | null | undefined): number | null => WALL_FINISHES.find((f) => f.key === k)?.color ?? null;
/** ขนาดของลายพื้นหนึ่งรอบ (หน่วยของแผ่นชั้น) */
export const FLOOR_FINISH_TILE = 1.2;
