import type { ReactNode } from "react";

/**
 * กรอบแผง HUD สไตล์ digital-twin (มุมตัดเรืองแสง) — ใช้ซ้ำในหน้า 3D network
 * โทน dark ตายตัว (ไม่ผูก theme) ให้เข้ากับฉาก
 */
export function HudPanel({
  title,
  icon,
  right,
  children,
  className = "",
}: {
  title?: string;
  icon?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative rounded-lg border border-cyan-400/25 bg-[#0a1424]/80 backdrop-blur-sm ${className}`}>
      {/* corner accents */}
      <span className="pointer-events-none absolute -left-px -top-px h-3 w-3 rounded-tl-lg border-l-2 border-t-2 border-cyan-300/70" />
      <span className="pointer-events-none absolute -right-px -top-px h-3 w-3 rounded-tr-lg border-r-2 border-t-2 border-cyan-300/70" />
      <span className="pointer-events-none absolute -bottom-px -left-px h-3 w-3 rounded-bl-lg border-b-2 border-l-2 border-cyan-300/40" />
      <span className="pointer-events-none absolute -bottom-px -right-px h-3 w-3 rounded-br-lg border-b-2 border-r-2 border-cyan-300/40" />
      {title && (
        <div className="flex items-center gap-2 border-b border-cyan-400/15 px-3 py-2">
          {icon && <span className="text-cyan-300">{icon}</span>}
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-cyan-100/90">{title}</span>
          {right && <span className="ml-auto">{right}</span>}
        </div>
      )}
      <div className="p-3">{children}</div>
    </div>
  );
}

export function StatTile({
  label,
  value,
  accent = "#22d3ee",
  sub,
}: {
  label: string;
  value: ReactNode;
  accent?: string;
  sub?: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-md border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      {/* แถบ accent ด้านซ้าย (readout style) */}
      <span className="absolute left-0 top-0 h-full w-[3px]" style={{ background: accent, boxShadow: `0 0 8px ${accent}` }} />
      <div className="font-mono text-2xl font-bold leading-none [font-variant-numeric:tabular-nums]" style={{ color: accent }}>
        {value}
      </div>
      <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-slate-400">{label}</div>
      {sub && <div className="mt-0.5 font-mono text-[9px] text-slate-500">{sub}</div>}
    </div>
  );
}
