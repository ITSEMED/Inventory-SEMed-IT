"use client";

import { useMemo } from "react";

/**
 * พื้นหลังสไตล์ "Aurora พรีเมียม" — เนียนหรูแบบ Apple/Linear + ชั้น particle บางๆ ให้มิติ tech
 * aurora ไล่สีนุ่ม drift ช้าๆ + mesh gradient ชั้นล่าง + particle ลอย + grain + vignette
 * CSS ล้วน · pointer-events-none · เคารพ prefers-reduced-motion (ปิดจาก globals.css)
 */
export function AuroraBackground({
  particleDensity = 18,
  className = "",
}: {
  particleDensity?: number;
  className?: string;
}) {
  // ตำแหน่ง/ดีเลย์ particle — seed คงที่ (ไม่ใช้ Math.random ใน render)
  const particles = useMemo(
    () =>
      Array.from({ length: particleDensity }, (_, i) => {
        const rnd = ((i * 9301 + 49297) % 233280) / 233280;
        const rnd2 = ((i * 4451 + 7919) % 104729) / 104729;
        return {
          left: `${(rnd * 100).toFixed(2)}%`,
          size: 1 + rnd2 * 2,
          duration: 18 + rnd * 20,
          delay: -(rnd2 * 30),
          opacity: 0.15 + rnd2 * 0.3,
        };
      }),
    [particleDensity]
  );

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {/* Mesh base — ไล่สีจางๆ เป็นฉากหลังสุด (ปรับตามธีมผ่าน hsl var) */}
      <div
        className="absolute inset-0 opacity-90"
        style={{
          background:
            "radial-gradient(60% 55% at 20% 15%, hsl(var(--primary) / 0.12), transparent 60%)," +
            "radial-gradient(55% 50% at 82% 12%, hsl(200 90% 55% / 0.10), transparent 62%)," +
            "radial-gradient(65% 60% at 75% 88%, hsl(280 80% 60% / 0.08), transparent 60%)," +
            "radial-gradient(50% 50% at 12% 90%, hsl(var(--primary) / 0.09), transparent 60%)",
        }}
      />

      {/* Aurora blobs — เบลอหนา drift ช้า นุ่ม */}
      <div className="absolute -left-[15%] top-[-10%] h-[65vh] w-[65vh] rounded-full bg-primary/25 blur-[130px] animate-aurora-drift" />
      <div
        className="absolute -right-[12%] bottom-[-8%] h-[60vh] w-[60vh] rounded-full bg-sky-500/[0.18] blur-[140px] animate-aurora-drift"
        style={{ animationDelay: "-9s" }}
      />
      <div
        className="absolute left-1/2 top-1/2 h-[55vh] w-[55vh] -translate-x-1/2 -translate-y-1/2 rounded-full bg-fuchsia-500/[0.12] blur-[150px] animate-aurora-drift"
        style={{ animationDelay: "-18s" }}
      />

      {/* Particle layer — จุดเรืองแสงลอยขึ้นช้าๆ บางๆ ให้มิติ tech (ไม่กลบ aurora) */}
      {particles.map((p, i) => (
        <span
          key={i}
          className="absolute bottom-[-4px] rounded-full bg-primary animate-particle-rise"
          style={{
            left: p.left,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            boxShadow: "0 0 6px hsl(var(--primary) / 0.7)",
          }}
        />
      ))}

      {/* Grain overlay — เนื้อฟิล์มบางๆ ลด banding ของ gradient */}
      <div className="noise-overlay absolute inset-0 opacity-[0.02] mix-blend-overlay" />

      {/* Vignette — ขอบมืดบางๆ ให้ card ตรงกลางเด่นขึ้น */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 120% at 50% 45%, transparent 55%, hsl(var(--background)) 100%)",
        }}
      />
    </div>
  );
}
