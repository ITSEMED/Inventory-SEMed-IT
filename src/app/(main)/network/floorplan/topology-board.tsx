"use client";

import { Building2, Wifi, Network, Camera, ShieldCheck, Phone, ShieldAlert, Cloud } from "lucide-react";
import { FuturisticBackground } from "@/components/ui/futuristic-bg";
import type { BuildingDTO } from "./page";

const CHIP = [
  { key: "ap", label: "AP", color: "#22d3ee", Icon: Wifi },
  { key: "sw", label: "SW", color: "#34d399", Icon: Network },
  { key: "cctv", label: "CAM", color: "#60a5fa", Icon: Camera },
  { key: "acc", label: "ACC", color: "#fbbf24", Icon: ShieldCheck },
  { key: "phone", label: "TEL", color: "#a78bfa", Icon: Phone },
] as const;

// ตำแหน่งโหนด (เปอร์เซ็นต์ของบอร์ด)
function nodePos(i: number, n: number) {
  const x = n <= 1 ? 50 : 16 + (i * (68 / (n - 1)));
  return { x, y: 68 };
}
const CORE = { x: 50, y: 16 };

// ── ตึก 3 มิติแบบ isometric (ซ้อนชั้นเป็นหอ) ──
function Building3D({ b }: { b: BuildingDTO }) {
  const floorCount = Math.min(Math.max(b.floors.length || 4, 3), 6);
  const W = 128, D = W * 0.62, GAP = 15;
  const levels = Array.from({ length: floorCount });
  return (
    <div style={{ perspective: "900px" }} className="pointer-events-none">
      <div
        className="relative"
        style={{ width: W, height: D + floorCount * GAP + 26, transformStyle: "preserve-3d" }}
      >
        <div
          className="absolute left-1/2 top-8"
          style={{ transformStyle: "preserve-3d", transform: "translateX(-50%) rotateX(58deg) rotateZ(-45deg)" }}
        >
          {/* เงาฐาน */}
          <span
            className="absolute rounded-lg bg-cyan-400/10 blur-md"
            style={{ width: W, height: D, marginLeft: -W / 2, marginTop: -D / 2 }}
          />
          {levels.map((_, i) => (
            <span
              key={i}
              className="absolute rounded-md border border-cyan-300/40 bg-gradient-to-br from-[#0e2036] to-[#0a1626] shadow-[0_0_18px_-4px_rgba(34,211,238,.6)]"
              style={{
                width: W, height: D, marginLeft: -W / 2, marginTop: -D / 2,
                transform: `translateZ(${i * GAP}px)`,
                borderColor: i === floorCount - 1 ? "rgba(34,211,238,.7)" : "rgba(34,211,238,.28)",
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function TopologyBoard({ buildings, onOpen }: { buildings: BuildingDTO[]; onOpen: (siteId: number) => void }) {
  const n = buildings.length;
  const totalDevices = buildings.reduce((s, b) => s + b.counts.total, 0);

  return (
    <div className="relative min-h-[calc(100vh-7rem)] overflow-hidden bg-[#070b16]">
      <FuturisticBackground density={24} />

      <div className="relative z-10 flex items-center gap-3 px-6 pt-5">
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-200">
          <Network className="h-3.5 w-3.5" /> Network Topology 3D · {n} อาคาร · {totalDevices} อุปกรณ์
        </span>
        <span className="hidden text-xs text-slate-400 sm:inline">วง 192.168.1.0/24 เดียวกัน · คลิกอาคารเพื่อดูแปลน 3 มิติ</span>
      </div>

      {/* board */}
      <div className="relative z-10 mx-auto mt-2 h-[calc(100vh-12rem)] w-full max-w-6xl">
        {/* พื้นตาราง perspective */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 opacity-30"
          style={{
            backgroundImage:
              "linear-gradient(rgba(34,211,238,.25) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,.25) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
            transform: "perspective(500px) rotateX(60deg)",
            transformOrigin: "center bottom",
            maskImage: "linear-gradient(to top, #000, transparent)",
          }}
        />

        {/* เส้นเชื่อม (สายเน็ต) */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id="linkg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.6" />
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
          {buildings.map((b, i) => {
            if (i === 0) return null;
            const a = nodePos(i - 1, n), c = nodePos(i, n);
            return <line key={`bb-${b.siteId}`} x1={a.x} y1={a.y} x2={c.x} y2={c.y} stroke="#1e3a4a" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>

        {/* core node (Firewall / Internet) */}
        <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${CORE.x}%`, top: `${CORE.y}%` }}>
          <div className="flex flex-col items-center gap-1">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/50 bg-[#0b1a1a] shadow-[0_0_30px_-4px_rgba(52,211,153,.7)]">
              <Cloud className="h-7 w-7 text-emerald-300" />
            </div>
            <div className="rounded-md border border-emerald-400/30 bg-[#0b1220]/90 px-2 py-0.5 text-center backdrop-blur">
              <p className="text-[11px] font-bold text-emerald-200">Internet · Core</p>
              <p className="flex items-center justify-center gap-1 text-[9px] text-slate-400"><ShieldAlert className="h-2.5 w-2.5" /> FortiGate · 192.168.1.0/24</p>
            </div>
          </div>
        </div>

        {/* building nodes (ตึก 3 มิติ + การ์ดข้อมูล) */}
        {buildings.map((b, i) => {
          const p = nodePos(i, n);
          return (
            <button
              key={b.siteId}
              onClick={() => onOpen(b.siteId)}
              className="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
            >
              <div className="transition-transform duration-300 group-hover:-translate-y-1.5">
                <Building3D b={b} />
              </div>
              <div className="-mt-1 w-52 rounded-2xl border border-cyan-400/30 bg-[#0b1424]/95 p-3 shadow-[0_0_40px_-10px_rgba(34,211,238,.5)] backdrop-blur transition-all group-hover:border-cyan-300/70 group-hover:shadow-[0_0_50px_-6px_rgba(34,211,238,.85)]">
                <div className="flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-400/10">
                    <Building2 className="h-5 w-5 text-cyan-300" />
                  </div>
                  <div className="min-w-0 text-left">
                    <p className="truncate text-sm font-bold text-slate-100">{b.name}</p>
                    <p className="text-[10px] text-slate-400">{b.floors.length > 0 ? `${b.floors.length} ชั้น · มีแปลน` : "ยังไม่มีแปลน"}</p>
                  </div>
                  <span className="ml-auto text-right">
                    <span className="block font-manrope text-lg font-bold leading-none text-cyan-200">{b.counts.total}</span>
                    <span className="text-[9px] text-slate-500">อุปกรณ์</span>
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {CHIP.map((c) => {
                    const v = b.counts[c.key];
                    if (!v) return null;
                    return (
                      <span key={c.key} className="inline-flex items-center gap-0.5 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px]" style={{ color: c.color }}>
                        <c.Icon className="h-2.5 w-2.5" /> {v}
                      </span>
                    );
                  })}
                  {b.counts.total === 0 && <span className="text-[10px] text-slate-600">— ไม่มีข้อมูลอุปกรณ์ —</span>}
                </div>
                <p className="mt-2 text-center text-[10px] font-medium text-cyan-400/80 opacity-0 transition-opacity group-hover:opacity-100">คลิกดูแปลน 3 มิติ →</p>
              </div>
            </button>
          );
        })}
      </div>

      <style jsx global>{`
        .topo-flow { animation: topodash 1.2s linear infinite; }
        @keyframes topodash { to { stroke-dashoffset: -12; } }
      `}</style>
    </div>
  );
}
