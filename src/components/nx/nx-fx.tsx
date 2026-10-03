"use client";

import { useEffect } from "react";

/**
 * สปอตไลต์ตามเมาส์ของการ์ดในธีม nx (.nx-card) — ตั้งค่า --mx/--my ให้ CSS ใน styles/nx-theme.css วาดแสงเอง
 * ฟัง pointermove ที่ document ครั้งเดียว (event delegation) ไม่ผูกทีละการ์ด · ไม่ทำงานบนอุปกรณ์ที่ไม่มีเมาส์
 * หรือเมื่อผู้ใช้ตั้งลดการเคลื่อนไหว · วางไว้ในหน้าที่ใช้ธีม nx หน้าละ 1 ตัว
 */
export function NxFx() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    function onMove(e: PointerEvent) {
      const card = (e.target as Element | null)?.closest?.(".nx-card") as HTMLElement | null;
      if (!card) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    }
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => { document.removeEventListener("pointermove", onMove); cancelAnimationFrame(raf); };
  }, []);
  return null;
}
