"use client";

import { useMemo, useState, useRef, useEffect, useTransition, useCallback } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Layers, ArrowLeft, Pencil, Check, Trash2, X, Search,
  Tag, MapPin, Plus, ZoomIn, ZoomOut, Maximize2, Type as TypeIcon, List, Box, Square,
} from "lucide-react";
import { FuturisticBackground } from "@/components/ui/futuristic-bg";
import { HudPanel } from "@/components/network/hud-panel";
import { addPlacement, movePlacement, removePlacement, renameRoom } from "@/lib/actions/floorplan";
import { FloorSchematic } from "./floor-schematic";
import { FloorSchematic3D, RECT_OUTLINE } from "./floor-schematic-3d";
import { CAT, styleOf, nameOf, subOf, STATUS_TH } from "./floor-shared";
import { BUILDING } from "./floor-config";
import type { FloorDTO, PlaceAsset, PlacementDTO } from "./page";

const ASPECT = BUILDING.w / BUILDING.h;
const BOARD_W = 1040;
const BOARD_H = Math.round(BOARD_W / ASPECT);
const ZMIN = 0.3, ZMAX = 4;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

export function FloorPlanViewer({
  floors: propFloors,
  pickable,
  canEdit,
  buildingCode,
}: {
  floors: FloorDTO[];
  buildingCode?: string;
  pickable: PlaceAsset[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [floors, setFloors] = useState(propFloors);
  useEffect(() => setFloors(propFloors), [propFloors]);

  const [mode, setMode] = useState<"stack" | "focus">("stack");
  const [exploded, setExploded] = useState(false); // มุมมอง 3 มิติแบบกางออก
  const [render3d, setRender3d] = useState(false);  // มุมมองแปลนรายชั้นแบบ 3D isometric
  const [focusId, setFocusId] = useState<number | null>(propFloors[0]?.id ?? null);
  const [selected, setSelected] = useState<number | null>(null);
  const [edit, setEdit] = useState(false);
  const [roomEdit, setRoomEdit] = useState(false);
  const [editingRoom, setEditingRoom] = useState<{ index: number; value: string } | null>(null);
  const [pickAsset, setPickAsset] = useState<PlaceAsset | null>(null);
  const [pickQuery, setPickQuery] = useState("");

  const tempIdRef = useRef(-1);
  const focusFloor = floors.find((f) => f.id === focusId) ?? floors[0] ?? null;
  const selectedP = focusFloor?.placements.find((p) => p.id === selected) ?? null;
  const placedIds = useMemo(
    () => new Set(floors.flatMap((f) => f.placements.map((p) => p.assetId))),
    [floors]
  );

  // ── focus artboard: zoom + pan ─────────────────────────
  const viewportRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef<{ sx: number; sy: number; px: number; py: number; moved: boolean } | null>(null);
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ id: number; x: number; y: number } | null>(null);
  const movedRef = useRef(false);

  const fit = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const z = clamp((vp.clientWidth - 32) / BOARD_W, 0.4, 1.4);
    setZoom(z);
    setPan({ x: (vp.clientWidth - BOARD_W * z) / 2, y: 20 });
  }, []);

  useEffect(() => { if (mode === "focus") fit(); }, [mode, focusId, fit]);

  // wheel zoom (focus)
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || mode !== "focus") return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const cx = e.clientX - rect.left, cy = e.clientY - rect.top;
      setZoom((z) => {
        const nz = clamp(z * (1 - e.deltaY * 0.0016), ZMIN, ZMAX);
        const k = nz / z;
        setPan((p) => ({ x: cx - (cx - p.x) * k, y: cy - (cy - p.y) * k }));
        return nz;
      });
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [mode, focusId]);

  const zoomBy = (factor: number) => {
    const vp = viewportRef.current;
    const cx = (vp?.clientWidth ?? BOARD_W) / 2, cy = (vp?.clientHeight ?? BOARD_H) / 2;
    setZoom((z) => {
      const nz = clamp(z * factor, ZMIN, ZMAX);
      const k = nz / z;
      setPan((p) => ({ x: cx - (cx - p.x) * k, y: cy - (cy - p.y) * k }));
      return nz;
    });
  };

  const fractionFromEvent = (e: { clientX: number; clientY: number }) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((e.clientY - rect.top) / rect.height, 0, 1),
    };
  };

  // ── stack artboard: zoom + pan ─────────────────────────
  const stackVpRef = useRef<HTMLDivElement>(null);
  const [sZoom, setSZoom] = useState(0.85);
  const [sPan, setSPan] = useState({ x: 0, y: 0 });
  const sPanRef = useRef<{ sx: number; sy: number; px: number; py: number; moved: boolean } | null>(null);
  const sMovedRef = useRef(false);

  useEffect(() => {
    const vp = stackVpRef.current;
    if (!vp || mode !== "stack") return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setSZoom((z) => clamp(z * (1 - e.deltaY * 0.0016), 0.4, 2.2));
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [mode]);

  // ── mutations (optimistic) ─────────────────────────────
  const patchPlacements = (floorId: number, fn: (ps: PlacementDTO[]) => PlacementDTO[]) =>
    setFloors((fs) => fs.map((f) => (f.id === floorId ? { ...f, placements: fn(f.placements) } : f)));

  const doPlace = (x: number, y: number) => {
    if (!edit || !pickAsset || !focusFloor) return;
    const picked = pickAsset;
    const tempId = tempIdRef.current--;
    patchPlacements(focusFloor.id, (ps) => [...ps, { id: tempId, assetId: picked.id, x, y, label: null, asset: picked }]);
    setPickAsset(null);
    const floorId = focusFloor.id;
    startTransition(async () => {
      const res = await addPlacement(floorId, picked.id, x, y);
      if (res.success) router.refresh();
      else { patchPlacements(floorId, (ps) => ps.filter((p) => p.id !== tempId)); toast.error(res.error ?? "วางไม่สำเร็จ"); }
    });
  };

  const doDelete = (id: number) => {
    if (!focusFloor) return;
    const floorId = focusFloor.id;
    patchPlacements(floorId, (ps) => ps.filter((p) => p.id !== id));
    setSelected(null);
    startTransition(async () => {
      const res = await removePlacement(id);
      if (!res.success) toast.error(res.error ?? "ลบไม่สำเร็จ");
      router.refresh();
    });
  };

  const doMove = (id: number, x: number, y: number) => {
    if (!focusFloor) return;
    const floorId = focusFloor.id;
    patchPlacements(floorId, (ps) => ps.map((p) => (p.id === id ? { ...p, x, y } : p)));
    startTransition(async () => {
      const res = await movePlacement(id, x, y);
      if (!res.success) toast.error(res.error ?? "ย้ายไม่สำเร็จ");
      router.refresh();
    });
  };

  const doRename = (index: number, label: string) => {
    if (!focusFloor) return;
    const floorId = focusFloor.id;
    setFloors((fs) => fs.map((f) => f.id === floorId
      ? { ...f, rooms: f.rooms.map((r, i) => (i === index ? { ...r, label } : r)) } : f));
    setEditingRoom(null);
    startTransition(async () => {
      const res = await renameRoom(floorId, index, label);
      if (!res.success) toast.error(res.error ?? "แก้ชื่อไม่สำเร็จ");
      router.refresh();
    });
  };

  // ── focus viewport pointer (pan + marker drag) ─────────
  const onVpDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || dragRef.current) return;
    panRef.current = { sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y, moved: false };
    movedRef.current = false;
  };
  const onVpMove = (e: React.PointerEvent) => {
    if (dragRef.current) {
      const f = fractionFromEvent(e);
      if (f) { const nd = { id: dragRef.current.id, ...f }; dragRef.current = nd; setDrag(nd); }
      return;
    }
    const p = panRef.current;
    if (!p) return;
    const dx = e.clientX - p.sx, dy = e.clientY - p.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) p.moved = true;
    setPan({ x: p.px + dx, y: p.py + dy });
  };
  const onVpUp = () => {
    if (dragRef.current) { const d = dragRef.current; dragRef.current = null; setDrag(null); doMove(d.id, d.x, d.y); return; }
    if (panRef.current) { movedRef.current = panRef.current.moved; panRef.current = null; }
  };
  const onBoardClick = (e: React.MouseEvent) => {
    if (movedRef.current) { movedRef.current = false; return; }
    if (edit && pickAsset) { const f = fractionFromEvent(e); if (f) doPlace(f.x, f.y); }
  };

  // ── stack viewport pointer (pan) ───────────────────────
  const onSDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    sPanRef.current = { sx: e.clientX, sy: e.clientY, px: sPan.x, py: sPan.y, moved: false };
    sMovedRef.current = false;
  };
  const onSMove = (e: React.PointerEvent) => {
    const p = sPanRef.current;
    if (!p) return;
    const dx = e.clientX - p.sx, dy = e.clientY - p.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) p.moved = true;
    setSPan({ x: p.px + dx, y: p.py + dy });
  };
  const onSUp = () => { if (sPanRef.current) { sMovedRef.current = sPanRef.current.moved; sPanRef.current = null; } };

  const goFocus = (id: number) => { setFocusId(id); setSelected(null); setMode("focus"); };
  const resetStack = () => { setSZoom(0.85); setSPan({ x: 0, y: 0 }); };

  // ═══════════ STACK (3D artboard + HUD) ═══════════
  if (mode === "stack") {
    const buildingSummary = summarize(floors.flatMap((f) => f.placements));
    const buildingTotal = floors.reduce((s, f) => s + f.placements.length, 0);
    return (
      <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-[hsl(var(--rk-hud-bg))] text-foreground">
        <FuturisticBackground density={22} />

        {/* minmax(0, ...) กัน bare fr ดันล้นแนวนอน — child มี min-w-0 อยู่แล้วแต่ track เองก็ควรมีเช่นกัน (DESIGN.md §5) */}
        <div className="relative z-10 grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_280px]">
          {/* ── STAGE ── */}
          <div className="flex min-w-0 flex-col">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-[hsl(var(--rk-hud-accent)/0.3)] bg-[hsl(var(--rk-hud-accent)/0.1)] px-3 py-1 text-xs font-medium text-[hsl(var(--rk-hud-accent))]">
                <Layers className="h-3.5 w-3.5" /> โมเดล 3 มิติ · {floors.length} ชั้น · {buildingTotal} จุด
              </span>
              <div className="flex rounded-lg border border-border bg-card/50 p-0.5 text-xs">
                <button onClick={() => setExploded(false)} className={`rounded-md px-2.5 py-1 font-medium transition-colors ${!exploded ? "bg-[hsl(var(--rk-hud-accent)/0.2)] text-[hsl(var(--rk-hud-ink))]" : "text-muted-foreground hover:text-foreground"}`}>ซ้อนชั้น</button>
                <button onClick={() => setExploded(true)} className={`rounded-md px-2.5 py-1 font-medium transition-colors ${exploded ? "bg-[hsl(var(--rk-hud-accent)/0.2)] text-[hsl(var(--rk-hud-ink))]" : "text-muted-foreground hover:text-foreground"}`}>กางออก</button>
              </div>
              <span className="hidden text-xs text-muted-foreground sm:inline">คลิกชั้นเพื่อซูม · เลื่อนล้อซูม · ลากเพื่อเลื่อน</span>
            </div>

            <div
              ref={stackVpRef}
              onPointerDown={onSDown}
              onPointerMove={onSMove}
              onPointerUp={onSUp}
              onPointerLeave={onSUp}
              className="relative h-[calc(100vh-13rem)] overflow-hidden rounded-xl border border-[hsl(var(--rk-hud-accent)/0.15)]"
              style={{ cursor: sPanRef.current ? "grabbing" : "grab", touchAction: "none" }}
            >
              {/* ปุ่มซูม */}
              <div className="absolute right-4 top-4 z-20 flex flex-col gap-1">
                <ZoomBtn onClick={() => setSZoom((z) => clamp(z * 1.2, 0.4, 2.2))}><ZoomIn className="h-4 w-4" /></ZoomBtn>
                <ZoomBtn onClick={() => setSZoom((z) => clamp(z * 0.83, 0.4, 2.2))}><ZoomOut className="h-4 w-4" /></ZoomBtn>
                <ZoomBtn onClick={resetStack} title="รีเซ็ต"><Maximize2 className="h-4 w-4" /></ZoomBtn>
              </div>

              <div className="flex h-full w-full items-center justify-center">
                <div style={{ transform: `translate(${sPan.x}px, ${sPan.y}px) scale(${sZoom})` }}>
                  <div style={{ perspective: "2000px" }}>
                    <div className="relative" style={{ transformStyle: "preserve-3d", transform: "rotateX(56deg) rotateZ(-45deg)" }}>
                      {floors.map((f, i) => {
                        const w = 360, h = w / ASPECT;
                        return (
                          <button
                            key={f.id}
                            onClick={() => { if (!sMovedRef.current) goFocus(f.id); }}
                            aria-label={`เปิดแปลนชั้น ${f.name} — ${f.placements.length} อุปกรณ์`}
                            className="group absolute left-1/2 top-1/2 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--rk-hud-accent))]"
                            style={{ width: w, height: h, marginLeft: -w / 2, marginTop: -h / 2, transform: `translateZ(${i * (exploded ? 230 : 122)}px)`, transformStyle: "preserve-3d", transition: "transform .4s cubic-bezier(.4,0,.2,1)" }}
                          >
                            <span className="pointer-events-none absolute inset-0 rounded-lg opacity-60 blur-lg transition-opacity group-hover:opacity-100" style={{ background: "radial-gradient(ellipse at center, rgba(34,211,238,.3), transparent 70%)" }} />
                            <span className="absolute inset-0 overflow-hidden rounded-lg border border-[hsl(var(--rk-hud-accent)/0.3)] bg-[hsl(var(--rk-hud-bg)/0.85)] shadow-[0_10px_40px_-8px_hsl(var(--rk-hud-accent)/0.45)] backdrop-blur-[1px] transition-all duration-300 group-hover:border-[hsl(var(--rk-hud-accent)/0.7)]">
                              <FloorSchematic floorNo={f.floorNo} rooms={f.rooms} variant="stack" />
                              {f.placements.map((p) => {
                                const s = styleOf(p.asset.categoryCode);
                                const sub = subOf(p.asset);
                                return <span key={p.id} className="absolute h-2 w-2 rounded-full ring-1 ring-white/40" title={`${nameOf(p)}${sub ? ` · ${sub}` : ""} · ${STATUS_TH[p.asset.status] ?? p.asset.status}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, marginLeft: -4, marginTop: -4, background: s.color, boxShadow: `0 0 8px ${s.color}` }} />;
                              })}
                            </span>
                            <span className="absolute -right-2 top-1/2 flex items-center gap-2 whitespace-nowrap rounded-md border border-[hsl(var(--rk-hud-accent)/0.3)] bg-[hsl(var(--rk-hud-bg)/0.9)] px-2.5 py-1 shadow-lg backdrop-blur" style={{ transform: "translateX(100%) translateY(-50%) rotateZ(45deg) rotateX(-56deg)" }}>
                              <span className="text-sm font-bold text-[hsl(var(--rk-hud-accent))]">{f.name.split(" · ")[0]}</span>
                              <span className="rounded bg-[hsl(var(--rk-hud-accent)/0.15)] px-1.5 py-0.5 text-xs font-semibold text-[hsl(var(--rk-hud-ink))]">{f.placements.length} จุด</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* legend (มุมล่าง) */}
              <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex flex-wrap gap-2 rounded-lg border border-white/10 bg-[hsl(var(--rk-hud-bg)/0.8)] px-2.5 py-1.5 backdrop-blur">
                {Object.entries(CAT).map(([code, s]) => (
                  <span key={code} className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}` }} />
                    {s.label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* ── SIDE HUD ── */}
          <aside className="space-y-3">
            <HudPanel title="อุปกรณ์ในอาคาร" right={<span className="font-manrope text-sm font-bold text-[hsl(var(--rk-hud-accent))]">{buildingTotal}</span>}>
              {buildingSummary.length === 0 ? (
                <p className="py-3 text-center text-xs text-muted-foreground/70">ยังไม่มีการวางอุปกรณ์</p>
              ) : (
                <div className="space-y-1.5">
                  {buildingSummary.map(({ code, count }) => {
                    const s = styleOf(code);
                    const pct = buildingTotal ? (count / buildingTotal) * 100 : 0;
                    return (
                      <div key={code} className="flex items-center gap-2 text-xs">
                        <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-white" style={{ background: s.color }}><s.Icon className="h-3 w-3" strokeWidth={2.5} /></span>
                        <span className="w-20 shrink-0 truncate text-muted-foreground">{s.label}</span>
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: s.color }} /></span>
                        <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-foreground">{count}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </HudPanel>

            <HudPanel title="รายการอุปกรณ์" icon={<List className="h-3.5 w-3.5" />} right={<span className="text-2xs text-muted-foreground/70">{buildingTotal}</span>}>
              <div className="max-h-[calc(100vh-24rem)] space-y-1 overflow-y-auto pr-1">
                {floors.flatMap((f) => f.placements.map((p) => ({ p, f }))).map(({ p, f }) => {
                  const s = styleOf(p.asset.categoryCode);
                  const sub = subOf(p.asset);
                  return (
                    <button key={p.id} onClick={() => { goFocus(f.id); setSelected(p.id); }}
                      aria-label={`ดู ${nameOf(p)} บนแปลนชั้น ${f.name}`}
                      className="flex w-full items-center gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1.5 text-left transition-colors hover:border-[hsl(var(--rk-hud-accent)/0.4)] hover:bg-[hsl(var(--rk-hud-accent)/0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--rk-hud-accent)/0.6)]">
                      <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-white" style={{ background: s.color }}><s.Icon className="h-3 w-3" strokeWidth={2.5} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-foreground">{nameOf(p)}</span>
                        <span className="block truncate text-2xs text-muted-foreground">{f.name.split(" · ")[0]} · {p.asset.assetId}{sub ? ` · ${sub}` : ""}</span>
                      </span>
                    </button>
                  );
                })}
                {buildingTotal === 0 && <p className="py-6 text-center text-xs text-muted-foreground/70">ยังไม่มีอุปกรณ์บนแปลน</p>}
              </div>
            </HudPanel>
          </aside>
        </div>
      </div>
    );
  }

  // ═══════════ FOCUS (2D artboard) ═══════════
  const filteredPick = pickable.filter((a) => {
    if (placedIds.has(a.id)) return false; // วางแล้ว = ตัดออกจากลิสต์ (1 ชิ้นวางได้ครั้งเดียว)
    const q = pickQuery.trim().toLowerCase();
    if (!q) return true;
    return [a.assetId, a.deviceName, a.brand, a.ip, a.phone, a.netLabel, a.location].some((v) => (v ?? "").toLowerCase().includes(q));
  });
  const rooms = focusFloor?.rooms ?? [];

  return (
    <div className="relative min-h-[calc(100vh-4rem)] bg-[hsl(var(--rk-hud-bg))]">
      <div className="relative z-10 p-4 md:p-6">
        {/* แถบควบคุมบน */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button onClick={() => { setMode("stack"); setEdit(false); setRoomEdit(false); setPickAsset(null); }}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-foreground/[0.06]">
            <ArrowLeft className="h-3.5 w-3.5" /> มุมมอง 3 มิติ
          </button>
          <div className="mx-1 h-5 w-px bg-border" />
          {floors.map((f) => (
            <button key={f.id} onClick={() => { setFocusId(f.id); setSelected(null); }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${f.id === focusId ? "bg-[hsl(var(--rk-hud-accent)/0.2)] text-[hsl(var(--rk-hud-ink))] ring-1 ring-[hsl(var(--rk-hud-accent)/0.5)]" : "text-muted-foreground hover:bg-card"}`}>
              {f.name.split(" · ")[0]}<span className="ml-1.5 text-2xs text-muted-foreground">{f.placements.length}</span>
            </button>
          ))}

          {/* สลับ 2D / 3D */}
          <div className="mx-1 flex rounded-md border border-border bg-card p-0.5">
            <button onClick={() => setRender3d(false)} aria-pressed={!render3d} title="แปลน 2 มิติ (แก้ไข/วางหมุดได้)"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${!render3d ? "bg-[hsl(var(--rk-hud-accent)/0.2)] text-[hsl(var(--rk-hud-ink))]" : "text-muted-foreground hover:text-foreground"}`}>
              <Square className="h-3 w-3" /> 2D
            </button>
            <button onClick={() => { setRender3d(true); setEdit(false); setRoomEdit(false); setPickAsset(null); }} aria-pressed={render3d} title="มุมมอง 3 มิติ (ดูอย่างเดียว)"
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${render3d ? "bg-[hsl(var(--rk-hud-accent)/0.2)] text-[hsl(var(--rk-hud-ink))]" : "text-muted-foreground hover:text-foreground"}`}>
              <Box className="h-3 w-3" /> 3D
            </button>
          </div>

          {canEdit && !render3d && (
            <div className="ml-auto flex items-center gap-2">
              <button onClick={() => { setRoomEdit((v) => !v); setEditingRoom(null); setEdit(false); setPickAsset(null); }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${roomEdit ? "bg-amber-500/20 text-amber-700 dark:text-amber-200 ring-1 ring-amber-400/50" : "border border-border bg-card text-foreground hover:bg-foreground/[0.06]"}`}>
                <TypeIcon className="h-3.5 w-3.5" /> แก้ชื่อห้อง
              </button>
              <button onClick={() => { setEdit((v) => !v); setRoomEdit(false); setPickAsset(null); setSelected(null); }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${edit ? "bg-blue-500/20 text-blue-700 dark:text-blue-200 ring-1 ring-blue-400/50" : "border border-border bg-card text-foreground hover:bg-foreground/[0.06]"}`}>
                {edit ? <><Check className="h-3.5 w-3.5" /> กำลังแก้ไข</> : <><Pencil className="h-3.5 w-3.5" /> วางอุปกรณ์</>}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* ── artboard ── */}
          <div className="rounded-xl border border-[hsl(var(--rk-hud-accent)/0.2)] bg-[hsl(var(--rk-hud-bg))] p-3 shadow-[0_0_50px_-20px_hsl(var(--rk-hud-accent)/0.5)]">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-sm font-semibold text-[hsl(var(--rk-hud-ink))]">{focusFloor?.name}</span>
              <span className="text-xs text-muted-foreground">
                {render3d ? "มุมมอง 3 มิติ · คลิกหมุดเพื่อดูรายละเอียด" : roomEdit ? "คลิกที่ห้องเพื่อแก้ชื่อ" : edit ? (pickAsset ? "คลิกบนแปลนเพื่อวาง" : "เลือกอุปกรณ์ · ลากหมุดเพื่อย้าย") : "เลื่อนล้อซูม · ลากเพื่อเลื่อน"}
              </span>
            </div>

            <div
              ref={viewportRef}
              onPointerDown={onVpDown} onPointerMove={onVpMove} onPointerUp={onVpUp} onPointerLeave={onVpUp}
              className="relative h-[64vh] overflow-hidden rounded-lg border border-border bg-[hsl(var(--rk-hud-bg))]"
              style={{ cursor: panRef.current ? "grabbing" : "default", touchAction: "none" }}
            >
              {render3d ? (
                <div className="absolute inset-0 p-3">
                  <FloorSchematic3D rooms={rooms} placements={focusFloor?.placements ?? []} selected={selected} onSelect={(id) => setSelected(id)} outline={buildingCode && buildingCode !== "115" ? RECT_OUTLINE : undefined} />
                </div>
              ) : (
              <>
              <div className="absolute right-3 top-3 z-20 flex flex-col gap-1">
                <ZoomBtn onClick={() => zoomBy(1.25)}><ZoomIn className="h-4 w-4" /></ZoomBtn>
                <ZoomBtn onClick={() => zoomBy(0.8)}><ZoomOut className="h-4 w-4" /></ZoomBtn>
                <ZoomBtn onClick={fit} title="พอดีจอ"><Maximize2 className="h-4 w-4" /></ZoomBtn>
              </div>
              <span className="pointer-events-none absolute left-3 top-3 z-20 rounded bg-black/50 px-1.5 py-0.5 text-2xs font-medium text-muted-foreground">{Math.round(zoom * 100)}%</span>

              <div
                ref={boardRef}
                onClick={onBoardClick}
                className="absolute left-0 top-0 origin-top-left"
                style={{ width: BOARD_W, height: BOARD_H, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, cursor: edit && pickAsset ? "crosshair" : panRef.current ? "grabbing" : "grab" }}
              >
                {focusFloor && <FloorSchematic floorNo={focusFloor.floorNo} rooms={rooms} variant="flat" />}
                <span className="pointer-events-none absolute inset-x-0 top-0 h-px animate-[scan_5s_linear_infinite] bg-[hsl(var(--rk-hud-accent)/0.4)] shadow-[0_0_12px_2px_rgba(34,211,238,.5)]" />

                {/* room hotspots (แก้ชื่อห้อง) */}
                {roomEdit && rooms.map((r, i) => r.kind === "label" ? null : (
                  <button
                    key={i}
                    onClick={(e) => { e.stopPropagation(); setEditingRoom({ index: i, value: r.label }); }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute rounded border border-dashed border-amber-400/50 bg-amber-400/5 hover:bg-amber-400/15"
                    style={{ left: `${(r.x / BUILDING.w) * 100}%`, top: `${(r.y / BUILDING.h) * 100}%`, width: `${(r.w / BUILDING.w) * 100}%`, height: `${(r.h / BUILDING.h) * 100}%` }}
                    title={`แก้ชื่อ: ${r.label}`}
                  />
                ))}

                {/* markers */}
                {focusFloor?.placements.map((p) => {
                  const s = styleOf(p.asset.categoryCode);
                  const Icon = s.Icon;
                  const isDragging = drag?.id === p.id;
                  const px = isDragging ? drag!.x : p.x;
                  const py = isDragging ? drag!.y : p.y;
                  const isSel = selected === p.id;
                  const name = nameOf(p);
                  const sub = subOf(p.asset);
                  return (
                    <div key={p.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${px * 100}%`, top: `${py * 100}%`, zIndex: isSel ? 15 : 10 }}>
                      <button
                        onClick={(e) => { e.stopPropagation(); if (!drag) setSelected(isSel ? null : p.id); }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (edit && !pickAsset) { dragRef.current = { id: p.id, x: p.x, y: p.y }; setDrag({ id: p.id, x: p.x, y: p.y }); }
                        }}
                        className="group relative block"
                        style={{ cursor: edit && !pickAsset ? "grab" : "pointer" }}
                        title={name}
                      >
                        <span className="absolute inset-0 -m-1.5 animate-ping rounded-full opacity-30" style={{ background: s.color }} />
                        <span className={`relative flex h-6 w-6 items-center justify-center rounded-full border-2 text-white shadow transition-transform group-hover:scale-110 ${isSel ? "scale-110 ring-2 ring-white" : ""}`}
                          style={{ background: s.color, borderColor: "rgba(255,255,255,.75)", boxShadow: `0 0 10px ${s.color}` }}>
                          <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </span>
                      </button>
                      {edit && (
                        <button
                          onClick={(e) => { e.stopPropagation(); doDelete(p.id); }}
                          onPointerDown={(e) => e.stopPropagation()}
                          className="absolute -right-2 -top-2 z-20 flex h-4 w-4 items-center justify-center rounded-full border border-white/70 bg-red-500 text-white shadow-lg transition-colors hover:bg-red-600"
                          title="ลบหมุดนี้"
                        >
                          <X className="h-2.5 w-2.5" strokeWidth={3} />
                        </button>
                      )}
                      <span className="pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded border border-white/10 bg-black/75 px-1.5 py-0.5 text-center leading-tight backdrop-blur-sm" style={{ zIndex: 16 }}>
                        <span className="block max-w-[150px] truncate text-2xs font-semibold text-white">{name}</span>
                        {sub && <span className="block max-w-[150px] truncate font-mono text-2xs" style={{ color: s.color }}>{sub}</span>}
                      </span>
                    </div>
                  );
                })}

                {/* inline rename input */}
                {editingRoom && rooms[editingRoom.index] && (
                  <div
                    className="absolute z-30 -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${((rooms[editingRoom.index].x + rooms[editingRoom.index].w / 2) / BUILDING.w) * 100}%`, top: `${((rooms[editingRoom.index].y + rooms[editingRoom.index].h / 2) / BUILDING.h) * 100}%` }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      autoFocus
                      value={editingRoom.value}
                      onChange={(e) => setEditingRoom({ index: editingRoom.index, value: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") doRename(editingRoom.index, editingRoom.value); if (e.key === "Escape") setEditingRoom(null); }}
                      onBlur={() => doRename(editingRoom.index, editingRoom.value)}
                      className="w-40 rounded-md border border-amber-400/70 bg-muted px-2 py-1 text-center text-xs text-amber-900 shadow-xl outline-none dark:text-amber-100"
                      style={{ transform: `scale(${1 / zoom})` }}
                    />
                  </div>
                )}
              </div>
              </>
              )}
            </div>
          </div>

          {/* ── side panel ── */}
          <div className="space-y-3">
            {roomEdit ? (
              <div className="rounded-xl border border-amber-400/25 bg-[hsl(var(--rk-hud-bg))] p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-200"><TypeIcon className="h-4 w-4" /> แก้ชื่อห้อง</p>
                <p className="mt-1 text-xs text-muted-foreground">คลิกที่ห้องบนแปลน (กรอบเส้นประเหลือง) แล้วพิมพ์ชื่อใหม่ · Enter บันทึก · Esc ยกเลิก</p>
                <p className="mt-2 text-xs text-muted-foreground/70">{rooms.length} ห้องในชั้นนี้</p>
              </div>
            ) : edit ? (
              <div className="rounded-xl border border-blue-400/25 bg-[hsl(var(--rk-hud-bg))] p-4">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-blue-700 dark:text-blue-200"><Plus className="h-4 w-4" /> เลือกอุปกรณ์ไปวาง</p>
                <div className="relative mb-2">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/70" />
                  <input value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder="ค้นหา เลข/ชื่อ/IP..."
                    className="w-full rounded-md border border-border bg-muted/50 py-1.5 pl-8 pr-2 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-[hsl(var(--rk-hud-accent)/0.6)] focus:outline-none" />
                </div>
                <div className="max-h-[52vh] space-y-1 overflow-y-auto pr-1">
                  {filteredPick.map((a) => {
                    const s = styleOf(a.categoryCode);
                    const isPicked = pickAsset?.id === a.id;
                    return (
                      <button key={a.id} onClick={() => setPickAsset(isPicked ? null : a)}
                        className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors ${isPicked ? "border-blue-400/60 bg-blue-400/10" : "border-border bg-muted/40 hover:bg-card"}`}>
                        <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-white" style={{ background: s.color }}><s.Icon className="h-3 w-3" strokeWidth={2.5} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-foreground">{a.deviceName || (a.categoryCode === "06" ? a.phone : a.netLabel) || a.assetId}</span>
                          <span className="block truncate text-2xs text-muted-foreground">{a.assetId} · {a.brand ?? s.label}{subOf(a) ? ` · ${subOf(a)}` : ""}</span>
                        </span>
                      </button>
                    );
                  })}
                  {filteredPick.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground/70">ไม่พบอุปกรณ์ที่ยังไม่ได้วาง</p>}
                </div>
              </div>
            ) : selectedP ? (
              <DetailPanel p={selectedP} onClose={() => setSelected(null)} canEdit={canEdit} onDelete={doDelete} />
            ) : (
              <>
                {/* สรุปตามหมวด */}
                <div className="rounded-xl border border-border bg-[hsl(var(--rk-hud-bg))] p-4">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><MapPin className="h-4 w-4 text-[hsl(var(--rk-hud-accent))]" /> {focusFloor?.name}</p>
                  <div className="mt-3 space-y-1.5">
                    {summarize(focusFloor?.placements ?? []).map(({ code, count }) => {
                      const s = styleOf(code);
                      return (
                        <div key={code} className="flex items-center gap-2 text-xs">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full text-white" style={{ background: s.color }}><s.Icon className="h-3 w-3" strokeWidth={2.5} /></span>
                          <span className="flex-1 text-muted-foreground">{s.label}</span>
                          <span className="font-semibold text-foreground">{count}</span>
                        </div>
                      );
                    })}
                    {(focusFloor?.placements.length ?? 0) === 0 && (
                      <p className="py-3 text-center text-xs text-muted-foreground/70">ชั้นนี้ยังไม่มีการวางอุปกรณ์{canEdit ? " — กด “วางอุปกรณ์”" : ""}</p>
                    )}
                  </div>
                </div>

                {/* รายการอุปกรณ์แยกชิ้น (scroll) */}
                {(focusFloor?.placements.length ?? 0) > 0 && (
                  <div className="rounded-xl border border-border bg-[hsl(var(--rk-hud-bg))] p-3">
                    <p className="mb-2 flex items-center gap-1.5 px-1 text-xs font-semibold text-muted-foreground"><List className="h-3.5 w-3.5 text-[hsl(var(--rk-hud-accent))]" /> อุปกรณ์บนชั้นนี้ ({focusFloor?.placements.length})</p>
                    <div className="max-h-[40vh] space-y-1 overflow-y-auto pr-1">
                      {focusFloor?.placements.map((p) => {
                        const s = styleOf(p.asset.categoryCode);
                        const name = nameOf(p);
                        const sub = subOf(p.asset);
                        return (
                          <button key={p.id} onClick={() => setSelected(p.id)}
                            className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors ${selected === p.id ? "border-[hsl(var(--rk-hud-accent)/0.5)] bg-[hsl(var(--rk-hud-accent)/0.1)]" : "border-border bg-muted/40 hover:bg-card"}`}>
                            <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-white" style={{ background: s.color }}><s.Icon className="h-3 w-3" strokeWidth={2.5} /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium text-foreground">{name}</span>
                              <span className="block truncate text-2xs text-muted-foreground">{p.asset.assetId}{sub ? ` · ${sub}` : ""}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <style jsx global>{`
        @keyframes scan { 0% { top: 0%; opacity: 0 } 10% { opacity: 1 } 90% { opacity: 1 } 100% { top: 100%; opacity: 0 } }
      `}</style>
    </div>
  );
}

function ZoomBtn({ children, onClick, title }: { children: React.ReactNode; onClick: () => void; title?: string }) {
  return (
    <button onClick={onClick} title={title} onPointerDown={(e) => e.stopPropagation()}
      className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-muted/80 text-foreground shadow-lg backdrop-blur hover:bg-foreground/[0.06] hover:text-[hsl(var(--rk-hud-accent))]">
      {children}
    </button>
  );
}

function summarize(placements: PlacementDTO[]) {
  const m = new Map<string, number>();
  for (const p of placements) m.set(p.asset.categoryCode, (m.get(p.asset.categoryCode) ?? 0) + 1);
  return Array.from(m.entries()).map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count);
}

function DetailPanel({ p, onClose, canEdit, onDelete }: { p: PlacementDTO; onClose: () => void; canEdit: boolean; onDelete: (id: number) => void }) {
  const s = styleOf(p.asset.categoryCode);
  const a = p.asset;
  const rows: [string, string | null][] = [
    ["ประเภท", s.label],
    ["ยี่ห้อ / รุ่น", [a.brand, a.itemType].filter(Boolean).join(" ") || null],
    ...(a.categoryCode === "06" ? [["เบอร์โทร", a.phone] as [string, string | null]] : []),
    ...(a.categoryCode === "10" ? [
      ["ป้ายกำกับ", a.netLabel] as [string, string | null],
      ["สถานที่", a.location] as [string, string | null],
    ] : []),
    ["IP Address", a.ip],
    ["MAC", a.mac],
    ["แผนก", a.dept],
    ["สถานะ", STATUS_TH[a.status] ?? a.status],
  ];
  return (
    <div className="rounded-xl border-2 bg-[hsl(var(--rk-hud-bg))] p-4" style={{ borderColor: `color-mix(in srgb, ${s.color} 50%, transparent)` }}>
      <div className="flex items-start gap-2">
        <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg text-white" style={{ background: s.color, boxShadow: `0 0 14px ${s.color}` }}>
          <s.Icon className="h-5 w-5" strokeWidth={2.4} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground">{nameOf(p)}</p>
          <p className="font-mono text-xs text-[hsl(var(--rk-hud-accent))]">{a.assetId}</p>
        </div>
        <button onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>
      <dl className="mt-3 space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-2 text-xs">
            <dt className="flex-none text-muted-foreground">{k}</dt>
            <dd className="min-w-0 truncate text-right font-medium text-foreground">{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex items-center gap-2">
        <Link href={`/assets/labels?preselect=${encodeURIComponent(a.assetId)}`}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[hsl(var(--rk-hud-accent)/0.4)] bg-[hsl(var(--rk-hud-accent)/0.1)] px-2 py-1.5 text-xs font-medium text-[hsl(var(--rk-hud-ink))] hover:bg-[hsl(var(--rk-hud-accent)/0.2)]">
          <Tag className="h-3.5 w-3.5" /> พิมพ์ป้าย
        </Link>
        {canEdit && (
          <button onClick={() => onDelete(p.id)}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-red-400/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-200 hover:bg-red-500/20">
            <Trash2 className="h-3.5 w-3.5" /> ลบหมุด
          </button>
        )}
      </div>
    </div>
  );
}
