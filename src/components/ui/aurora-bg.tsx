"use client";

/**
 * พื้นหลังสไตล์ "Aurora พรีเมียม" — เนียนหรูแบบ Apple/Linear
 * เน้นความสงบ: aurora ไล่สีนุ่ม drift ช้าๆ + mesh gradient ชั้นล่าง + grain + vignette
 * ไม่มี particle/grid/scan line (คนละแนวกับ FuturisticBackground)
 * CSS ล้วน · pointer-events-none · เคารพ prefers-reduced-motion (ปิดจาก globals.css)
 */
export function AuroraBackground({ className = "" }: { className?: string }) {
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
