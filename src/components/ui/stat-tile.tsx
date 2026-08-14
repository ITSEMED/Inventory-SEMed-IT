import { cn } from "@/lib/utils";

/** แหล่งเดียวของโทนสีการ์ดสถิติ/action ทั้งระบบ — ห้ามสร้างตารางสีคู่ขนานที่อื่น
 *  (เคยมี 3 ตารางแยกกันสำหรับการ์ดหน้าตาเดียวกัน ค่า glow เพี้ยนกันทีละนิดจนแก้ยาก)
 *  `chip`/`glow` ใช้กับป้ายแบนเล็ก (การ์ด action), `iconWrap`/`text`/`icon`/`beam`/`glow` ใช้กับ <StatTile> */
export const STAT_TILE_ACCENTS = {
  primary: { chip: "border-primary/30 bg-primary/10 text-primary", text: "text-primary", iconWrap: "border-primary/30 bg-gradient-to-br from-primary/30 to-violet-500/5", icon: "text-primary", beam: "via-primary/60", glow: "rgba(60,120,255,0.28)" },
  sky: { chip: "border-sky-500/30 bg-sky-500/10 text-sky-400", text: "text-sky-600 dark:text-sky-400", iconWrap: "border-sky-500/25 bg-gradient-to-br from-sky-500/30 to-cyan-500/5", icon: "text-sky-600 dark:text-sky-400", beam: "via-sky-500/60", glow: "rgba(14,165,233,0.24)" },
  emerald: { chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400", text: "text-emerald-600 dark:text-emerald-400", iconWrap: "border-emerald-500/25 bg-gradient-to-br from-emerald-500/30 to-teal-500/5", icon: "text-emerald-600 dark:text-emerald-400", beam: "via-emerald-500/60", glow: "rgba(16,185,129,0.26)" },
  amber: { chip: "border-amber-500/30 bg-amber-500/10 text-amber-400", text: "text-amber-600 dark:text-amber-400", iconWrap: "border-amber-500/25 bg-gradient-to-br from-amber-500/30 to-orange-500/5", icon: "text-amber-600 dark:text-amber-400", beam: "via-amber-500/60", glow: "rgba(245,158,11,0.24)" },
  violet: { chip: "border-violet-500/30 bg-violet-500/10 text-violet-400", text: "text-violet-600 dark:text-violet-400", iconWrap: "border-violet-500/25 bg-gradient-to-br from-violet-500/30 to-purple-500/5", icon: "text-violet-600 dark:text-violet-400", beam: "via-violet-500/60", glow: "rgba(139,92,246,0.26)" },
  red: { chip: "border-red-500/30 bg-red-500/10 text-red-400", text: "text-red-600 dark:text-red-400", iconWrap: "border-red-500/25 bg-gradient-to-br from-red-500/30 to-rose-500/5", icon: "text-red-600 dark:text-red-400", beam: "via-red-500/60", glow: "rgba(239,68,68,0.24)" },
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
