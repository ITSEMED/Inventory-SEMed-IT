/**
 * ผังห้องอาคาร 115 (เวกเตอร์) — ถอดจากแปลนจริงทั้ง 5 ชั้น
 * พิกัดเป็น "เมตร" origin มุมบนซ้าย · อาคารกว้าง 26 × ลึก 15 m
 * footprint เหมือนกันทุกชั้น: โซนซ้าย = ห้องน้ำ/บันได/เก็บของ, โซนขวา = ห้องหลัก
 */

export const BUILDING = { w: 26, h: 15 };
export const SCALE = 40; // px ต่อเมตร → viewBox 1040 × 600

// เส้นรอบอาคาร (ตัดมุมล่างขวาเล็กน้อยตามแปลนจริง)
export const OUTLINE: [number, number][] = [
  [0, 0], [26, 0], [26, 10.5], [23.6, 15], [0, 15],
];

export type RoomKind = "room" | "stair" | "lift" | "open" | "void" | "label";
export type RoomAccent = "server" | "it" | "cctv" | "control" | "meeting" | "net";

export type Room = {
  x: number; y: number; w: number; h: number;
  label: string;
  kind?: RoomKind;
  accent?: RoomAccent;
  /** FloorRoom.id — มีเฉพาะห้องที่วาดเองในฐานข้อมูล (ผัง hardcode ของอาคาร 115 ไม่มี) */
  roomId?: number;
  /** จำนวนอุปกรณ์ที่ผูกห้องนี้ไว้ (Asset.floorRoomId) — คอมไม่ได้ปักหมุด จึงนับจากตรงนี้แทน */
  assetCount?: number;
};

export const ROOM_ACCENT: Record<RoomAccent, string> = {
  server: "#34d399",
  it: "#22d3ee",
  cctv: "#60a5fa",
  control: "#f472b6",
  meeting: "#a78bfa",
  net: "#34d399",
};

// โซนซ้าย (แกนบริการ) — เหมือนกันทุกชั้น
const CORE: Room[] = [
  { x: 0.4, y: 0.4, w: 5.4, h: 2.5, label: "ห้องน้ำชาย" },
  { x: 0.4, y: 3.0, w: 5.4, h: 2.4, label: "ห้องน้ำหญิง" },
  { x: 0.4, y: 5.5, w: 2.7, h: 2.3, label: "ห้องน้ำคนพิการ" },
  { x: 5.9, y: 0.4, w: 2.6, h: 5.0, label: "บันได", kind: "stair" },
  { x: 8.7, y: 2.5, w: 1.7, h: 1.7, label: "ลิฟท์", kind: "lift" },
  { x: 0.5, y: 9.7, w: 2.3, h: 3.6, label: "บันได", kind: "stair" },
  { x: 3.0, y: 9.7, w: 2.8, h: 3.6, label: "ห้องเก็บของ" },
  { x: 7.4, y: 6.4, w: 2.2, h: 2.0, label: "โถงทางเดิน", kind: "label" },
];

const FLOOR_MAIN: Record<number, Room[]> = {
  1: [
    { x: 9.5, y: 0.4, w: 4.0, h: 4.2, label: "ห้องรับรอง VIP" },
    { x: 13.7, y: 0.4, w: 5.3, h: 4.2, label: "CAFE'" },
    { x: 19.2, y: 0.4, w: 6.4, h: 2.6, label: "เฉลียง", kind: "open" },
    { x: 22.0, y: 5.5, w: 3.6, h: 6.0, label: "น้ำพุ", kind: "open" },
    { x: 14.0, y: 5.6, w: 6.0, h: 4.0, label: "โถงทางเข้า", kind: "open" },
    { x: 9.5, y: 10.2, w: 6.0, h: 4.4, label: "พื้นที่ห้องครัว" },
    { x: 15.7, y: 10.2, w: 5.8, h: 4.4, label: "ห้อง CCTV", accent: "cctv" },
  ],
  2: [
    { x: 9.5, y: 10.0, w: 5.0, h: 4.6, label: "ห้องอาหาร VIP" },
    { x: 10.5, y: 3.2, w: 7.2, h: 6.0, label: "ห้องทานอาหาร", kind: "open" },
    { x: 18.4, y: 0.4, w: 7.2, h: 3.0, label: "ระเบียง", kind: "open" },
    { x: 18.4, y: 4.0, w: 7.2, h: 8.8, label: "โถงโต่ง", kind: "void" },
  ],
  3: [
    { x: 9.0, y: 8.4, w: 3.3, h: 4.6, label: "SERVER ROOM", accent: "server" },
    { x: 12.6, y: 7.6, w: 3.6, h: 5.4, label: "IT ROOM", accent: "it" },
    { x: 16.4, y: 7.6, w: 3.6, h: 4.0, label: "ห้องควบคุมเอกสาร" },
    { x: 9.5, y: 3.2, w: 3.0, h: 3.2, label: "ห้องถ่ายเอกสาร" },
    { x: 12.7, y: 3.2, w: 4.0, h: 3.6, label: "พื้นที่สำนักงาน", kind: "open" },
    { x: 14.0, y: 0.4, w: 5.4, h: 2.6, label: "การตลาด" },
    { x: 19.6, y: 0.4, w: 6.0, h: 4.2, label: "ห้องผู้บริหาร" },
    { x: 20.2, y: 4.8, w: 5.4, h: 3.8, label: "ทีมผู้ช่วยผู้บริหาร" },
    { x: 20.2, y: 8.8, w: 5.4, h: 4.0, label: "บัญชี / ธุรการ" },
  ],
  4: [
    { x: 12.5, y: 0.4, w: 5.8, h: 3.0, label: "ระเบียง", kind: "open" },
    { x: 18.6, y: 0.4, w: 7.0, h: 6.0, label: "ห้องประชุม ๑", accent: "meeting" },
    { x: 16.4, y: 8.0, w: 9.2, h: 6.2, label: "ห้องประชุม ๒", accent: "meeting" },
    { x: 10.5, y: 8.0, w: 5.0, h: 6.2, label: "พื้นที่พักเบรค", kind: "open" },
    { x: 12.5, y: 4.0, w: 3.4, h: 3.2, label: "พื้นที่พักคอย", kind: "open" },
  ],
  5: [
    { x: 12.8, y: 0.4, w: 5.4, h: 2.8, label: "Control Room", accent: "control" },
    { x: 13.6, y: 3.4, w: 12.0, h: 10.0, label: "ห้องประชุมใหญ่", accent: "meeting" },
    { x: 8.0, y: 10.0, w: 5.0, h: 4.6, label: "พื้นที่พักคอย", kind: "open" },
  ],
};

export function roomsForFloor(floorNo: number): Room[] {
  return [...CORE, ...(FLOOR_MAIN[floorNo] ?? [])];
}
