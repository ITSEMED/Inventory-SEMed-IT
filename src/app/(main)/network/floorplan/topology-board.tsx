"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Building2, Wifi, Network, Camera, ShieldCheck, Phone, ShieldAlert, Cloud, LayoutGrid, Activity, PieChart as PieIcon } from "lucide-react";
import { FuturisticBackground } from "@/components/ui/futuristic-bg";
import { HudPanel, StatTile } from "@/components/network/hud-panel";
import { CAT_SWATCH, cssVar } from "@/lib/room-palette";
import type { BuildingDTO } from "./page";

// lazy recharts → ตัดออกจาก initial JS ของหน้าแผนผังเครือข่าย
const ClassificationDonut = dynamic(() => import("@/components/network/classification-donut").then((m) => m.ClassificationDonut), {
  ssr: false, loading: () => <div className="h-64 w-full animate-pulse rounded-xl bg-muted/30" />,
});

const CHIP = [
  { key: "ap", label: "Access Point", short: "AP", color: cssVar(CAT_SWATCH.ap), Icon: Wifi },
  { key: "sw", label: "Switch", short: "SW", color: cssVar(CAT_SWATCH.switch), Icon: Network },
  { key: "cctv", label: "CCTV", short: "CAM", color: cssVar(CAT_SWATCH.cctv), Icon: Camera },
  { key: "acc", label: "Access Control", short: "ACC", color: cssVar(CAT_SWATCH.rack), Icon: ShieldCheck },
  { key: "phone", label: "IP Phone", short: "TEL", color: cssVar(CAT_SWATCH.ipphone), Icon: Phone },
] as const;

// สีเรืองแสงประจำอาคาร (ไล่ตามลำดับ)
const BUILDING_ACCENT = [
  cssVar(CAT_SWATCH.ap), cssVar(CAT_SWATCH.switch), cssVar(CAT_SWATCH.ipphone),
  cssVar(CAT_SWATCH.cctv), cssVar(CAT_SWATCH.rack),
];

// ตำแหน่งอาคารบนเวที (เปอร์เซ็นต์)
function nodePos(i: number, n: number) {
  const x = n <= 1 ? 50 : 18 + (i * (64 / (n - 1)));
  return { x, y: 64 };
}
const CORE = { x: 50, y: 15 };

// ── อาคาร 3D isometric แบบตึกตัน (SVG) — พื้น+ยอด+เสา+ผนังกระจกมีหน้าต่าง+เรืองแสง ──
const ICOS = Math.cos(Math.PI / 6), ISIN = 0.5;
function Building3D({ b, accent }: { b: BuildingDTO; accent: string }) {
  const floors = Math.min(Math.max(b.floors.length || 4, 3), 7);
  const FW = 7.4, FD = 4.6, STORY = 1.15, US = 15; // footprint(หน่วย) · สูง/ชั้น · px ต่อหน่วย
  const ZUS = US * 0.62;
  const Hh = floors * STORY;
  const pj = (x: number, y: number, z: number) => ({ x: (x - y) * ICOS * US, y: (x + y) * ISIN * US - z * ZUS });
  const pstr = (pts: { x: number; y: number }[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const base = [pj(0, 0, 0), pj(FW, 0, 0), pj(FW, FD, 0), pj(0, FD, 0)];
  const top = [pj(0, 0, Hh), pj(FW, 0, Hh), pj(FW, FD, Hh), pj(0, FD, Hh)];
  // ผนังหน้า 2 ด้าน (ที่หันเข้าหาผู้ชม): x=FW (B→C) และ y=FD (C→D)
  const faces: [[number, number], [number, number]][] = [[[FW, 0], [FW, FD]], [[FW, FD], [0, FD]]];

  // viewBox จาก bbox
  const all = [...base, ...top];
  const minX = Math.min(...all.map((p) => p.x)) - 8, maxX = Math.max(...all.map((p) => p.x)) + 8;
  const minY = Math.min(...all.map((p) => p.y)) - 10, maxY = Math.max(...all.map((p) => p.y)) + 10;
  const uid = `bld${b.siteId}`;

  return (
    <svg
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      style={{ display: "block", width: 150, height: (maxY - minY) / (maxX - minX) * 150, overflow: "visible" }}
      className="pointer-events-none transition-transform"
    >
      <defs>
        <filter id={`bg-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {/* เงาฐาน */}
      <polygon points={pstr(base)} fill={accent} fillOpacity={0.1} />
      {/* ผนังกระจกมีหน้าต่าง (2 หน้า) */}
      {faces.map(([a, c], fi) => {
        const b0 = pj(a[0], a[1], 0), b1 = pj(c[0], c[1], 0), t0 = pj(a[0], a[1], Hh), t1 = pj(c[0], c[1], Hh);
        const win: React.ReactNode[] = [];
        for (let s = 1; s < floors; s++) {
          const z = s * STORY;
          win.push(<line key={`h${s}`} x1={pj(a[0], a[1], z).x} y1={pj(a[0], a[1], z).y} x2={pj(c[0], c[1], z).x} y2={pj(c[0], c[1], z).y} stroke={accent} strokeWidth={0.7} strokeOpacity={0.4} />);
        }
        for (let k = 1; k < 5; k++) {
          const fx = k / 5, mx = a[0] + (c[0] - a[0]) * fx, my = a[1] + (c[1] - a[1]) * fx;
          win.push(<line key={`v${k}`} x1={pj(mx, my, 0).x} y1={pj(mx, my, 0).y} x2={pj(mx, my, Hh).x} y2={pj(mx, my, Hh).y} stroke={accent} strokeWidth={0.6} strokeOpacity={0.28} />);
        }
        return (
          <g key={fi}>
            <polygon points={pstr([b0, b1, t1, t0])} fill={accent} fillOpacity={fi === 0 ? 0.14 : 0.1} stroke={accent} strokeWidth={1.4} strokeOpacity={0.7} />
            {win}
          </g>
        );
      })}
      {/* เสา 4 มุม */}
      {base.map((_, i) => <line key={i} x1={base[i].x} y1={base[i].y} x2={top[i].x} y2={top[i].y} stroke={accent} strokeWidth={1.4} strokeOpacity={0.85} />)}
      {/* หลังคา */}
      <polygon points={pstr(top)} fill={accent} fillOpacity={0.22} stroke={accent} strokeWidth={1.8} strokeLinejoin="round" filter={`url(#bg-${uid})`} />
      {/* เส้นฐานเรืองแสง */}
      <polygon points={pstr(base)} fill="none" stroke={accent} strokeWidth={1.6} strokeOpacity={0.5} />
    </svg>
  );
}

export function TopologyBoard({ buildings, onOpen }: { buildings: BuildingDTO[]; onOpen: (siteId: number) => void }) {
  const n = buildings.length;
  const totalDevices = buildings.reduce((s, b) => s + b.counts.total, 0);
  const totalActive = buildings.reduce((s, b) => s + b.counts.active, 0);
  const withPlans = buildings.filter((b) => b.floors.length > 0).length;
  const donut = CHIP.map((c) => ({ name: c.label, value: buildings.reduce((s, b) => s + b.counts[c.key], 0), color: c.color }));

  // ปิด motion ตกแต่ง (แพ็กเก็ต/สแกน) เมื่อผู้ใช้ตั้งค่าลดการเคลื่อนไหว
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(m.matches);
    const h = () => setReduced(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);

  return (
    <div className="relative min-h-[calc(100vh-9rem)] overflow-hidden bg-[hsl(var(--rk-hud-bg))] text-foreground">
      <FuturisticBackground density={22} />

      {/* minmax(0, ...) กัน bare fr ตรงกลางดันล้นแนวนอน (DESIGN.md §5) */}
      <div className="relative z-10 grid gap-3 p-3 lg:grid-cols-[248px_minmax(0,1fr)_248px]">
        {/* ── LEFT: overview + classification ── */}
        <div className="animate-fade-in space-y-3" style={{ animationDelay: "40ms", animationFillMode: "backwards" }}>
          <HudPanel title="ภาพรวมระบบ" icon={<LayoutGrid className="h-3.5 w-3.5" />}>
            <div className="grid grid-cols-2 gap-2">
              <StatTile label="อาคาร" value={n} accent={cssVar(CAT_SWATCH.ap)} />
              <StatTile label="อุปกรณ์" value={totalDevices} accent={cssVar(CAT_SWATCH.switch)} />
              <StatTile label="ออนไลน์" value={totalActive} accent="hsl(var(--rk-led-ok))" sub={totalDevices ? `${Math.round((totalActive / totalDevices) * 100)}%` : "-"} />
              <StatTile label="มีแปลน" value={`${withPlans}/${n}`} accent={cssVar(CAT_SWATCH.ipphone)} />
            </div>
          </HudPanel>
          <HudPanel title="สัดส่วนตามชนิด" icon={<PieIcon className="h-3.5 w-3.5" />}>
            <ClassificationDonut data={donut} />
          </HudPanel>
        </div>

        {/* ── CENTER: 3D stage ── */}
        <div className="animate-fade-in relative min-h-[52vh]" style={{ animationDelay: "120ms", animationFillMode: "backwards" }}>
          <div className="mb-2 flex items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Network className="h-3.5 w-3.5" /> Network Topology 3D · {n} อาคาร · {totalDevices} อุปกรณ์
            </span>
            <span className="hidden text-xs text-muted-foreground sm:inline">วง 192.168.1.0/24 · คลิกอาคารเพื่อดูแปลน 3 มิติ</span>
          </div>

          <div className="relative h-[calc(100%-2rem)] min-h-[46vh]">
            {/* กรอบ HUD มุมตัด */}
            <span className="pointer-events-none absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-[hsl(var(--rk-hud-accent)/0.4)]" />
            <span className="pointer-events-none absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-[hsl(var(--rk-hud-accent)/0.4)]" />
            <span className="pointer-events-none absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-[hsl(var(--rk-hud-accent)/0.4)]" />
            <span className="pointer-events-none absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-[hsl(var(--rk-hud-accent)/0.4)]" />
            {/* scanline กวาดลง */}
            {!reduced && <span className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-transparent via-[hsl(var(--rk-hud-accent)/0.06)] to-transparent hud-scan" />}

            {/* พื้นตาราง perspective */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 opacity-30"
              style={{
                backgroundImage:
                  "linear-gradient(hsl(var(--rk-hud-line) / .25) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--rk-hud-line) / .25) 1px, transparent 1px)",
                backgroundSize: "40px 40px",
                transform: "perspective(500px) rotateX(60deg)",
                transformOrigin: "center bottom",
                maskImage: "linear-gradient(to top, hsl(var(--rk-hud-bg)), transparent)",
              }}
            />

            {/* เส้นเชื่อม (สายเน็ต) */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <defs>
                <linearGradient id="linkg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={cssVar(CAT_SWATCH.switch)} stopOpacity="0.9" />
                  <stop offset="100%" stopColor={cssVar(CAT_SWATCH.ap)} stopOpacity="0.55" />
                </linearGradient>
              </defs>
              {buildings.map((b, i) => {
                const p = nodePos(i, n);
                return (
                  <line key={b.siteId} x1={CORE.x} y1={CORE.y + 6} x2={p.x} y2={p.y}
                    stroke="url(#linkg)" strokeWidth={1.5} strokeDasharray="3 3"
                    vectorEffect="non-scaling-stroke" className="topo-flow" />
                );
              })}
              {/* แพ็กเก็ตวิ่งจาก core → อาคาร (ข้อมูลไหล) */}
              {!reduced && buildings.map((b, i) => {
                const p = nodePos(i, n);
                return (
                  <circle key={`pk-${b.siteId}`} r={0.8} fill="hsl(var(--rk-hud-accent))">
                    <animate attributeName="cx" values={`${CORE.x};${p.x}`} dur="2.4s" begin={`${i * 0.7}s`} repeatCount="indefinite" />
                    <animate attributeName="cy" values={`${CORE.y + 6};${p.y}`} dur="2.4s" begin={`${i * 0.7}s`} repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0;1;1;0" dur="2.4s" begin={`${i * 0.7}s`} repeatCount="indefinite" />
                  </circle>
                );
              })}
            </svg>

            {/* core node */}
            <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${CORE.x}%`, top: `${CORE.y}%` }}>
              <div className="flex flex-col items-center gap-1">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/50 bg-[hsl(var(--rk-hud-bg))] dark:shadow-[0_0_30px_-4px_hsl(var(--primary)/0.7)]">
                  <Cloud className="h-6 w-6 text-primary" />
                </div>
                <div className="rounded-md border border-primary/30 bg-[hsl(var(--rk-hud-bg)/0.9)] px-2 py-0.5 text-center backdrop-blur">
                  <p className="text-xs font-bold text-primary">Internet · Core</p>
                  <p className="flex items-center justify-center gap-1 text-2xs text-muted-foreground"><ShieldAlert className="h-2.5 w-2.5" /> FortiGate · 192.168.1.0/24</p>
                </div>
              </div>
            </div>

            {/* buildings */}
            {buildings.map((b, i) => {
              const p = nodePos(i, n);
              const accent = BUILDING_ACCENT[i % BUILDING_ACCENT.length];
              return (
                <button
                  key={b.siteId}
                  onClick={() => onOpen(b.siteId)}
                  aria-label={`เปิดแปลน 3 มิติ อาคาร ${b.name} — ${b.counts.total} อุปกรณ์`}
                  className="group absolute flex -translate-x-1/2 -translate-y-1/2 animate-fade-in flex-col items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--rk-hud-accent)/0.7)]"
                  style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${260 + i * 120}ms`, animationFillMode: "backwards" }}
                >
                  <div className="transition-transform duration-300 group-hover:-translate-y-2">
                    <Building3D b={b} accent={accent} />
                  </div>
                  <div className="-mt-1 flex items-center gap-2 rounded-lg border bg-[hsl(var(--rk-hud-bg)/0.95)] px-2.5 py-1 backdrop-blur transition-all"
                    style={{ borderColor: accent }}>
                    <Building2 className="h-3.5 w-3.5" style={{ color: accent }} />
                    <span className="text-xs font-bold" style={{ color: "hsl(var(--rk-hud-ink))" }}>{b.name}</span>
                    <span className="font-manrope text-sm font-bold tabular-nums" style={{ color: accent }}>{b.counts.total}</span>
                    <span className="text-2xs" style={{ color: "hsl(var(--rk-hud-ink-dim))" }}>{b.floors.length > 0 ? `${b.floors.length} ชั้น` : "ไม่มีแปลน"}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── RIGHT: per-building list ── */}
        <div className="animate-fade-in space-y-3" style={{ animationDelay: "200ms", animationFillMode: "backwards" }}>
          <HudPanel title="รายอาคาร" icon={<Activity className="h-3.5 w-3.5" />} right={<span className="text-2xs" style={{ color: "hsl(var(--rk-hud-ink-dim))" }}>{n}</span>}>
            <ul className="space-y-2">
              {buildings.map((b, i) => {
                const accent = BUILDING_ACCENT[i % BUILDING_ACCENT.length];
                return (
                  <li key={b.siteId}>
                    <button
                      onClick={() => onOpen(b.siteId)}
                      aria-label={`เปิดอาคาร ${b.name}`}
                      className="w-full rounded-lg border border-foreground/[0.06] bg-foreground/[0.02] p-2.5 text-left transition-colors hover:border-[hsl(var(--rk-hud-accent)/0.4)] hover:bg-[hsl(var(--rk-hud-accent)/0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--rk-hud-accent)/0.6)]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: accent, boxShadow: `0 0 8px ${accent}` }} />
                        <span className="truncate text-xs font-bold" style={{ color: "hsl(var(--rk-hud-ink))" }}>{b.name}</span>
                        <span className="ml-auto font-manrope text-sm font-bold tabular-nums" style={{ color: accent }}>{b.counts.total}</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {CHIP.map((c) => {
                          const v = b.counts[c.key];
                          if (!v) return null;
                          return (
                            <span key={c.key} className="inline-flex items-center gap-0.5 rounded bg-foreground/[0.06] px-1.5 py-0.5 text-2xs" style={{ color: c.color }}>
                              <c.Icon className="h-2.5 w-2.5" /> {v}
                            </span>
                          );
                        })}
                        {b.counts.total === 0 && <span className="text-2xs" style={{ color: "hsl(var(--rk-hud-ink-dim))" }}>— ไม่มีอุปกรณ์ —</span>}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </HudPanel>
        </div>
      </div>

      <style jsx global>{`
        .topo-flow { animation: topodash 1.2s linear infinite; }
        @keyframes topodash { to { stroke-dashoffset: -12; } }
        .hud-scan { animation: hudscan 6s ease-in-out infinite; }
        @keyframes hudscan { 0% { transform: translateY(-100%); opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { transform: translateY(640%); opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .topo-flow, .hud-scan { animation: none; } }
      `}</style>
    </div>
  );
}
