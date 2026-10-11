"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  createFloor, createRoom, deleteFloor, deleteRoom, seedFloorRoomsFromConfig, updateBuildingShape, updateFloor, updateRoom,
} from "@/lib/actions/floorplan";
import { BUILDING, ROOM_ACCENT_OPTIONS, ROOM_KIND_OPTIONS, roomsForFloor } from "@/app/(main)/network/floorplan/floor-config";
import type { BuildingDTO, RoomRow } from "@/app/(main)/network/floorplan/page";
import { SHAPES } from "./campus-3d/building-presets";
import { AddBuildingDialog } from "./add-building-dialog";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";

/**
 * โหมดแก้ไขผังของ /network/floorplan — กระดานวาด 2 มิติ (docs/mockups/floorplan-nx-minimal-b.html เมนู ⋯ › แก้ไขผัง)
 * ซ้าย: อาคาร ชั้น รูปทรงอาคาร · กลาง: กระดาน (ลากบนที่ว่าง = วาดห้อง · กดห้อง = เลือก แล้วลากย้ายหรือดึงจุดจับ 8 ทิศเพื่อปรับขนาด)
 * ขวา: ฟอร์มของห้องที่เลือก + รายการห้องของชั้น · ทุกการแก้บันทึกทันทีผ่าน action แล้ว router.refresh()
 * ชั้นของอาคาร 115 ที่ยังไม่มีห้องในฐานข้อมูลแสดงผังเดิมที่ฝังในโค้ดแบบจาง ต้องกด "นำเข้า" ก่อนจึงแก้ไขได้
 */
const ACCENT_KEY: Record<string, string> = { server: "sw", net: "sw", it: "ap", cctv: "cam", control: "ctl", meeting: "tel" };
const HANDLES: { mode: string; left: string; top: string; cursor: string }[] = [
  { mode: "nw", left: "0%", top: "0%", cursor: "nwse-resize" }, { mode: "n", left: "50%", top: "0%", cursor: "ns-resize" },
  { mode: "ne", left: "100%", top: "0%", cursor: "nesw-resize" }, { mode: "e", left: "100%", top: "50%", cursor: "ew-resize" },
  { mode: "se", left: "100%", top: "100%", cursor: "nwse-resize" }, { mode: "s", left: "50%", top: "100%", cursor: "ns-resize" },
  { mode: "sw", left: "0%", top: "100%", cursor: "nesw-resize" }, { mode: "w", left: "0%", top: "50%", cursor: "ew-resize" },
];
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
type Rect = { x: number; y: number; w: number; h: number };
const pct = (r: Rect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

export function NxFloorEditor({ buildings, initialSiteId, initialFloorId, onClose }: { buildings: BuildingDTO[]; initialSiteId?: number; initialFloorId?: number; onClose: () => void }) {
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [siteId, setSiteId] = useState(initialSiteId ?? buildings[0]?.siteId ?? 0);
  const b = buildings.find((x) => x.siteId === siteId) ?? buildings[0] ?? null;
  const [floorId, setFloorId] = useState<number | null>(initialFloorId ?? b?.floors[0]?.id ?? null);
  const floor = b?.floors.find((x) => x.id === floorId) ?? b?.floors[0] ?? null;
  const rooms = floor?.roomsRaw ?? [];
  const [selRoom, setSelRoom] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<Rect | null>(null);
  const editRef = useRef<{ id: number; mode: string; start: { x: number; y: number }; rect: Rect } | null>(null);
  const [editDraft, setEditDraft] = useState<(Rect & { id: number }) | null>(null);

  const bW = b?.buildingW || BUILDING.w, bH = b?.buildingH || BUILDING.h;
  // ผังเดิมของอาคาร 115 (floor-config) — แสดงจางเมื่อชั้นยังไม่มีห้องในฐานข้อมูล
  const preview = floor && rooms.length === 0 && b?.code === "115"
    ? roomsForFloor(floor.floorNo).map((r) => ({ x: r.x / BUILDING.w, y: r.y / BUILDING.h, w: r.w / BUILDING.w, h: r.h / BUILDING.h, label: r.label, accent: r.accent }))
    : [];
  const selected = rooms.find((r) => r.id === selRoom) ?? null;

  const run = (fn: () => Promise<{ success: boolean; error?: string }>, okMsg?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.success) toast.error(r.error ?? "เกิดข้อผิดพลาด");
      else { if (okMsg) toast.success(okMsg); router.refresh(); }
    });
  const frac = (e: React.PointerEvent) => {
    const rect = boardRef.current?.getBoundingClientRect();
    return rect ? { x: clamp01((e.clientX - rect.left) / rect.width), y: clamp01((e.clientY - rect.top) / rect.height) } : { x: 0, y: 0 };
  };

  function onDown(e: React.PointerEvent) {
    if (!floor || preview.length || e.target !== boardRef.current) return;
    boardRef.current?.setPointerCapture?.(e.pointerId);
    startRef.current = frac(e); setDraft({ ...startRef.current, w: 0, h: 0 }); setSelRoom(null);
  }
  function onMove(e: React.PointerEvent) {
    const s = startRef.current; if (!s) return;
    const p = frac(e);
    setDraft({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  }
  function onUp() {
    const d = draft;
    if (!startRef.current) return;
    startRef.current = null; setDraft(null);
    if (!floor || !d || d.w < 0.02 || d.h < 0.02) return;
    run(() => createRoom(floor.id, { ...d, label: "ห้องใหม่", kind: "room" }), "วาดห้องแล้ว — ตั้งชื่อได้ที่ช่องด้านขวา");
  }

  function editDown(e: React.PointerEvent, r: RoomRow, mode: string) {
    e.stopPropagation(); setSelRoom(r.id);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    editRef.current = { id: r.id, mode, start: frac(e), rect: { x: r.x, y: r.y, w: r.w, h: r.h } };
    setEditDraft({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h });
  }
  function editMove(e: React.PointerEvent) {
    const ed = editRef.current; if (!ed) return;
    const p = frac(e), dx = p.x - ed.start.x, dy = p.y - ed.start.y, R = ed.rect;
    if (ed.mode === "move") { setEditDraft({ id: ed.id, w: R.w, h: R.h, x: clamp01(Math.min(R.x + dx, 1 - R.w)), y: clamp01(Math.min(R.y + dy, 1 - R.h)) }); return; }
    let x1 = R.x, y1 = R.y, x2 = R.x + R.w, y2 = R.y + R.h;
    if (ed.mode.includes("w")) x1 = clamp01(R.x + dx);
    if (ed.mode.includes("e")) x2 = clamp01(R.x + R.w + dx);
    if (ed.mode.includes("n")) y1 = clamp01(R.y + dy);
    if (ed.mode.includes("s")) y2 = clamp01(R.y + R.h + dy);
    setEditDraft({ id: ed.id, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(0.02, Math.abs(x2 - x1)), h: Math.max(0.02, Math.abs(y2 - y1)) });
  }
  function editUp() {
    const ed = editRef.current, d = editDraft;
    editRef.current = null;
    if (ed && d && d.id === ed.id) {
      const R = ed.rect, moved = [d.x - R.x, d.y - R.y, d.w - R.w, d.h - R.h].some((v) => Math.abs(v) > 0.001);
      if (moved) run(() => updateRoom(ed.id, { x: d.x, y: d.y, w: d.w, h: d.h }));
    }
    setEditDraft(null);
  }

  const renameFloor = async () => {
    if (!floor) return;
    const name = await prompt({ title: "เปลี่ยนชื่อชั้น", label: "ชื่อชั้น", defaultValue: floor.name });
    if (name != null) run(() => updateFloor(floor.id, name), "เปลี่ยนชื่อชั้นแล้ว");
  };
  const removeFloor = async () => {
    if (!floor) return;
    if (!(await confirm({ title: `ลบชั้น "${floor.name}"?`, description: "ห้องและหมุดอุปกรณ์ทั้งหมดในชั้นนี้จะถูกลบไปด้วย กู้คืนไม่ได้" }))) return;
    run(() => deleteFloor(floor.id), "ลบชั้นแล้ว");
    setFloorId(b?.floors.find((x) => x.id !== floor.id)?.id ?? null); setSelRoom(null);
  };
  const removeRoom = async (r: RoomRow) => {
    if (!(await confirm({ title: `ลบห้อง "${r.label ?? "(ไม่มีชื่อ)"}"?`, description: "อุปกรณ์ที่ผูกกับห้องนี้จะไม่มีห้องระบุ" }))) return;
    setSelRoom(null); run(() => deleteRoom(r.id), "ลบห้องแล้ว");
  };

  return (
    <div className="nxfp nx-enter">
      <div className="nxfp-head">
        <nav className="nxfp-path" aria-label="กำลังแก้ไข"><span className="nxfp-ttl">แก้ไขผัง{b ? ` · ${b.name}` : ""}{floor ? ` · ${floor.name.split(" · ")[0]}` : ""}</span></nav>
        <div className="nxfp-acts">
          <button className="nx-chip" onClick={() => setAddOpen(true)}>+ เพิ่มอาคาร</button>
          <button className="nxfp-btn" onClick={onClose}>เสร็จสิ้น</button>
        </div>
      </div>

      {!b ? <div className="nxfp-box"><div className="nxfp-none">ยังไม่มีอาคาร — กด “เพิ่มอาคาร” เพื่อเริ่ม</div></div> : (
        <div className="nxfp-edlay">
          <div className="nxfp-col">
            <div className="nxfp-box">
              <div className="nxfp-form nxfp-formtop">
                <label>อาคาร
                  <select value={b.siteId} onChange={(e) => { const nb = buildings.find((x) => x.siteId === Number(e.target.value)); setSiteId(Number(e.target.value)); setFloorId(nb?.floors[0]?.id ?? null); setSelRoom(null); }}>
                    {buildings.map((x) => <option key={x.siteId} value={x.siteId}>{x.name}</option>)}
                  </select>
                </label>
              </div>
              <div className="nxfp-bh2"><span>{b.floors.length} ชั้น</span><button className="nx-chip" disabled={pending} onClick={() => run(() => createFloor(b.siteId), "เพิ่มชั้นแล้ว")}>+ เพิ่มชั้น</button></div>
              {[...b.floors].reverse().map((x) => (
                <button key={x.id} className="nxfp-rm" aria-pressed={x.id === floor?.id} onClick={() => { setFloorId(x.id); setSelRoom(null); }}>
                  <span className="nxfp-el">{x.name}</span><small>{x.roomsRaw.length ? `${x.roomsRaw.length} ห้อง` : b.code === "115" ? "ผังเดิม" : "ยังไม่มีห้อง"}</small>
                </button>
              ))}
              {b.floors.length === 0 && <div className="nxfp-none">ยังไม่มีชั้น — กด “เพิ่มชั้น”</div>}
              {floor && (
                <div className="nxfp-form nxfp-formtop"><div className="nxfp-row">
                  <button className="nx-chip" onClick={renameFloor}>เปลี่ยนชื่อชั้น</button>
                  <button className="nx-chip crit" onClick={removeFloor}>ลบชั้น</button>
                </div></div>
              )}
            </div>
            <BuildingSettings key={b.siteId} b={b} pending={pending} onSave={(d) => run(() => updateBuildingShape(b.siteId, d), "บันทึกรูปทรงแล้ว")} />
          </div>

          <section className="nxfp-stage" aria-label="กระดานวาดผัง">
            <div className="nxfp-tb"><span className="ttl">ลากบนพื้นที่ว่างเพื่อวาดห้อง · กดห้องเพื่อเลือก แล้วลากย้ายหรือดึงจุดจับเพื่อปรับขนาด</span></div>
            {floor ? (
              <div className="nxfp-pan">
                <div className="nxfp-board nxfp-edb" ref={boardRef} style={{ aspectRatio: String(bW / bH) }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
                  {preview.map((r, i) => <div key={`pv${i}`} aria-hidden="true" className={`nxfp-er pv${r.accent ? ` acc k-${ACCENT_KEY[r.accent]}` : ""}`} style={pct(r)}>{r.label}</div>)}
                  {preview.length > 0 && (
                    <div className="nxfp-seed">
                      <span>ชั้นนี้ยังใช้ผังเดิมที่ฝังในระบบ — นำเข้าก่อนจึงแก้ไขได้</span>
                      <button className="nx-chip" disabled={pending} onClick={() => run(() => seedFloorRoomsFromConfig(floor.id, floor.floorNo), "นำเข้าผังเดิมแล้ว")}>นำเข้าผังนี้เพื่อแก้ไข</button>
                    </div>
                  )}
                  {rooms.map((r) => {
                    const sel = r.id === selRoom, eff = editDraft?.id === r.id ? editDraft : r;
                    return (
                      <div key={r.id} role="button" tabIndex={0} aria-label={`ห้อง ${r.label ?? ""} — ลากเพื่อย้าย`} aria-pressed={sel}
                        className={`nxfp-er${r.accent && ACCENT_KEY[r.accent] ? ` acc k-${ACCENT_KEY[r.accent]}` : ""}${sel ? " sel" : ""}`} style={{ ...pct(eff), touchAction: "none" }}
                        onPointerDown={(e) => editDown(e, r, "move")} onPointerMove={editMove} onPointerUp={editUp}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelRoom(r.id); } }}>
                        {r.label ?? ""}
                        {sel && HANDLES.map((h) => (
                          <i key={h.mode} className="h" aria-hidden="true" style={{ left: h.left, top: h.top, cursor: h.cursor, touchAction: "none" }}
                            onPointerDown={(e) => editDown(e, r, h.mode)} onPointerMove={editMove} onPointerUp={editUp} />
                        ))}
                      </div>
                    );
                  })}
                  {draft && <div className="nxfp-draft" style={pct(draft)}><span>{(draft.w * bW).toFixed(1)} × {(draft.h * bH).toFixed(1)} ม.</span></div>}
                </div>
              </div>
            ) : <div className="nxfp-none">เลือกหรือเพิ่มชั้นก่อน</div>}
          </section>

          <div className="nxfp-col">
            <div className="nxfp-box">
              <div className="nxfp-bh2"><span>ห้องที่เลือก</span></div>
              {selected ? <RoomForm key={selected.id} r={selected} size={`${(selected.w * bW).toFixed(1)} × ${(selected.h * bH).toFixed(1)} ม.`} pending={pending} onChange={(p) => run(() => updateRoom(selected.id, p))} onDelete={() => removeRoom(selected)} />
                : <div className="nxfp-none nxfp-noline">กดห้องบนกระดานหรือในรายการด้านล่าง</div>}
            </div>
            <div className="nxfp-box">
              <div className="nxfp-bh2"><span>ห้องในชั้นนี้ · {rooms.length}</span></div>
              <div className="nxfp-list">
                {rooms.map((r) => (
                  <button key={r.id} className="nxfp-rm" aria-pressed={r.id === selRoom} onClick={() => setSelRoom(r.id)}>
                    <span className="nxfp-el">{r.label ?? "(ไม่มีชื่อ)"}</span><small>{ROOM_KIND_OPTIONS.find((k) => k.v === (r.kind ?? "room"))?.l ?? "ห้อง"}</small>
                  </button>
                ))}
                {rooms.length === 0 && <div className="nxfp-none">ยังไม่มีห้อง — ลากวาดบนกระดาน</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {addOpen && <AddBuildingDialog onClose={() => setAddOpen(false)} onCreated={(id) => { setSiteId(id); setFloorId(null); setSelRoom(null); router.refresh(); }} />}
      {dialog}{promptDialog}
    </div>
  );
}

function RoomForm({ r, size, pending, onChange, onDelete }: {
  r: RoomRow; size: string; pending: boolean; onChange: (p: { label?: string; kind?: string; accent?: string; assignable?: boolean }) => void; onDelete: () => void;
}) {
  const [label, setLabel] = useState(r.label ?? "");
  useEffect(() => { setLabel(r.label ?? ""); }, [r.label]);
  return (
    <div className="nxfp-form">
      <label>ชื่อห้อง
        <input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== (r.label ?? "") && onChange({ label })} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      </label>
      <div className="two">
        <label>ชนิด<select value={r.kind ?? "room"} onChange={(e) => onChange({ kind: e.target.value })}>{ROOM_KIND_OPTIONS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}</select></label>
        <label>สี<select value={r.accent ?? ""} onChange={(e) => onChange({ accent: e.target.value })}>{ROOM_ACCENT_OPTIONS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}</select></label>
      </div>
      <label className="chk"><input type="checkbox" checked={r.assignable} onChange={(e) => onChange({ assignable: e.target.checked })} />เก็บอุปกรณ์ได้ (เลือกห้องนี้เป็นที่ตั้งอุปกรณ์ได้)</label>
      <p className="nx-note">ขนาด {size}</p>
      <button className="nx-chip crit nxfp-wide" disabled={pending} onClick={onDelete}>ลบห้องนี้</button>
    </div>
  );
}

function BuildingSettings({ b, pending, onSave }: { b: BuildingDTO; pending: boolean; onSave: (d: { shape?: string; buildingW?: number; buildingH?: number; defaultFloors?: number }) => void }) {
  const [shape, setShape] = useState(b.shape ?? "block");
  const [w, setW] = useState(String(b.buildingW || BUILDING.w));
  const [h, setH] = useState(String(b.buildingH || BUILDING.h));
  const [floors, setFloors] = useState(String(b.defaultFloors ?? (b.floors.length || 1)));
  const num = (s: string) => { const n = Number(s); return Number.isFinite(n) && n > 0 ? n : undefined; };
  return (
    <div className="nxfp-box">
      <div className="nxfp-bh2"><span>รูปทรงอาคาร</span></div>
      <div className="nxfp-form">
        <label>โมเดลตึก<select value={shape} onChange={(e) => setShape(e.target.value)}>{SHAPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <div className="two">
          <label>กว้าง (ม.)<input type="number" min={1} value={w} onChange={(e) => setW(e.target.value)} /></label>
          <label>ลึก (ม.)<input type="number" min={1} value={h} onChange={(e) => setH(e.target.value)} /></label>
        </div>
        <label>จำนวนชั้น<input type="number" min={1} value={floors} onChange={(e) => setFloors(e.target.value)} /></label>
        <button className="nx-chip nxfp-wide" disabled={pending} onClick={() => onSave({ shape, buildingW: num(w), buildingH: num(h), defaultFloors: num(floors) })}>บันทึกรูปทรง</button>
      </div>
    </div>
  );
}
