"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * mount children เมื่อกล่องนี้ "เคยโผล่จริง" (display ไม่ใช่ none) แล้วคงไว้ตลอด
 *
 * ใช้ครอบกราฟ Recharts ที่อยู่ในแท็บที่ซ่อนอยู่ — แท็บเรนเดอร์ทุกอันพร้อมกันแล้วสลับ `hidden` ถ้า mount กราฟตอน
 * display:none ResponsiveContainer จะวัดความกว้างได้ 0px แล้วกราฟว่างตอนเปิดแท็บครั้งแรก
 * (ต้นแบบ: useMountedOnceVisible ใน asset-repair-history-tab.tsx)
 */
export function VisibleOnce({ children, className, skeletonClassName = "h-64" }: { children: ReactNode; className?: string; skeletonClassName?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (visible || !ref.current) return;
    const el = ref.current;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  return (
    <div ref={ref} className={className}>
      {visible ? children : <div className={`${skeletonClassName} w-full animate-pulse rounded-xl bg-muted/30`} />}
    </div>
  );
}
