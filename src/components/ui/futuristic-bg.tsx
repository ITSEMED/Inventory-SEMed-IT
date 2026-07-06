"use client";

import { useMemo } from "react";

/**
 * เอฟเฟกต์พื้นหลังล้ำๆ เคลื่อนไหวต่อเนื่อง (particle ลอย + aurora + grid pan + scan line)
 * ใช้ CSS animation ล้วน — เบา ไม่กิน CPU มาก และ pointer-events-none
 */
export function FuturisticBackground({
  density = 26,
  className = "",
}: {
  density?: number;
  className?: string;
}) {
  // ตำแหน่ง/ดีเลย์ของ particle — คำนวณครั้งเดียว (ไม่ใช้ Math.random ใน render loop)
  const particles = useMemo(
    () =>
      Array.from({ length: density }, (_, i) => {
        const seed = (i * 9301 + 49297) % 233280;
        const rnd = seed / 233280;
        const rnd2 = ((i * 4451 + 7919) % 104729) / 104729;
        return {
          left: `${(rnd * 100).toFixed(2)}%`,
          size: 1.5 + rnd2 * 3,
          duration: 12 + rnd * 16,
          delay: -(rnd2 * 24),
          opacity: 0.25 + rnd2 * 0.5,
        };
      }),
    [density]
  );

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      {/* Panning grid */}
      <div className="absolute inset-0 grid-bg animate-grid-pan opacity-60" />

      {/* Aurora blobs */}
      <div className="absolute -left-1/4 top-0 h-[60vh] w-[60vh] rounded-full bg-primary/20 blur-[120px] animate-aurora" />
      <div className="absolute -right-1/4 bottom-0 h-[55vh] w-[55vh] rounded-full bg-fuchsia-500/15 blur-[120px] animate-aurora" style={{ animationDelay: "-6s" }} />
      <div className="absolute left-1/3 top-1/2 h-[45vh] w-[45vh] rounded-full bg-sky-500/10 blur-[110px] animate-aurora" style={{ animationDelay: "-11s" }} />

      {/* Rotating conic ring */}
      <div
        className="absolute left-1/2 top-1/2 h-[140vmax] w-[140vmax] -translate-x-1/2 -translate-y-1/2 animate-spin-slow opacity-[0.07]"
        style={{ background: "conic-gradient(from 0deg, transparent 0deg, hsl(var(--primary)) 30deg, transparent 60deg, transparent 180deg, hsl(var(--primary)) 210deg, transparent 240deg)" }}
      />

      {/* Rising particles */}
      {particles.map((p, i) => (
        <span
          key={i}
          className="absolute bottom-[-6px] rounded-full bg-primary animate-particle-rise"
          style={{
            left: p.left,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            boxShadow: "0 0 8px hsl(var(--primary) / 0.8)",
          }}
        />
      ))}

      {/* Scan line sweep */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent animate-scan-line" />
    </div>
  );
}
