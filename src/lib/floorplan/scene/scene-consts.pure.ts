import { PLATE_D, PLATE_W } from "../floor-walk.pure";

/**
 * ค่าคงที่ของฉากผังอาคารที่หน้าจอ (nx-floorplan.tsx) ใช้ก่อนฉากโหลด — แยกจาก floor-scene.ts ซึ่ง import three
 * ทั้งก้อน: import ค่าจากไฟล์นั้นตรง ๆ ทำให้ three.js + ฉาก (~1 MB) ถูกโหลดทันทีที่เปิดหน้า ทั้งที่
 * floor-stage.tsx ตั้งใจ import() แบบ dynamic ทีหลัง · floor-scene.ts re-export ทุกตัวจากที่นี่
 * ⚠️ ห้าม import three หรือไฟล์ใต้ scene/ ที่ import three เข้ามาในไฟล์นี้
 */

export interface SceneAtmos { az: number; el: number; sun: number; amb: number; weather: "clear" | "cloudy" | "rain" | "fog" }

export const ATMOS_DEFAULT: SceneAtmos = { az: 54, el: 54, sun: 1, amb: 1, weather: "clear" };

export const WALL_H = 1.5, PIN_H = 2.4, DESK_LABEL_H = 1.75;

export const toLocal = (x: number, y: number): [number, number] => [x * PLATE_W - PLATE_W / 2, y * PLATE_D - PLATE_D / 2];
