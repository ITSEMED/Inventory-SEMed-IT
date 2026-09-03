"use client";

import { useConfirm, usePrompt } from "@/components/ui/use-confirm";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  createFloor, updateFloor, deleteFloor,
  createRoom, updateRoom, deleteRoom, updateBuildingShape, createBuilding, seedFloorRoomsFromConfig,
} from "@/lib/actions/floorplan";
import { ROOM_ACCENT, ROOM_KIND_OPTIONS, ROOM_ACCENT_OPTIONS, roomsForFloor, BUILDING } from "./floor-config";
import { SHAPES } from "@/components/network/campus-3d/building-presets";
import { Select } from "@/components/ui/select";
import type { BuildingDTO, RoomRow } from "./page";
import { Plus, Trash2, Pencil, Check, Building2, Ruler, MousePointer2, X } from "lucide-react";

const KINDS = ROOM_KIND_OPTIONS;
// เติมสีสำหรับพรีวิว swatch ในตัวแก้ผัง — ค่า label/value มาจาก floor-config.ts ที่เดียว (room-manager.tsx
// ในหน้า Settings ก็ใช้ ROOM_ACCENT_OPTIONS ชุดเดียวกันนี้ ไม่มีสี เพราะไม่ได้ทำ swatch พรีวิว)
const ACCENTS = ROOM_ACCENT_OPTIONS.map((a) => ({
  ...a,
  c: a.v ? ROOM_ACCENT[a.v] : "hsl(var(--rk-hud-line))",
}));
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const colorOf = (r: RoomRow) => (r.accent && ROOM_ACCENT[r.accent as keyof typeof ROOM_ACCENT]) || "hsl(var(--rk-hud-line))";

// จุดจับยืด/หด 8 ทิศ (ตำแหน่ง % บนกรอบห้อง + เคอร์เซอร์)
const HANDLES: { mode: string; left: string; top: string; cursor: string }[] = [
  { mode: "nw", left: "0%", top: "0%", cursor: "nwse-resize" },
  { mode: "n", left: "50%", top: "0%", cursor: "ns-resize" },
  { mode: "ne", left: "100%", top: "0%", cursor: "nesw-resize" },
  { mode: "e", left: "100%", top: "50%", cursor: "ew-resize" },
  { mode: "se", left: "100%", top: "100%", cursor: "nwse-resize" },
  { mode: "s", left: "50%", top: "100%", cursor: "ns-resize" },
  { mode: "sw", left: "0%", top: "100%", cursor: "nesw-resize" },
  { mode: "w", left: "0%", top: "50%", cursor: "ew-resize" },
];

export function FloorEditor({ buildings, onClose }: { buildings: BuildingDTO[]; onClose: () => void }) {
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [siteId, setSiteId] = useState(buildings[0]?.siteId ?? 0);
  const b = buildings.find((x) => x.siteId === siteId) ?? buildings[0] ?? null;
  const [floorId, setFloorId] = useState<number | null>(b?.floors[0]?.id ?? null);
  const floor = b?.floors.find((f) => f.id === floorId) ?? b?.floors[0] ?? null;
  const rooms = floor?.roomsRaw ?? [];

  // ผัง 2D ต้นแบบ (จาก floor-config) — โชว์เป็น preview จางๆ เมื่อชั้นยังว่าง เพื่อไม่ให้แคนวาสว่างเปล่า
  const showPreview = !!floor && rooms.length === 0 && b?.code === "115";
  const previewRooms = showPreview && floor
    ? roomsForFloor(floor.floorNo).map((r) => ({
        x: r.x / BUILDING.w, y: r.y / BUILDING.h, w: r.w / BUILDING.w, h: r.h / BUILDING.h,
        label: r.label, color: (r.accent && ROOM_ACCENT[r.accent]) || "hsl(var(--rk-hud-line))",
      }))
    : [];

  const [selRoom, setSelRoom] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const editRef = useRef<{ id: number; mode: string; start: { x: number; y: number }; rect: { x: number; y: number; w: number; h: number } } | null>(null);
  const [editDraft, setEditDraft] = useState<{ id: number; x: number; y: number; w: number; h: number } | null>(null);

  const aspect = b ? (b.buildingW || 26) / (b.buildingH || 15) : 26 / 15;

  const refresh = () => router.refresh();
  const run = (fn: () => Promise<{ success: boolean; error?: string }>, okMsg?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.success) toast.error(r.error ?? "เกิดข้อผิดพลาด");
      else { if (okMsg) toast.success(okMsg); refresh(); }
    });

  const frac = (e: React.PointerEvent) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clamp01((e.clientX - rect.left) / rect.width), y: clamp01((e.clientY - rect.top) / rect.height) };
  };

  function onDown(e: React.PointerEvent) {
    if (!floor) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    startRef.current = frac(e);
    setDraft({ ...startRef.current, w: 0, h: 0 });
    setSelRoom(null);
  }
  function onMove(e: React.PointerEvent) {
    if (!startRef.current) return;
    const p = frac(e);
    const s = startRef.current;
    setDraft({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  }
  function onUp() {
    const d = draft;
    startRef.current = null;
    setDraft(null);
    if (!floor || !d || d.w < 0.02 || d.h < 0.02) return;
    run(() => createRoom(floor.id, { x: d.x, y: d.y, w: d.w, h: d.h, label: "ห้องใหม่", kind: "room" }), "วาดห้องแล้ว");
  }

  // ── ย้าย/ยืด/หด ห้องที่วาดแล้ว ──
  function editDown(e: React.PointerEvent, r: RoomRow, mode: string) {
    e.stopPropagation();
    setSelRoom(r.id);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    editRef.current = { id: r.id, mode, start: frac(e), rect: { x: r.x, y: r.y, w: r.w, h: r.h } };
    setEditDraft({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h });
  }
  function editMove(e: React.PointerEvent) {
    const ed = editRef.current;
    if (!ed) return;
    const p = frac(e);
    const dx = p.x - ed.start.x, dy = p.y - ed.start.y;
    const R = ed.rect;
    let x: number, y: number, w: number, h: number;
    if (ed.mode === "move") {
      w = R.w; h = R.h;
      x = clamp01(Math.min(R.x + dx, 1 - w));
      y = clamp01(Math.min(R.y + dy, 1 - h));
    } else {
      let x1 = R.x, y1 = R.y, x2 = R.x + R.w, y2 = R.y + R.h;
      if (ed.mode.includes("w")) x1 = clamp01(R.x + dx);
      if (ed.mode.includes("e")) x2 = clamp01(R.x + R.w + dx);
      if (ed.mode.includes("n")) y1 = clamp01(R.y + dy);
      if (ed.mode.includes("s")) y2 = clamp01(R.y + R.h + dy);
      x = Math.min(x1, x2); y = Math.min(y1, y2);
      w = Math.max(0.02, Math.abs(x2 - x1)); h = Math.max(0.02, Math.abs(y2 - y1));
    }
    setEditDraft({ id: ed.id, x, y, w, h });
  }
  function editUp() {
    const ed = editRef.current;
    const d = editDraft;
    editRef.current = null;
    if (ed && d && d.id === ed.id) {
      const R = ed.rect;
      const moved = Math.abs(d.x - R.x) > 0.001 || Math.abs(d.y - R.y) > 0.001 || Math.abs(d.w - R.w) > 0.001 || Math.abs(d.h - R.h) > 0.001;
      if (moved) run(() => updateRoom(ed.id, { x: d.x, y: d.y, w: d.w, h: d.h }));
    }
    setEditDraft(null);
  }

  const addFloor = () => {
    if (!b) return;
    run(() => createFloor(b.siteId), "เพิ่มชั้นแล้ว");
  };
  const renameFloorPrompt = async () => {
    if (!floor) return;
    const name = await prompt({ title: "เปลี่ยนชื่อชั้น", label: "ชื่อชั้น", defaultValue: floor.name });
    if (name != null) run(() => updateFloor(floor.id, name), "เปลี่ยนชื่อแล้ว");
  };
  const removeFloor = async () => {
    if (!floor) return;
    if (!(await confirm({ title: `ลบชั้น "${floor.name}"?`, description: "ห้องทั้งหมดในชั้นนี้จะถูกลบไปด้วย" }))) return;
    run(() => deleteFloor(floor.id), "ลบชั้นแล้ว");
    setFloorId(b?.floors.find((f) => f.id !== floor.id)?.id ?? null);
  };

  const doCreateBuilding = (data: { code: string; name: string; shape: string; defaultFloors: number }) =>
    start(async () => {
      const r = await createBuilding(data);
      if (!r.success) { toast.error(r.error ?? "เพิ่มอาคารไม่สำเร็จ"); return; }
      toast.success("เพิ่มอาคารแล้ว");
      setAddOpen(false);
      if (r.id) { setSiteId(r.id); setFloorId(null); }
      router.refresh();
    });

  if (!b) {
    return (
      <div className="p-10 text-center text-sm text-muted-foreground">
        ยังไม่มีอาคาร ·{" "}
        <button onClick={() => setAddOpen(true)} className="text-[hsl(var(--rk-hud-accent))] underline">เพิ่มอาคารแรก</button>{" · "}
        <button onClick={onClose} className="text-primary underline">กลับ</button>
        {addOpen && <AddBuildingDialog pending={pending} onCancel={() => setAddOpen(false)} onCreate={doCreateBuilding} />}
      </div>
    );
  }

  return (
    <>
    <div className="flex h-full flex-col bg-[hsl(var(--rk-hud-bg))]">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Pencil className="h-4 w-4 text-warm" /> โหมดแก้ไขผัง</span>
        <div className="mx-2 flex flex-wrap gap-1">
          {buildings.map((bd) => (
            <button key={bd.siteId} onClick={() => { setSiteId(bd.siteId); setFloorId(bd.floors[0]?.id ?? null); setSelRoom(null); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${bd.siteId === siteId ? "bg-[hsl(var(--rk-hud-accent)/0.15)] text-[hsl(var(--rk-hud-ink))] ring-1 ring-[hsl(var(--rk-hud-accent)/0.5)]" : "bg-card text-muted-foreground hover:bg-foreground/[0.06]"}`}>
              {bd.name}
            </button>
          ))}
          <button onClick={() => setAddOpen(true)} className="flex items-center gap-1 rounded-lg border border-dashed border-[hsl(var(--rk-hud-accent)/0.4)] px-2.5 py-1.5 text-xs font-medium text-[hsl(var(--rk-hud-accent))] hover:bg-[hsl(var(--rk-hud-accent)/0.1)]">
            <Plus className="h-3.5 w-3.5" /> เพิ่มอาคาร
          </button>
        </div>
        <button onClick={onClose} className="ml-auto flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-foreground/[0.06]">
          <Check className="h-3.5 w-3.5" /> เสร็จสิ้น
        </button>
      </div>

      {addOpen && <AddBuildingDialog pending={pending} onCancel={() => setAddOpen(false)} onCreate={doCreateBuilding} />}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: floors + building settings */}
        <div className="w-full shrink-0 space-y-4 overflow-y-auto border-b border-border p-4 lg:w-64 lg:border-b-0 lg:border-r">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ชั้น ({b.floors.length})</span>
              <button onClick={addFloor} disabled={pending} className="flex items-center gap-1 rounded-md bg-primary/15 px-2 py-1 text-xs text-primary hover:bg-primary/25 disabled:opacity-50">
                <Plus className="h-3 w-3" /> เพิ่ม
              </button>
            </div>
            <div className="space-y-1">
              {b.floors.map((f) => (
                <button key={f.id} onClick={() => { setFloorId(f.id); setSelRoom(null); }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${f.id === floorId ? "bg-[hsl(var(--rk-hud-accent)/0.15)] text-[hsl(var(--rk-hud-ink))] ring-1 ring-[hsl(var(--rk-hud-accent)/0.4)]" : "text-muted-foreground hover:bg-card"}`}>
                  <span className="min-w-0 truncate">{f.name}</span>
                  <span className="shrink-0 text-2xs text-muted-foreground">{f.roomsRaw.length} ห้อง</span>
                </button>
              ))}
              {b.floors.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีชั้น — กด “เพิ่ม”</p>}
            </div>
            {floor && (
              <div className="mt-2 flex gap-1.5">
                <button onClick={renameFloorPrompt} className="flex-1 rounded-md border border-border py-1 text-xs text-muted-foreground hover:bg-card">เปลี่ยนชื่อ</button>
                <button onClick={removeFloor} aria-label="ลบชั้นนี้" title="ลบชั้นนี้" className="rounded-md border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"><Trash2 className="h-3 w-3" /></button>
              </div>
            )}
          </div>

          <BuildingSettings key={b.siteId} b={b} onSave={(data) => run(() => updateBuildingShape(b.siteId, data), "บันทึกแล้ว")} pending={pending} />
        </div>

        {/* Center: canvas */}
        <div className="flex min-h-0 flex-1 flex-col p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><MousePointer2 className="h-3.5 w-3.5" /> ลากเมาส์บนพื้นที่เพื่อวาดห้อง · คลิกห้องเพื่อเลือก/แก้ไข</p>
          </div>
          {floor ? (
            <div className="mx-auto w-full max-w-3xl">
              {/* โต๊ะเขียนแบบ (blueprint table) */}
              <div className="relative rounded-2xl bg-[hsl(var(--rk-hud-bg))] p-3 shadow-[0_0_44px_-14px_hsl(var(--rk-hud-accent)/0.45)] ring-1 ring-[hsl(var(--rk-hud-accent)/0.2)]">
                <div className="absolute left-4 top-4 z-10 rounded-md bg-[hsl(var(--rk-hud-accent)/0.1)] px-2 py-1 font-mono text-2xs font-semibold uppercase tracking-[0.15em] text-[hsl(var(--rk-hud-accent))] ring-1 ring-[hsl(var(--rk-hud-accent)/0.3)]">
                  {b.name} · {floor.name}
                </div>
                <div ref={boardRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
                  className="relative w-full cursor-crosshair touch-none select-none overflow-hidden rounded-lg border-2 border-[hsl(var(--rk-hud-accent)/0.4)] bg-[hsl(var(--rk-hud-bg))]"
                  style={{ aspectRatio: String(aspect), backgroundImage: "linear-gradient(hsl(var(--rk-hud-line) / .08) 1px,transparent 1px),linear-gradient(90deg,hsl(var(--rk-hud-line) / .08) 1px,transparent 1px)", backgroundSize: "5% 5%" }}>
                  {/* มุมตัดเรืองแสง */}
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                    {[["2%", "2%", 1, 1], ["98%", "2%", -1, 1], ["2%", "98%", 1, -1], ["98%", "98%", -1, -1]].map(([px, py, sx, sy], i) => (
                      <g key={i} stroke="hsl(var(--rk-hud-accent))" strokeWidth="1.5" opacity="0.7">
                        <line x1={px as string} y1={py as string} x2={`calc(${px} + ${(sx as number) * 16}px)`} y2={py as string} />
                        <line x1={px as string} y1={py as string} x2={px as string} y2={`calc(${py} + ${(sy as number) * 16}px)`} />
                      </g>
                    ))}
                  </svg>
                  {/* preview ผัง 2D ต้นแบบ (read-only จางๆ) เมื่อชั้นยังไม่มีห้อง */}
                  {previewRooms.map((r, i) => (
                    <div key={`pv-${i}`} aria-hidden="true"
                      className="pointer-events-none absolute rounded-sm border border-dashed"
                      style={{
                        left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`,
                        borderColor: `color-mix(in srgb, ${r.color} 40%, transparent)`, background: `color-mix(in srgb, ${r.color} 7%, transparent)`,
                      }}>
                      <span className="absolute inset-0 flex items-center justify-center px-1 text-2xs font-medium leading-tight opacity-50" style={{ color: r.color }}>
                        {r.label}
                      </span>
                    </div>
                  ))}
                  {showPreview && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[hsl(var(--rk-hud-bg)/0.55)] backdrop-blur-[1px]">
                      <p className="text-xs font-medium text-[hsl(var(--rk-hud-ink)/0.9)]">ผังนี้มาจากแบบเดิม (2D) — นำเข้าเพื่อเริ่มแก้ไข</p>
                      <button onClick={(e) => { e.stopPropagation(); if (floor) run(() => seedFloorRoomsFromConfig(floor.id, floor.floorNo), "นำเข้าผังจากแบบเดิมแล้ว"); }}
                        disabled={pending}
                        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-violet/50 bg-violet/15 px-4 py-2 text-xs font-semibold text-violet dark:shadow-[0_0_20px_-6px_hsl(var(--violet)/0.6)] hover:bg-violet/25 disabled:opacity-50">
                        <Plus className="h-3.5 w-3.5" /> นำเข้าแปลนนี้เพื่อแก้ไข
                      </button>
                    </div>
                  )}
                  {rooms.map((r) => {
                    const c = colorOf(r);
                    const sel = r.id === selRoom;
                    const eff = editDraft?.id === r.id ? editDraft : r; // ตำแหน่ง optimistic ระหว่างลาก
                    return (
                      <div key={r.id}
                        role="button" aria-label={`ห้อง ${r.label ?? ""} — ลากเพื่อย้าย`}
                        onPointerDown={(e) => editDown(e, r, "move")}
                        onPointerMove={editMove}
                        onPointerUp={editUp}
                        className="absolute rounded-sm border text-center transition-[filter,box-shadow] duration-150 hover:brightness-125"
                        style={{
                          left: `${eff.x * 100}%`, top: `${eff.y * 100}%`, width: `${eff.w * 100}%`, height: `${eff.h * 100}%`,
                          borderColor: c, borderWidth: sel ? 2.5 : 1.5, background: `color-mix(in srgb, ${c} 12%, transparent)`,
                          boxShadow: sel ? `0 0 0 2px color-mix(in srgb, ${c} 50%, transparent), 0 0 18px -4px ${c}` : "none",
                          cursor: sel ? "move" : "pointer", touchAction: "none",
                        }}>
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center px-1 text-2xs font-medium leading-tight" style={{ color: c }}>
                          {r.label ?? ""}
                        </span>
                        {/* handle ยืด/หด (โชว์เมื่อเลือก) */}
                        {sel && HANDLES.map((hd) => (
                          <span key={hd.mode} aria-hidden="true"
                            onPointerDown={(e) => editDown(e, r, hd.mode)}
                            onPointerMove={editMove}
                            onPointerUp={editUp}
                            style={{
                              position: "absolute", width: 14, height: 14, borderRadius: 3,
                              background: c, border: "1.5px solid hsl(var(--rk-hud-bg))", boxShadow: "0 0 6px rgba(0,0,0,.5)",
                              left: hd.left, top: hd.top, transform: "translate(-50%,-50%)", cursor: hd.cursor, touchAction: "none",
                            }} />
                        ))}
                      </div>
                    );
                  })}
                  {draft && (
                    <div className="absolute rounded-sm border-2 border-dashed border-warm bg-warm/10"
                      style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }}>
                      <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-warm/90 px-1.5 py-0.5 font-mono text-2xs font-bold tabular-nums text-black">
                        {(draft.w * (b.buildingW || 26)).toFixed(1)}×{(draft.h * (b.buildingH || 15)).toFixed(1)} ม.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">เลือกหรือเพิ่มชั้นก่อน</div>
          )}
        </div>

        {/* Right: selected room editor */}
        <div className="w-full shrink-0 overflow-y-auto border-t border-border p-4 lg:w-72 lg:border-l lg:border-t-0">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">ห้องในชั้นนี้ ({rooms.length})</span>
          <div className="mt-2 space-y-2">
            {rooms.map((r) => (
              <RoomRowEditor key={r.id} r={r} selected={r.id === selRoom} onSelect={() => setSelRoom(r.id)}
                onChange={(patch) => run(() => updateRoom(r.id, patch))}
                onDelete={() => run(() => deleteRoom(r.id), "ลบห้องแล้ว")} pending={pending} />
            ))}
            {rooms.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีห้อง — ลากวาดบนผัง</p>}
          </div>
        </div>
      </div>
    </div>
    {dialog}
    {promptDialog}
    </>
  );
}

function RoomRowEditor({ r, selected, onSelect, onChange, onDelete, pending }: {
  r: RoomRow; selected: boolean; onSelect: () => void;
  onChange: (p: { label?: string; kind?: string; accent?: string; assignable?: boolean }) => void;
  onDelete: () => void; pending: boolean;
}) {
  const [label, setLabel] = useState(r.label ?? "");
  // ซิงก์ค่าเมื่อ r.label เปลี่ยนจากภายนอก (เช่น หลัง router.refresh หรือถูกเปลี่ยนชื่อที่อื่น)
  useEffect(() => { setLabel(r.label ?? ""); }, [r.label]);
  return (
    // onClick คลิกที่ไหนในแถวก็เลือกห้องได้ (เมาส์) — แต่ div ไม่ focusable เอง และมี input/select/button
    // ซ้อนอยู่ข้างในอยู่แล้ว (ทำให้ครอบทั้งแถวเป็น role="button" ไม่ได้ ซ้อน interactive element ผิดกติกา)
    // จึงให้ onFocus ของช่องแรกที่ Tab เข้าไปเลือกห้องแทน — ผู้ใช้ keyboard ได้ผลลัพธ์เดียวกันตอน Tab เข้าแถว
    <div onClick={onSelect} className={`rounded-lg border p-2 ${selected ? "border-primary/50 bg-primary/[0.06]" : "border-border bg-muted/30"}`}>
      <div className="flex items-center gap-1.5">
        <input value={label} aria-label="ชื่อห้อง" onFocus={onSelect} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== (r.label ?? "") && onChange({ label })}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-muted/40 px-2 text-xs text-foreground focus:border-primary/40 focus:outline-none" placeholder="ชื่อห้อง" />
        <button onClick={onDelete} disabled={pending} aria-label="ลบห้องนี้" title="ลบห้องนี้" className="rounded-md p-1 text-destructive hover:bg-destructive/10 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <Select value={r.kind ?? "room"} aria-label="ชนิดห้อง" onChange={(e) => onChange({ kind: e.target.value })} className="h-7 min-w-0 flex-1 rounded-md border border-border bg-muted/40 px-1 text-xs text-foreground">
          {KINDS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
        </Select>
        <Select value={r.accent ?? ""} aria-label="สีห้อง" onChange={(e) => onChange({ accent: e.target.value })} className="h-7 min-w-0 flex-1 rounded-md border border-border bg-muted/40 px-1 text-xs text-foreground">
          {ACCENTS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
        </Select>
      </div>
      <label className="mt-1.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
        <input type="checkbox" checked={r.assignable} onChange={(e) => onChange({ assignable: e.target.checked })} />
        เก็บอุปกรณ์ได้
      </label>
    </div>
  );
}

function BuildingSettings({ b, onSave, pending }: {
  b: BuildingDTO; onSave: (d: { shape?: string; buildingW?: number; buildingH?: number; campusX?: number; campusZ?: number; defaultFloors?: number }) => void; pending: boolean;
}) {
  const [shape, setShape] = useState(b.shape ?? "block");
  const [w, setW] = useState(String(b.buildingW || 26));
  const [h, setH] = useState(String(b.buildingH || 15));
  const [floors, setFloors] = useState(String(b.defaultFloors ?? (b.floors.length || 1)));
  const num = (s: string) => { const n = Number(s); return Number.isFinite(n) ? n : undefined; };
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"><Building2 className="h-3.5 w-3.5" /> รูปทรงอาคาร</span>
      <label className="mt-2 block text-xs text-muted-foreground">โมเดลตึก
        <Select value={shape} aria-label="โมเดลตึก" onChange={(e) => setShape(e.target.value)} className="mt-0.5 h-7 w-full rounded-md border border-border bg-muted/40 px-1.5 text-xs text-foreground">
          {SHAPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </Select>
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-xs text-muted-foreground">กว้าง (ม.)
          <input value={w} aria-label="ความกว้างอาคาร (เมตร)" onChange={(e) => setW(e.target.value)} type="number" className="mt-0.5 h-7 w-full rounded-md border border-border bg-muted/40 px-2 text-xs text-foreground" />
        </label>
        <label className="text-xs text-muted-foreground">ลึก (ม.)
          <input value={h} aria-label="ความลึกอาคาร (เมตร)" onChange={(e) => setH(e.target.value)} type="number" className="mt-0.5 h-7 w-full rounded-md border border-border bg-muted/40 px-2 text-xs text-foreground" />
        </label>
        <label className="col-span-2 text-xs text-muted-foreground">จำนวนชั้น (3D)
          <input value={floors} aria-label="จำนวนชั้น" onChange={(e) => setFloors(e.target.value)} type="number" className="mt-0.5 h-7 w-full rounded-md border border-border bg-muted/40 px-2 text-xs text-foreground" />
        </label>
      </div>
      <button onClick={() => onSave({ shape, buildingW: num(w), buildingH: num(h), defaultFloors: num(floors) })} disabled={pending}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-[hsl(var(--rk-hud-accent)/0.15)] py-1.5 text-xs text-[hsl(var(--rk-hud-accent))] hover:bg-[hsl(var(--rk-hud-accent)/0.25)] disabled:opacity-50">
        <Ruler className="h-3 w-3" /> บันทึกรูปทรง
      </button>
    </div>
  );
}

function AddBuildingDialog({ pending, onCancel, onCreate }: {
  pending: boolean; onCancel: () => void;
  onCreate: (d: { code: string; name: string; shape: string; defaultFloors: number }) => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [shape, setShape] = useState("block");
  const [floors, setFloors] = useState("4");
  const inCls = "mt-0.5 h-8 w-full rounded-md border border-border bg-muted/50 px-2.5 text-xs text-foreground focus:border-[hsl(var(--rk-hud-accent)/0.5)] focus:outline-none";
  return (
    <div role="dialog" aria-modal="true" aria-label="เพิ่มอาคารใหม่" onClick={onCancel} className="fixed inset-0 z-[120] flex items-center justify-center bg-background/60 p-4 backdrop-blur-sm">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-[hsl(var(--rk-hud-accent)/0.25)] bg-[hsl(var(--rk-hud-bg))] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Building2 className="h-4 w-4 text-[hsl(var(--rk-hud-accent))]" /> เพิ่มอาคารใหม่</h3>
          <button onClick={onCancel} aria-label="ปิด" className="rounded-md p-1 text-muted-foreground hover:bg-foreground/[0.06]"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-2.5">
          <label className="block text-xs text-muted-foreground">รหัสอาคาร
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="เช่น 130" className={inCls} />
          </label>
          <label className="block text-xs text-muted-foreground">ชื่ออาคาร
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น อาคาร 130" className={inCls} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-muted-foreground">โมเดลตึก
              <Select value={shape} aria-label="โมเดลตึก" onChange={(e) => setShape(e.target.value)} className={inCls}>
                {SHAPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </Select>
            </label>
            <label className="block text-xs text-muted-foreground">จำนวนชั้น
              <input value={floors} onChange={(e) => setFloors(e.target.value)} type="number" min={1} className={inCls} />
            </label>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onCancel} className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-foreground/[0.06]">ยกเลิก</button>
          <button
            onClick={() => onCreate({ code, name, shape, defaultFloors: Math.max(1, Number(floors) || 4) })}
            disabled={pending || !code.trim() || !name.trim()}
            className="rounded-lg bg-[hsl(var(--rk-hud-accent)/0.2)] px-4 py-1.5 text-xs font-semibold text-[hsl(var(--rk-hud-ink))] ring-1 ring-[hsl(var(--rk-hud-accent)/0.4)] hover:bg-[hsl(var(--rk-hud-accent)/0.3)] disabled:opacity-50">
            เพิ่มอาคาร
          </button>
        </div>
      </div>
    </div>
  );
}
