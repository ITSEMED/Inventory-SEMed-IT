import type { ReactNode } from "react";
import { HUD } from "@/lib/room-palette";

/**
 * กรอบแผง HUD สไตล์ digital-twin (มุมตัดเรืองแสง) — ใช้ซ้ำในหน้า 3D network
 * สีมาจาก --rk-hud-* ตามธีมสว่าง/มืดของแอป (ดู src/lib/room-palette.ts)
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
    <div className={`relative rounded-lg border backdrop-blur-sm ${className}`} style={{ borderColor: "hsl(var(--rk-hud-accent) / 0.25)", backgroundColor: HUD.bg }}>
      {/* corner accents */}
      <span className="pointer-events-none absolute -left-px -top-px h-3 w-3 rounded-tl-lg border-l-2 border-t-2" style={{ borderColor: "hsl(var(--rk-hud-accent) / 0.7)" }} />
      <span className="pointer-events-none absolute -right-px -top-px h-3 w-3 rounded-tr-lg border-r-2 border-t-2" style={{ borderColor: "hsl(var(--rk-hud-accent) / 0.7)" }} />
      <span className="pointer-events-none absolute -bottom-px -left-px h-3 w-3 rounded-bl-lg border-b-2 border-l-2" style={{ borderColor: "hsl(var(--rk-hud-accent) / 0.4)" }} />
      <span className="pointer-events-none absolute -bottom-px -right-px h-3 w-3 rounded-br-lg border-b-2 border-r-2" style={{ borderColor: "hsl(var(--rk-hud-accent) / 0.4)" }} />
      {title && (
        <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: "hsl(var(--rk-hud-accent) / 0.15)" }}>
          {icon && <span style={{ color: HUD.accent }}>{icon}</span>}
          <span className="text-xs font-semibold uppercase tracking-[0.15em]" style={{ color: HUD.ink }}>{title}</span>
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
  accent = "hsl(var(--rk-hud-accent))",
  sub,
}: {
  label: string;
  value: ReactNode;
  accent?: string;
  sub?: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-md border border-foreground/[0.06] bg-foreground/[0.02] px-3 py-2.5">
      {/* แถบ accent ด้านซ้าย (readout style) */}
      <span className="absolute left-0 top-0 h-full w-[3px]" style={{ background: accent, boxShadow: `0 0 8px ${accent}` }} />
      <div className="font-mono text-2xl font-bold leading-none [font-variant-numeric:tabular-nums]" style={{ color: accent }}>
        {value}
      </div>
      <div className="mt-1 font-mono text-2xs uppercase tracking-[0.18em]" style={{ color: HUD.inkDim }}>{label}</div>
      {sub && <div className="mt-0.5 font-mono text-2xs" style={{ color: HUD.inkDim }}>{sub}</div>}
    </div>
  );
}
