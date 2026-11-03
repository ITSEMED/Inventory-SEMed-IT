import type { CSSProperties } from "react";
import type { BoardEmployee } from "./types";

/** จำนวนสีสำรองประจำตัวละคร — ต้องตรงกับ [data-accent] ใน nx-performance.css (เรียงตามลำดับในทีม) */
export const ACCENT_COUNT = 6;

/**
 * สีประจำตัวของคนหนึ่งคน (--a ที่กรอบ ตัวหนังสือเน้น แถบทักษะ ปุ่มใช้)
 * สีที่เลือกเอง > สีจากคลิป → ตั้ง --a ตรง ๆ · ไม่มี → data-accent ตามลำดับในทีม (6 สีเดิม)
 * ห้ามใส่ data-accent คู่กับ style --a: กฎ [data-accent] ใน CSS เป็น !important จะทับสีจากคลิป
 */
export function accentProps(
  employee: Pick<BoardEmployee, "clipAccent" | "accentColor"> | undefined,
  index: number,
  style?: CSSProperties,
): { "data-accent"?: number; style?: CSSProperties } {
  const color = employee?.accentColor ?? employee?.clipAccent;
  if (color) return { style: { ...style, ["--a" as string]: color } };
  return { "data-accent": index % ACCENT_COUNT, style };
}
