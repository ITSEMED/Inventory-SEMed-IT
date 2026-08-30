"use client";

import { useEffect } from "react";

/**
 * ไฟส่องตามเมาส์ของหน้า System Portal (แนว MagicUI "Magic Card")
 *
 * เขียนพิกัดเมาส์ลงตัวแปร `--mx` / `--my` ของซีกที่เมาส์อยู่ แล้วปล่อยให้ CSS (`.spot` ใน
 * `page.tsx`) วาด radial-gradient ตามพิกัดนั้นเอง — คอมโพเนนต์นี้จึงไม่ render อะไรเลย
 *
 * เป็น client component ตัวเดียวของหน้านี้ (ที่เหลือเป็น server component ล้วน) จงใจให้เล็กที่สุด
 * และเรียกเฉพาะเท่าที่จำเป็น:
 * - ข้ามทั้งหมดบนเครื่องจอสัมผัส (ไม่มีตัวชี้ให้ตาม) และเมื่อผู้ใช้ขอลดการเคลื่อนไหว
 * - รวบการเขียนค่าไว้ใน requestAnimationFrame เฟรมละครั้ง ไม่ใช่ทุก event ที่ยิงมา
 * - เขียนแค่ custom property ซึ่งกระทบแค่ paint ไม่ทำให้เกิด layout ใหม่
 */
export function PortalSpotlight() {
  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reduceMotion.matches) return;

    let frame = 0;
    let pending: { half: HTMLElement; x: number; y: number } | null = null;

    // เขียนทั้งบนซีก (ใช้บนจอแคบ) และบน .portal (ใช้บนจอกว้าง ที่ชั้นไฟส่องย้ายไปอยู่บนเวทีรวม)
    const portal = document.querySelector(".portal") as HTMLElement | null;
    const paint = () => {
      frame = 0;
      if (!pending) return;
      for (const el of [pending.half, portal]) {
        if (!el) continue;
        el.style.setProperty("--mx", `${pending.x}px`);
        el.style.setProperty("--my", `${pending.y}px`);
      }
    };

    const onMove = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const half = target?.closest?.(".half") as HTMLElement | null;
      if (!half) return;
      const box = half.getBoundingClientRect();
      pending = { half, x: event.clientX - box.left, y: event.clientY - box.top };
      if (!frame) frame = requestAnimationFrame(paint);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
