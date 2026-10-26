/**
 * กล่องที่ผู้ใช้วางบนหน้า (ลายเซ็น/ตรา · ปิดทับข้อมูล) — pure
 * เก็บเป็น % ของ "หน้าที่คนเห็น" จุดเริ่มมุมบนซ้าย (ตรงกับตัวแก้ไขในหน้าเว็บที่วาดภาพหน้าตาม /Rotate แล้ว)
 * แปลงเป็นพิกัด PDF ตอนบันทึก ด้วยตัวแปลงตัวเดียวกับลายน้ำ (watermark.pure.ts)
 */
import { toUserSpace, viewSize } from "./watermark.pure";

export type PlacedBox = { id: number; page: number; x: number; y: number; w: number; h: number };

const MIN_W = 3;
const MIN_H = 1;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function clampBox(b: PlacedBox): PlacedBox {
  const w = clamp(b.w, MIN_W, 100);
  const h = clamp(b.h, MIN_H, 100);
  return { ...b, w, h, x: clamp(b.x, 0, 100 - w), y: clamp(b.y, 0, 100 - h) };
}

export const nudgeBox = (b: PlacedBox, dx: number, dy: number) => clampBox({ ...b, x: b.x + dx, y: b.y + dy });

/** กล่อง → พิกัด PDF: มุมล่างซ้ายของกล่อง (ตามที่เห็น) + ขนาด pt + มุมที่ต้องหมุนวัตถุให้ตั้งตรงตามที่เห็น */
export function boxToPdf(b: PlacedBox, pageW: number, pageH: number, rotation: number) {
  const { w: vw, h: vh } = viewSize(pageW, pageH, rotation);
  const w = (b.w / 100) * vw;
  const h = (b.h / 100) * vh;
  const left = (b.x / 100) * vw;
  const bottom = vh - (b.y / 100) * vh - h;
  const p = toUserSpace(left, bottom, pageW, pageH, rotation);
  return { x: p.x, y: p.y, w, h, angle: ((rotation % 360) + 360) % 360 };
}

/** กล่อง → พิกเซลบนภาพหน้าที่ pdfjs วาดแล้ว (หมุนตามที่เห็นอยู่แล้ว จุดเริ่มมุมบนซ้ายเหมือนกัน) */
export const boxToCanvas = (b: PlacedBox, cw: number, ch: number) => ({ x: (b.x / 100) * cw, y: (b.y / 100) * ch, w: (b.w / 100) * cw, h: (b.h / 100) * ch });

/** วางรูปสัดส่วน imgW:imgH ในกรอบแบบไม่ยืด อยู่กลาง (เหมือน object-fit: contain ในภาพตัวอย่าง) */
export function fitContain(imgW: number, imgH: number, r: { x: number; y: number; w: number; h: number }) {
  const s = Math.min(r.w / imgW, r.h / imgH);
  const w = imgW * s;
  const h = imgH * s;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

/** "วางทุกหน้า ตำแหน่งเดียวกัน" — ทุกกล่องคัดลอกไปทุกหน้า (กล่องซ้ำตำแหน่งเดิมจากหลายหน้ารวมเป็นชุดเดียว) */
export function replicateToPages(boxes: readonly PlacedBox[], pageCount: number): PlacedBox[] {
  const seen = new Set<string>();
  const uniq = boxes.filter((b) => { const k = `${b.x}|${b.y}|${b.w}|${b.h}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return Array.from({ length: pageCount }, (_, page) => uniq.map((b) => ({ ...b, page }))).flat();
}
