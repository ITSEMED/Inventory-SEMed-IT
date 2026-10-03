"use client";

import { useEffect, useRef, useState } from "react";

/**
 * ตัวเลขวิ่งไปหาค่าเป้าหมาย — ครั้งแรกนับขึ้นจาก 0 ครั้งถัดไปวิ่งจากค่าที่แสดงอยู่ (ขึ้นหรือลงก็ได้)
 * ผู้ใช้ตั้ง "ลดการเคลื่อนไหว" = ข้ามไปค่าเป้าหมายทันที
 * ค่าเริ่ม render ฝั่ง server เป็น 0 เสมอ — ที่ที่ screen reader ต้องอ่านค่าจริงให้ใส่ aria-label ด้วยค่า `to` เอง
 */
export function useCountTo(to: number, durationMs = 1100): number {
  const [v, setV] = useState(0);
  const shown = useRef(0);
  useEffect(() => {
    const from = shown.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = reduce ? 1 : Math.min(1, (t - t0) / durationMs);
      const next = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 4)));
      shown.current = next;
      setV(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, durationMs]);
  return v;
}
