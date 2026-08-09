"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, RotateCw, ZoomIn, ZoomOut, Maximize2, Tag, TagsIcon, Play, Pause } from "lucide-react";
import { BUILDING, OUTLINE, ROOM_ACCENT, type Room } from "./floor-config";
import { styleOf, nameOf, subOf, STATUS_TH } from "./floor-shared";
import type { PlacementDTO } from "./page";

/**
 * แปลนชั้นแบบ 3D isometric wireframe (สไตล์ "HELLO HOME")
 * ฉายพิกัดเมตรของ floor-config เป็น 2.5D — ผนังห้องยกสูงโปร่งแสง + หมุดอุปกรณ์ + ป้ายชื่อ/IP
 * หมุนได้ (ลากซ้าย/ขวา = yaw) · ซูมได้ (ล้อ/ปุ่ม) · ดูอย่างเดียว (คลิกหมุด = เลือก)
 */

const S = 26;                 // px ต่อเมตร (แนวนอน)
const COS = Math.cos(Math.PI / 6); // 30°
const SIN = 0.5;
const ZS = S * 0.55;          // px ต่อเมตร (แนวสูง)
const WALL = 3;               // ความสูงผนัง (เมตร)
const MOUNT = 2.6;            // ความสูงติดตั้งอุปกรณ์ (เพดาน)
const CENTER = { x: BUILDING.w / 2, y: BUILDING.h / 2 };

type P = { x: number; y: number };
// หมุน (mx,my) รอบ center อาคารด้วย yaw (เรเดียน) แล้วฉาย isometric
function project(mx: number, my: number, z: number, yaw: number): P {
  const dx = mx - CENTER.x, dy = my - CENTER.y;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const rx = CENTER.x + dx * c - dy * s;
  const ry = CENTER.y + dx * s + dy * c;
  return { x: (rx - ry) * COS * S, y: (rx + ry) * SIN * S - z * ZS };
}
const poly = (pts: P[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
// depth สำหรับ painter's algorithm (มาก = ใกล้ผู้ชม → วาดทีหลัง)
function depthAt(mx: number, my: number, yaw: number) {
  const dx = mx - CENTER.x, dy = my - CENTER.y;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (CENTER.x + dx * c - dy * s) + (CENTER.y + dx * s + dy * c);
}

function viewBox(yaw: number, outline: [number, number][]) {
  const pts: P[] = [];
  for (const [x, y] of outline) { pts.push(project(x, y, 0, yaw)); pts.push(project(x, y, WALL, yaw)); }
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 40;
  return `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
}

// กล่อง wireframe (พื้น + ยอด + เสา + ผนังโปร่ง) จากสี่เหลี่ยมฐาน
function Box3D({ x, y, w, h, z, color, yaw, fillO = 0.05, wallO = 0.06, sw = 1.4, glow }: {
  x: number; y: number; w: number; h: number; z: number; color: string; yaw: number; fillO?: number; wallO?: number; sw?: number; glow?: string;
}) {
  const b = [project(x, y, 0, yaw), project(x + w, y, 0, yaw), project(x + w, y + h, 0, yaw), project(x, y + h, 0, yaw)];
  const t = [project(x, y, z, yaw), project(x + w, y, z, yaw), project(x + w, y + h, z, yaw), project(x, y + h, z, yaw)];
  const walls = [0, 1, 2, 3].map((i) => [b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]]);
  return (
    <g>
      {walls.map((q, i) => <polygon key={i} points={poly(q)} fill={color} fillOpacity={wallO} stroke="none" />)}
      <polygon points={poly(b)} fill={color} fillOpacity={fillO} stroke={color} strokeWidth={sw} strokeLinejoin="round" filter={glow} />
      {[0, 1, 2, 3].map((i) => <line key={i} x1={b[i].x} y1={b[i].y} x2={t[i].x} y2={t[i].y} stroke={color} strokeWidth={sw * 0.8} strokeOpacity={0.7} />)}
      <polygon points={poly(t)} fill="none" stroke={color} strokeWidth={sw} strokeOpacity={0.85} strokeLinejoin="round" filter={glow} />
    </g>
  );
}

function CtrlBtn({ children, onClick, title, active }: { children: React.ReactNode; onClick: () => void; title: string; active?: boolean }) {
  return (
    <button
      type="button" onClick={onClick} title={title} aria-label={title}
      aria-pressed={active}
      onPointerDown={(e) => e.stopPropagation()}
      className={`flex h-8 w-8 items-center justify-center rounded-md border shadow-lg backdrop-blur transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--rk-hud-accent))] ${active ? "border-[hsl(var(--rk-hud-accent)/0.4)] bg-[hsl(var(--rk-hud-accent)/0.25)] text-[hsl(var(--rk-hud-accent))]" : "border-border bg-card/80 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

// เปลือกอาคารสี่เหลี่ยมทั่วไป (พิกัด normalized 26×15 เดียวกับที่ห้อง/หมุดใช้) — สำหรับอาคารที่ไม่ใช่ 115
export const RECT_OUTLINE: [number, number][] = [
  [0, 0], [BUILDING.w, 0], [BUILDING.w, BUILDING.h], [0, BUILDING.h],
];

export function FloorSchematic3D({
  rooms,
  placements,
  selected,
  onSelect,
  outline = OUTLINE,
}: {
  rooms: Room[];
  placements: PlacementDTO[];
  selected: number | null;
  onSelect: (id: number) => void;
  /** เปลือกอาคาร (พิกัดเมตร) — 115 ใช้ผังจริง, อาคารอื่นใช้สี่เหลี่ยม (RECT_OUTLINE) */
  outline?: [number, number][];
}) {
  const [yaw, setYaw] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [showLabels, setShowLabels] = useState(true);
  const [spin, setSpin] = useState(false);
  const [reduced, setReduced] = useState(false);
  const dragRef = useRef<{ x: number; startYaw: number; moved: boolean } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const uid = "iso";

  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(m.matches);
    const h = () => setReduced(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);

  // auto-spin idle (เลือกเปิดเอง) — หยุดชั่วคราวขณะลาก, ปิดเมื่อ reduced-motion
  useEffect(() => {
    if (!spin || reduced) return;
    let raf = 0;
    const tick = () => {
      if (!dragRef.current) setYaw((y) => y + 0.004);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [spin, reduced]);

  // wheel zoom ผ่าน native listener (non-passive) เพื่อ preventDefault ได้จริง
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => Math.max(0.5, Math.min(3, z * (1 - e.deltaY * 0.0015))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    dragRef.current = { x: e.clientX, startYaw: yaw, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 3) d.moved = true;
    setYaw(d.startYaw + dx * 0.01); // ~0.57°/px
  };
  const onUp = () => { dragRef.current = null; };
  const rotate = (deg: number) => setYaw((y) => y + (deg * Math.PI) / 180);
  const reset = () => { setYaw(0); setZoom(1); };

  const vb = viewBox(yaw, outline);

  const solid = rooms.filter((r) => r.kind !== "label" && r.kind !== "open" && r.kind !== "void");
  const openAreas = rooms.filter((r) => r.kind === "open" || r.kind === "void");
  solid.sort((a, b) => depthAt(a.x + a.w / 2, a.y + a.h / 2, yaw) - depthAt(b.x + b.w / 2, b.y + b.h / 2, yaw));
  const sortedPlacements = [...placements].sort(
    (a, b) => depthAt(a.x * BUILDING.w, a.y * BUILDING.h, yaw) - depthAt(b.x * BUILDING.w, b.y * BUILDING.h, yaw)
  );

  return (
    <div
      ref={wrapRef}
      className="relative h-full w-full select-none overflow-hidden"
      style={{ cursor: dragRef.current ? "grabbing" : "grab", touchAction: "none" }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}
    >
      <style>{`.iso-marker:focus-visible{outline:2px solid hsl(var(--rk-hud-accent));outline-offset:1px;border-radius:3px}`}</style>
      {/* controls */}
      <div className="absolute right-3 top-3 z-20 flex flex-col gap-1">
        <CtrlBtn onClick={() => rotate(-30)} title="หมุนซ้าย"><RotateCcw className="h-4 w-4" /></CtrlBtn>
        <CtrlBtn onClick={() => rotate(30)} title="หมุนขวา"><RotateCw className="h-4 w-4" /></CtrlBtn>
        <CtrlBtn onClick={() => setZoom((z) => Math.min(3, z * 1.2))} title="ซูมเข้า"><ZoomIn className="h-4 w-4" /></CtrlBtn>
        <CtrlBtn onClick={() => setZoom((z) => Math.max(0.5, z * 0.83))} title="ซูมออก"><ZoomOut className="h-4 w-4" /></CtrlBtn>
        {!reduced && (
          <CtrlBtn onClick={() => setSpin((v) => !v)} title={spin ? "หยุดหมุนอัตโนมัติ" : "หมุนอัตโนมัติ"} active={spin}>
            {spin ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </CtrlBtn>
        )}
        <CtrlBtn onClick={reset} title="รีเซ็ตมุมมอง"><Maximize2 className="h-4 w-4" /></CtrlBtn>
        <CtrlBtn onClick={() => setShowLabels((v) => !v)} title={showLabels ? "ซ่อนป้ายชื่อ" : "แสดงป้ายชื่อ"} active={showLabels}>
          {showLabels ? <TagsIcon className="h-4 w-4" /> : <Tag className="h-4 w-4" />}
        </CtrlBtn>
      </div>
      <span className="pointer-events-none absolute left-3 top-3 z-20 rounded bg-background/50 px-1.5 py-0.5 text-2xs font-medium text-muted-foreground">
        {Math.round(zoom * 100)}% · ลากเพื่อหมุน
      </span>

      <div className="flex h-full w-full items-center justify-center" style={{ transform: `scale(${zoom})`, transition: dragRef.current ? "none" : "transform .15s" }}>
        <svg viewBox={vb} preserveAspectRatio="xMidYMid meet" style={{ display: "block", width: "100%", height: "100%" }}>
          <defs>
            <filter id={`g3-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.2" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <radialGradient id={`lamp-${uid}`}>
              <stop offset="0%" stopColor="hsl(var(--rk-hud-ink))" stopOpacity="0.95" />
              <stop offset="45%" stopColor="hsl(45 93% 76%)" stopOpacity="0.8" />
              <stop offset="100%" stopColor="hsl(45 93% 76%)" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* เปลือกอาคาร */}
          {(() => {
            const b = outline.map(([x, y]) => project(x, y, 0, yaw));
            const t = outline.map(([x, y]) => project(x, y, WALL, yaw));
            return (
              <g>
                {b.map((_, i) => {
                  const q = [b[i], b[(i + 1) % b.length], t[(i + 1) % b.length], t[i]];
                  return <polygon key={i} points={poly(q)} fill="hsl(var(--rk-hud-accent))" fillOpacity={0.05} stroke="none" />;
                })}
                <polygon points={poly(b)} fill="hsl(var(--rk-hud-bg))" fillOpacity={0.6} stroke="hsl(var(--rk-hud-accent))" strokeWidth={2.4} strokeLinejoin="round" filter={`url(#g3-${uid})`} />
                {b.map((_, i) => <line key={i} x1={b[i].x} y1={b[i].y} x2={t[i].x} y2={t[i].y} stroke="hsl(var(--rk-hud-accent))" strokeWidth={1.6} strokeOpacity={0.55} />)}
                <polygon points={poly(t)} fill="none" stroke="hsl(var(--rk-hud-accent))" strokeWidth={2.2} strokeOpacity={0.8} strokeLinejoin="round" filter={`url(#g3-${uid})`} />
              </g>
            );
          })()}

          {/* พื้นที่เปิด */}
          {openAreas.map((r, i) => {
            const b = [project(r.x, r.y, 0, yaw), project(r.x + r.w, r.y, 0, yaw), project(r.x + r.w, r.y + r.h, 0, yaw), project(r.x, r.y + r.h, 0, yaw)];
            return <polygon key={`o${i}`} points={poly(b)} fill="hsl(var(--rk-hud-line))" fillOpacity={0.08} stroke="hsl(var(--rk-hud-line))" strokeWidth={1} strokeDasharray="5 5" />;
          })}

          {/* ห้อง (ไกล→ใกล้) */}
          {solid.map((r, i) => {
            const color = r.accent ? ROOM_ACCENT[r.accent] : "hsl(var(--rk-hud-line))";
            return <Box3D key={`r${i}`} x={r.x} y={r.y} w={r.w} h={r.h} z={WALL} color={color} yaw={yaw} sw={r.accent ? 1.8 : 1.3} glow={r.accent ? `url(#g3-${uid})` : undefined} />;
          })}

          {/* หมุด + ป้ายชื่อ/IP */}
          {sortedPlacements.map((p) => {
            const s = styleOf(p.asset.categoryCode);
            const mx = p.x * BUILDING.w, my = p.y * BUILDING.h;
            const top = project(mx, my, MOUNT, yaw);
            const floor = project(mx, my, 0, yaw);
            const isSel = selected === p.id;
            const sub = subOf(p.asset);
            const name = nameOf(p);
            return (
              <g
                key={p.id}
                className="iso-marker"
                style={{ cursor: "pointer" }}
                role="button"
                tabIndex={0}
                aria-label={`${name}${sub ? ` · ${sub}` : ""} · ${STATUS_TH[p.asset.status] ?? p.asset.status}`}
                onClick={() => { if (!dragRef.current?.moved) onSelect(p.id); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(p.id); } }}
              >
                <title>{`${name}${sub ? ` · ${sub}` : ""}`}</title>
                <line x1={floor.x} y1={floor.y} x2={top.x} y2={top.y} stroke={s.color} strokeWidth={1} strokeOpacity={0.35} strokeDasharray="2 3" />
                <circle cx={floor.x} cy={floor.y} r={3} fill={s.color} fillOpacity={0.25} />
                <circle cx={top.x} cy={top.y} r={13} fill={`url(#lamp-${uid})`} opacity={0.5} />
                <circle cx={top.x} cy={top.y} r={isSel ? 7 : 5.5} fill={s.color} stroke="hsl(var(--rk-hud-ink))" strokeWidth={isSel ? 2 : 1.2} filter={`url(#g3-${uid})`} />
                {isSel && <circle cx={top.x} cy={top.y} r={11} fill="none" stroke="hsl(var(--rk-hud-ink))" strokeWidth={1} strokeOpacity={0.8} />}
                {(showLabels || isSel) && (
                  <text
                    x={top.x} y={top.y + 15} textAnchor="middle"
                    style={{ paintOrder: "stroke", pointerEvents: "none" }}
                    stroke="hsl(var(--rk-hud-bg))" strokeWidth={3} strokeLinejoin="round"
                  >
                    <tspan x={top.x} fill="hsl(var(--rk-hud-ink))" fontSize={11} fontWeight={600}>{name}</tspan>
                    {sub && <tspan x={top.x} dy={12} fill={s.color} fontSize={9.5}>{sub}</tspan>}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
