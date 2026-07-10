"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  createFloor, updateFloor, deleteFloor,
  createRoom, updateRoom, deleteRoom, updateBuildingShape,
} from "@/lib/actions/floorplan";
import { ROOM_ACCENT } from "./floor-config";
import type { BuildingDTO, RoomRow } from "./page";
import { Plus, Trash2, Pencil, Check, Building2, Ruler, MousePointer2 } from "lucide-react";

const KINDS = [
  { v: "room", l: "ห้อง" },
  { v: "open", l: "พื้นที่เปิด" },
  { v: "stair", l: "บันได" },
  { v: "lift", l: "ลิฟท์" },
  { v: "void", l: "โถงโล่ง" },
  { v: "label", l: "ป้ายข้อความ" },
];
const ACCENTS = [
  { v: "", l: "ปกติ", c: "#4a708c" },
  { v: "server", l: "Server", c: ROOM_ACCENT.server },
  { v: "it", l: "IT", c: ROOM_ACCENT.it },
  { v: "cctv", l: "CCTV", c: ROOM_ACCENT.cctv },
  { v: "control", l: "Control", c: ROOM_ACCENT.control },
  { v: "meeting", l: "ประชุม", c: ROOM_ACCENT.meeting },
  { v: "net", l: "Network", c: ROOM_ACCENT.net },
];
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const colorOf = (r: RoomRow) => (r.accent && ROOM_ACCENT[r.accent as keyof typeof ROOM_ACCENT]) || "#4a708c";

export function FloorEditor({ buildings, onClose }: { buildings: BuildingDTO[]; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [siteId, setSiteId] = useState(buildings[0]?.siteId ?? 0);
  const b = buildings.find((x) => x.siteId === siteId) ?? buildings[0] ?? null;
  const [floorId, setFloorId] = useState<number | null>(b?.floors[0]?.id ?? null);
  const floor = b?.floors.find((f) => f.id === floorId) ?? b?.floors[0] ?? null;
  const rooms = floor?.roomsRaw ?? [];

  const [selRoom, setSelRoom] = useState<number | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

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

  const addFloor = () => {
    if (!b) return;
    run(() => createFloor(b.siteId), "เพิ่มชั้นแล้ว");
  };
  const renameFloorPrompt = () => {
    if (!floor) return;
    const name = window.prompt("ชื่อชั้น", floor.name);
    if (name != null) run(() => updateFloor(floor.id, name), "เปลี่ยนชื่อแล้ว");
  };
  const removeFloor = () => {
    if (!floor) return;
    if (!window.confirm(`ลบ "${floor.name}" และห้องทั้งหมดในชั้นนี้?`)) return;
    run(() => deleteFloor(floor.id), "ลบชั้นแล้ว");
    setFloorId(b?.floors.find((f) => f.id !== floor.id)?.id ?? null);
  };

  if (!b) {
    return (
      <div className="p-10 text-center text-sm text-muted-foreground">
        ไม่มีอาคาร <button onClick={onClose} className="text-primary underline">กลับ</button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-slate-950/40">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-700/50 px-4 py-3">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-100"><Pencil className="h-4 w-4 text-amber-400" /> โหมดแก้ไขผัง</span>
        <div className="mx-2 flex flex-wrap gap-1">
          {buildings.map((bd) => (
            <button key={bd.siteId} onClick={() => { setSiteId(bd.siteId); setFloorId(bd.floors[0]?.id ?? null); setSelRoom(null); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${bd.siteId === siteId ? "bg-cyan-400/15 text-cyan-100 ring-1 ring-cyan-400/50" : "bg-slate-800/60 text-slate-300 hover:bg-slate-700/60"}`}>
              {bd.name}
            </button>
          ))}
        </div>
        <button onClick={onClose} className="ml-auto flex items-center gap-1.5 rounded-lg border border-slate-600/60 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700/60">
          <Check className="h-3.5 w-3.5" /> เสร็จสิ้น
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left: floors + building settings */}
        <div className="w-full shrink-0 space-y-4 overflow-y-auto border-b border-slate-700/50 p-4 lg:w-64 lg:border-b-0 lg:border-r">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">ชั้น ({b.floors.length})</span>
              <button onClick={addFloor} disabled={pending} className="flex items-center gap-1 rounded-md bg-primary/15 px-2 py-1 text-[11px] text-primary hover:bg-primary/25 disabled:opacity-50">
                <Plus className="h-3 w-3" /> เพิ่ม
              </button>
            </div>
            <div className="space-y-1">
              {b.floors.map((f) => (
                <button key={f.id} onClick={() => { setFloorId(f.id); setSelRoom(null); }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${f.id === floorId ? "bg-cyan-400/15 text-cyan-100 ring-1 ring-cyan-400/40" : "text-slate-300 hover:bg-slate-800/60"}`}>
                  <span className="min-w-0 truncate">{f.name}</span>
                  <span className="shrink-0 text-[10px] text-slate-500">{f.roomsRaw.length} ห้อง</span>
                </button>
              ))}
              {b.floors.length === 0 && <p className="text-[11px] text-slate-500">ยังไม่มีชั้น — กด “เพิ่ม”</p>}
            </div>
            {floor && (
              <div className="mt-2 flex gap-1.5">
                <button onClick={renameFloorPrompt} className="flex-1 rounded-md border border-slate-600/60 py-1 text-[11px] text-slate-300 hover:bg-slate-800/60">เปลี่ยนชื่อ</button>
                <button onClick={removeFloor} aria-label="ลบชั้นนี้" title="ลบชั้นนี้" className="rounded-md border border-red-500/40 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/10"><Trash2 className="h-3 w-3" /></button>
              </div>
            )}
          </div>

          <BuildingSettings b={b} onSave={(data) => run(() => updateBuildingShape(b.siteId, data), "บันทึกแล้ว")} pending={pending} />
        </div>

        {/* Center: canvas */}
        <div className="flex min-h-0 flex-1 flex-col p-4">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] text-slate-400"><MousePointer2 className="h-3.5 w-3.5" /> ลากเมาส์บนพื้นที่เพื่อวาดห้อง · คลิกห้องเพื่อเลือก/แก้ไข</p>
          {floor ? (
            <div className="mx-auto w-full max-w-3xl">
              {/* โต๊ะเขียนแบบ (blueprint table) */}
              <div className="relative rounded-2xl bg-[#050d18] p-3 shadow-[0_0_44px_-14px_rgba(34,211,238,0.45)] ring-1 ring-cyan-400/20">
                <div className="absolute left-4 top-4 z-10 rounded-md bg-cyan-400/10 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-cyan-200 ring-1 ring-cyan-400/30">
                  {b.name} · {floor.name}
                </div>
                <div ref={boardRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
                  className="relative w-full cursor-crosshair touch-none select-none overflow-hidden rounded-lg border-2 border-cyan-400/40 bg-[#0a1626]"
                  style={{ aspectRatio: String(aspect), backgroundImage: "linear-gradient(#22d3ee14 1px,transparent 1px),linear-gradient(90deg,#22d3ee14 1px,transparent 1px)", backgroundSize: "5% 5%" }}>
                  {/* มุมตัดเรืองแสง */}
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                    {[["2%", "2%", 1, 1], ["98%", "2%", -1, 1], ["2%", "98%", 1, -1], ["98%", "98%", -1, -1]].map(([px, py, sx, sy], i) => (
                      <g key={i} stroke="#38e1ff" strokeWidth="1.5" opacity="0.7">
                        <line x1={px as string} y1={py as string} x2={`calc(${px} + ${(sx as number) * 16}px)`} y2={py as string} />
                        <line x1={px as string} y1={py as string} x2={px as string} y2={`calc(${py} + ${(sy as number) * 16}px)`} />
                      </g>
                    ))}
                  </svg>
                  {rooms.map((r) => {
                    const c = colorOf(r);
                    const sel = r.id === selRoom;
                    return (
                      <div key={r.id}
                        onPointerDown={(e) => { e.stopPropagation(); setSelRoom(r.id); }}
                        className="absolute cursor-pointer rounded-sm border text-center transition-[filter,box-shadow] duration-150 hover:brightness-125"
                        style={{
                          left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`,
                          borderColor: c, borderWidth: sel ? 2.5 : 1.5, background: `${c}1f`,
                          boxShadow: sel ? `0 0 0 2px ${c}80, 0 0 18px -4px ${c}` : "none",
                        }}>
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center px-1 text-[10px] font-medium leading-tight" style={{ color: c }}>
                          {r.label ?? ""}
                        </span>
                      </div>
                    );
                  })}
                  {draft && (
                    <div className="absolute rounded-sm border-2 border-dashed border-amber-400 bg-amber-400/10"
                      style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }}>
                      <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-amber-400/90 px-1.5 py-0.5 font-mono text-[9px] font-bold tabular-nums text-slate-900">
                        {(draft.w * (b.buildingW || 26)).toFixed(1)}×{(draft.h * (b.buildingH || 15)).toFixed(1)} ม.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-500">เลือกหรือเพิ่มชั้นก่อน</div>
          )}
        </div>

        {/* Right: selected room editor */}
        <div className="w-full shrink-0 overflow-y-auto border-t border-slate-700/50 p-4 lg:w-72 lg:border-l lg:border-t-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">ห้องในชั้นนี้ ({rooms.length})</span>
          <div className="mt-2 space-y-2">
            {rooms.map((r) => (
              <RoomRowEditor key={r.id} r={r} selected={r.id === selRoom} onSelect={() => setSelRoom(r.id)}
                onChange={(patch) => run(() => updateRoom(r.id, patch))}
                onDelete={() => run(() => deleteRoom(r.id), "ลบห้องแล้ว")} pending={pending} />
            ))}
            {rooms.length === 0 && <p className="text-[11px] text-slate-500">ยังไม่มีห้อง — ลากวาดบนผัง</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function RoomRowEditor({ r, selected, onSelect, onChange, onDelete, pending }: {
  r: RoomRow; selected: boolean; onSelect: () => void;
  onChange: (p: { label?: string; kind?: string; accent?: string }) => void;
  onDelete: () => void; pending: boolean;
}) {
  const [label, setLabel] = useState(r.label ?? "");
  return (
    <div onClick={onSelect} className={`rounded-lg border p-2 ${selected ? "border-primary/50 bg-primary/[0.06]" : "border-slate-700/50 bg-slate-800/30"}`}>
      <div className="flex items-center gap-1.5">
        <input value={label} aria-label="ชื่อห้อง" onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== (r.label ?? "") && onChange({ label })}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className="h-7 min-w-0 flex-1 rounded-md border border-slate-600/60 bg-slate-900/60 px-2 text-xs text-slate-100 focus:border-primary/40 focus:outline-none" placeholder="ชื่อห้อง" />
        <button onClick={onDelete} disabled={pending} aria-label="ลบห้องนี้" title="ลบห้องนี้" className="rounded-md p-1 text-red-400 hover:bg-red-500/10 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <select value={r.kind ?? "room"} aria-label="ชนิดห้อง" onChange={(e) => onChange({ kind: e.target.value })} className="h-7 min-w-0 flex-1 rounded-md border border-slate-600/60 bg-slate-900/60 px-1 text-[11px] text-slate-200">
          {KINDS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
        </select>
        <select value={r.accent ?? ""} aria-label="สีห้อง" onChange={(e) => onChange({ accent: e.target.value })} className="h-7 min-w-0 flex-1 rounded-md border border-slate-600/60 bg-slate-900/60 px-1 text-[11px] text-slate-200">
          {ACCENTS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
        </select>
      </div>
    </div>
  );
}

function BuildingSettings({ b, onSave, pending }: {
  b: BuildingDTO; onSave: (d: { buildingW?: number; buildingH?: number; campusX?: number; campusZ?: number; defaultFloors?: number }) => void; pending: boolean;
}) {
  const [w, setW] = useState(String(b.buildingW || 26));
  const [h, setH] = useState(String(b.buildingH || 15));
  const [floors, setFloors] = useState(String(b.defaultFloors ?? (b.floors.length || 1)));
  const num = (s: string) => { const n = Number(s); return Number.isFinite(n) ? n : undefined; };
  return (
    <div className="rounded-lg border border-slate-700/50 bg-slate-800/30 p-3">
      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Building2 className="h-3.5 w-3.5" /> รูปทรงอาคาร</span>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-[11px] text-slate-400">กว้าง (ม.)
          <input value={w} onChange={(e) => setW(e.target.value)} type="number" className="mt-0.5 h-7 w-full rounded-md border border-slate-600/60 bg-slate-900/60 px-2 text-xs text-slate-100" />
        </label>
        <label className="text-[11px] text-slate-400">ลึก (ม.)
          <input value={h} onChange={(e) => setH(e.target.value)} type="number" className="mt-0.5 h-7 w-full rounded-md border border-slate-600/60 bg-slate-900/60 px-2 text-xs text-slate-100" />
        </label>
        <label className="col-span-2 text-[11px] text-slate-400">จำนวนชั้น (3D)
          <input value={floors} onChange={(e) => setFloors(e.target.value)} type="number" className="mt-0.5 h-7 w-full rounded-md border border-slate-600/60 bg-slate-900/60 px-2 text-xs text-slate-100" />
        </label>
      </div>
      <button onClick={() => onSave({ buildingW: num(w), buildingH: num(h), defaultFloors: num(floors) })} disabled={pending}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-primary/15 py-1.5 text-[11px] text-primary hover:bg-primary/25 disabled:opacity-50">
        <Ruler className="h-3 w-3" /> บันทึกรูปทรง
      </button>
    </div>
  );
}
