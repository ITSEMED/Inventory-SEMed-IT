import { cn } from "@/lib/utils";

/** แหล่งเดียวของโทนสีการ์ดสถิติ/action ทั้งระบบ — ห้ามสร้างตารางสีคู่ขนานที่อื่น
 *  (เคยมี 3 ตารางแยกกันสำหรับการ์ดหน้าตาเดียวกัน ค่า glow เพี้ยนกันทีละนิดจนแก้ยาก)
 *  `chip`/`glow` ใช้กับป้ายแบนเล็ก (การ์ด action), `iconWrap`/`text`/`icon`/`beam`/`glow` ใช้กับ <StatTile> */
export const STAT_TILE_ACCENTS = {
  primary: { chip: "border-primary/30 bg-primary/10 text-primary", text: "text-primary", iconWrap: "border-primary/30 bg-gradient-to-br from-primary/30 to-primary/5", icon: "text-primary", beam: "via-primary/60", glow: "hsl(var(--primary) / 0.28)" },
  sky: { chip: "border-violet/30 bg-violet/10 text-violet", text: "text-violet", iconWrap: "border-violet/25 bg-gradient-to-br from-violet/30 to-violet/5", icon: "text-violet", beam: "via-violet/60", glow: "hsl(var(--violet) / 0.24)" },
  emerald: { chip: "border-primary/30 bg-primary/10 text-primary", text: "text-primary", iconWrap: "border-primary/25 bg-gradient-to-br from-primary/30 to-primary/5", icon: "text-primary", beam: "via-primary/60", glow: "hsl(var(--primary) / 0.26)" },
  amber: { chip: "border-warm/30 bg-warm/10 text-warm", text: "text-warm", iconWrap: "border-warm/25 bg-gradient-to-br from-warm/30 to-warm/5", icon: "text-warm", beam: "via-warm/60", glow: "hsl(var(--warm) / 0.24)" },
  violet: { chip: "border-violet/30 bg-violet/10 text-violet", text: "text-violet", iconWrap: "border-violet/25 bg-gradient-to-br from-violet/30 to-violet/5", icon: "text-violet", beam: "via-violet/60", glow: "hsl(var(--violet) / 0.26)" },
  red: { chip: "border-destructive/30 bg-destructive/10 text-destructive", text: "text-destructive", iconWrap: "border-destructive/25 bg-gradient-to-br from-destructive/30 to-destructive/5", icon: "text-destructive", beam: "via-destructive/60", glow: "hsl(var(--destructive) / 0.24)" },
} as const;

export type StatTileAccent = (typeof STAT_TILE_ACCENTS)[keyof typeof STAT_TILE_ACCENTS];

/** การ์ดสถิติแบบ .surface + beam ด้านบน — ใช้ร่วมกันทุกหน้า overview (ผู้ให้บริการ, กระดานมอบหมายงาน ฯลฯ) */
export function StatTile({ label, value, sub, icon: Icon, accent }: {
  label: string; value: string; sub: string; icon: React.ComponentType<{ className?: string }>; accent: StatTileAccent;
}) {
  return (
    <div className="surface relative overflow-hidden p-5">
      <div className={cn("absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent", accent.beam)} />
      <div className="relative z-10 flex items-start justify-between">
        <div className="flex-1">
          <p className="mb-2 text-xs font-medium tracking-tight text-muted-foreground">{label}</p>
          <p className={cn("font-manrope text-3xl font-bold tabular-nums tracking-tight", accent.text)} style={{ textShadow: `0 0 22px ${accent.glow}` }}>{value}</p>
          <p className="mt-1.5 text-xs tracking-tight text-muted-foreground">{sub}</p>
        </div>
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border", accent.iconWrap)} style={{ boxShadow: `0 0 18px -4px ${accent.glow}, inset 0 1px 0 rgba(255,255,255,0.08)` }}>
          <Icon className={cn("h-[18px] w-[18px]", accent.icon)} />
        </div>
      </div>
    </div>
  );
}
