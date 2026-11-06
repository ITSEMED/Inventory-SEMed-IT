"use client";

import { Select } from "@/components/ui/select";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  createFloor, deleteFloor, removeFloorBackground, saveFloorLayout, seedFloorRoomsFromConfig, updateBuildingShape, updateFloor, uploadFloorBackground,
} from "@/lib/actions/floorplan";
import { BUILDING, ROOM_ACCENT_OPTIONS, ROOM_KIND_OPTIONS, roomsForFloor } from "@/app/(main)/network/floorplan/floor-config";
import type { BuildingDTO, FloorDTO } from "@/app/(main)/network/floorplan/page";
import {
  alignRooms, clamp, clampOpeningPos, CORNERS, fmtM, fromLayout, fullOutline, GRID, MIN_ROOM, nearestEdge, nearestWall, OPENING_BY_TYPE, OPENING_CATALOG, OPENING_MAX_W, OPENING_MIN_W,
  openingPoint, ROOM_USAGES, roomPolygon, SIDES, snapGrid, snapValue, toLayout, usageTint,
  type AlignKind, type Corner, type EdLayout, type EdOpening, type EdRoom, type Side,
} from "@/lib/floorplan/editor.pure";
import { SHAPES } from "./campus-3d/building-presets";
import { AddBuildingDialog } from "./add-building-dialog";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";

/**
 * โหมดแก้ไขผังของ /network/floorplan — ตัววาด 2 มิติ (docs/mockups/floor-editor-nx.html)
 * ซ้าย: อาคาร ชั้น คัดลอกผัง รูปแปลนพื้นหลัง รูปทรงอาคาร · กลาง: แถบเครื่องมือ + กระดาน · ขวา: คุณสมบัติของสิ่งที่เลือก + รายการห้อง
 * แก้ในหน้าแล้วกด "บันทึกผัง" ครั้งเดียว (saveFloorLayout ต่อชั้นที่แก้) — ฉบับที่ยังไม่บันทึกเก็บใน drafts แยกตามชั้น เลิกทำ/ทำซ้ำย้อนทั้งชุด
 * ตรรกะล้วน (ดูดเข้าแนว จัดแนว ตัดมุม ช่องเปิด แปลงหน่วย) อยู่ที่ src/lib/floorplan/editor.pure.ts · หน่วยในไฟล์นี้เป็นเมตร
 * การจัดการชั้น/อาคาร/รูปแปลนพื้นหลังยังบันทึกทันทีเหมือนเดิม (ไม่อยู่ในเลิกทำ)
 * ชั้นของอาคาร 115 ที่ยังไม่มีห้องในฐานข้อมูลแสดงผังเดิมที่ฝังในโค้ดแบบจาง ต้องกด "นำเข้า" ก่อนจึงแก้ไขได้
 */
const ACCENT_KEY: Record<string, string> = { server: "sw", net: "sw", it: "ap", cctv: "cam", control: "ctl", meeting: "tel" };
const HANDLES: { m: string; l: number; t: number; c: string }[] = [
  { m: "nw", l: 0, t: 0, c: "nwse-resize" }, { m: "n", l: 50, t: 0, c: "ns-resize" }, { m: "ne", l: 100, t: 0, c: "nesw-resize" }, { m: "e", l: 100, t: 50, c: "ew-resize" },
  { m: "se", l: 100, t: 100, c: "nwse-resize" }, { m: "s", l: 50, t: 100, c: "ns-resize" }, { m: "sw", l: 0, t: 100, c: "nesw-resize" }, { m: "w", l: 0, t: 50, c: "ew-resize" },
];
type Mode = "room" | "wall" | "door" | "outline";
const MODES: { v: Mode; l: string; hint: string }[] = [
  { v: "room", l: "ห้อง", hint: "ลากบนพื้นที่ว่างเพื่อวาดห้อง · ลากห้องเพื่อย้าย · ดึงจุดจับเพื่อปรับขนาด · Shift+คลิกเพื่อเลือกหลายห้อง" },
  { v: "wall", l: "ผนังกั้น", hint: "ลากเพื่อวาดผนังกั้นแนวตั้งหรือแนวนอน · กดผนังเพื่อเลือกแล้วลบได้" },
  { v: "door", l: "ประตู / หน้าต่าง", hint: "เลือกชนิดแล้วกดบนห้อง — วางที่ผนังด้านที่ใกล้จุดที่กดที่สุด · ลากขีดบนผนังเพื่อเลื่อน · ห้องที่ยังไม่ตั้งประตูเองใช้ประตูกลางผนังอัตโนมัติ" },
  { v: "outline", l: "ขอบอาคาร", hint: "ลากจุดเพื่อปรับเส้นรอบอาคาร · กดสองครั้งบนกระดานเพื่อเพิ่มจุด · กดสองครั้งที่จุดเพื่อลบ" },
];
type Drafts = Record<number, EdLayout>;
type Drag =
  | { t: "new"; p: { x: number; y: number } } | { t: "wall"; p: { x: number; y: number } }
  | { t: "move"; p: { x: number; y: number }; o: { id: number; x: number; y: number }[] }
  | { t: "size"; id: number; h: string; o: EdRoom } | { t: "open"; id: number; i: number } | { t: "vx"; i: number };
const dtoLayout = (f: FloorDTO, W: number, H: number) => toLayout({ rooms: f.roomsRaw, partitions: f.partitions, outline: f.outline, bgOpacity: f.bgOpacity }, W, H);

export function NxFloorEditor({ buildings, initialSiteId, initialFloorId, onClose }: { buildings: BuildingDTO[]; initialSiteId?: number; initialFloorId?: number; onClose: () => void }) {
  const { confirm, dialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [siteId, setSiteId] = useState(initialSiteId ?? buildings[0]?.siteId ?? 0);
  const b = buildings.find((x) => x.siteId === siteId) ?? buildings[0] ?? null;
  const [floorId, setFloorId] = useState<number | null>(initialFloorId ?? b?.floors[0]?.id ?? null);
  const floor = b?.floors.find((x) => x.id === floorId) ?? b?.floors[0] ?? null;
  const W = b?.buildingW || BUILDING.w, H = b?.buildingH || BUILDING.h;

  const [drafts, setDrafts] = useState<Drafts>({});
  const [hist, setHist] = useState<{ undo: Drafts[]; redo: Drafts[] }>({ undo: [], redo: [] });
  /** ผังระหว่างลากหรือเลื่อนแถบ — ยังไม่เข้าเลิกทำจนกว่าจะปล่อย */
  // ค่าล่าสุดเก็บใน ref คู่กัน — pointerup อาจมาก่อนหน้าจอวาดรอบใหม่ อ่านจาก state จะได้ค่าเก่า
  const [live, setLiveState] = useState<EdLayout | null>(null);
  const liveRef = useRef<EdLayout | null>(null);
  const setLive = (v: EdLayout | null) => { liveRef.current = v; setLiveState(v); };
  const [mode, setMode] = useState<Mode>("room");
  const [openType, setOpenType] = useState(OPENING_CATALOG[0].type);
  const [sel, setSel] = useState<number[]>([]);
  const [selWall, setSelWall] = useState(-1);
  const [snapOn, setSnapOn] = useState(true);
  const [bgOn, setBgOn] = useState(true);
  const [guides, setGuides] = useState<{ axis: "x" | "y"; v: number }[]>([]);
  type Ghost = { x: number; y: number; w: number; h: number } | { x1: number; y1: number; x2: number; y2: number } | null;
  const [ghost, setGhostState] = useState<Ghost>(null);
  const ghostRef = useRef<Ghost>(null);
  const setGhost = (v: Ghost) => { ghostRef.current = v; setGhostState(v); };
  const [addOpen, setAddOpen] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const tmpId = useRef(-1);
  /** ชั้นที่เพิ่งบันทึก — ล้างฉบับร่างเมื่อข้อมูลใหม่จาก server มาถึง (กันกระดานกระพริบกลับไปผังเก่า) */
  const savedRef = useRef<number[]>([]);

  const base = useMemo(() => (floor ? dtoLayout(floor, W, H) : null), [floor, W, H]);
  const layout: EdLayout | null = floor ? live ?? drafts[floor.id] ?? base : null;
  const rooms = layout?.rooms ?? [];
  const dirtyIds = Object.keys(drafts).map(Number).filter((id) => buildings.some((x) => x.floors.some((f) => f.id === id)));
  const dirty = dirtyIds.length > 0;
  // ผังเดิมของอาคาร 115 (floor-config) — แสดงจางเมื่อชั้นยังไม่มีห้องในฐานข้อมูล
  const preview = floor && floor.roomsRaw.length === 0 && !drafts[floor.id] && b?.code === "115"
    ? roomsForFloor(floor.floorNo).map((r) => ({ x: r.x / BUILDING.w, y: r.y / BUILDING.h, w: r.w / BUILDING.w, h: r.h / BUILDING.h, label: r.label, accent: r.accent }))
    : [];
  const locked = !floor || preview.length > 0;
  const selRooms = rooms.filter((r) => sel.includes(r.id));
  const outline = layout?.outline ?? fullOutline(W, H);

  useEffect(() => {
    if (!savedRef.current.length) return;
    const done = savedRef.current; savedRef.current = [];
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !done.includes(Number(id)))));
  }, [buildings]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const commit = (next: EdLayout) => {
    if (!floor) return;
    setHist((h) => ({ undo: [...h.undo.slice(-59), drafts], redo: [] }));
    setDrafts({ ...drafts, [floor.id]: next }); setLive(null);
  };
  const commitLive = () => { if (liveRef.current) commit(liveRef.current); };
  const setRooms = (fn: (r: EdRoom) => EdRoom, ids: number[] = sel) => layout && commit({ ...layout, rooms: layout.rooms.map((r) => (ids.includes(r.id) ? fn(r) : r)) });
  const undo = () => { if (!hist.undo.length) return; setHist({ undo: hist.undo.slice(0, -1), redo: [...hist.redo, drafts] }); setDrafts(hist.undo[hist.undo.length - 1]); setLive(null); setSel([]); setSelWall(-1); };
  const redo = () => { if (!hist.redo.length) return; setHist({ undo: [...hist.undo, drafts], redo: hist.redo.slice(0, -1) }); setDrafts(hist.redo[hist.redo.length - 1]); setLive(null); setSel([]); setSelWall(-1); };
  const pickFloor = (id: number | null) => { setFloorId(id); setSel([]); setSelWall(-1); setLive(null); };

  const run = (fn: () => Promise<{ success: boolean; error?: string }>, okMsg?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.success) toast.error(r.error ?? "เกิดข้อผิดพลาด");
      else { if (okMsg) toast.success(okMsg); router.refresh(); }
    });

  // ── การแก้ห้องที่เลือก ──
  const duplicate = () => {
    if (!layout || !selRooms.length) return;
    const copies = selRooms.map((r) => ({ ...r, id: tmpId.current--, x: clamp(r.x + 0.5, 0, W - r.w), y: clamp(r.y + 0.5, 0, H - r.h), label: r.label ? `${r.label} (สำเนา)` : "", openings: r.openings.map((o) => ({ ...o })) }));
    commit({ ...layout, rooms: [...layout.rooms, ...copies] }); setSel(copies.map((c) => c.id));
  };
  const removeSel = () => {
    if (!layout) return;
    if (selWall >= 0) { commit({ ...layout, walls: layout.walls.filter((_, i) => i !== selWall) }); setSelWall(-1); return; }
    if (!sel.length) return;
    commit({ ...layout, rooms: layout.rooms.filter((r) => !sel.includes(r.id)) }); setSel([]);
  };
  const align = (k: AlignKind) => { const pos = alignRooms(selRooms, k); setRooms((r) => ({ ...r, ...pos.get(r.id)! })); };
  const nudge = (dx: number, dy: number) => setRooms((r) => ({ ...r, x: clamp(r.x + dx, 0, W - r.w), y: clamp(r.y + dy, 0, H - r.h) }));
  const copyFrom = async (srcId: number) => {
    const src = b?.floors.find((f) => f.id === srcId);
    if (!src || !floor || !layout) return;
    const from = drafts[src.id] ?? dtoLayout(src, W, H);
    if (!from.rooms.length && !from.walls.length) { toast.error(`${src.name} ยังไม่มีผังให้คัดลอก`); return; }
    if (layout.rooms.length && !(await confirm({ title: `แทนที่ผังของ ${floor.name}?`, description: `ห้องทั้ง ${layout.rooms.length} ห้องของชั้นนี้จะถูกแทนด้วยผังของ ${src.name} — ยังเลิกทำได้จนกว่าจะบันทึก` }))) return;
    commit({ ...layout, rooms: from.rooms.map((r) => ({ ...r, id: tmpId.current--, openings: r.openings.map((o) => ({ ...o })) })), walls: from.walls.map((w) => ({ ...w })), outline: from.outline ? from.outline.map((p) => [p[0], p[1]] as [number, number]) : null });
    setSel([]); setSelWall(-1); toast.success(`คัดลอกผังจาก ${src.name} แล้ว — กด “บันทึกผัง” เพื่อยืนยัน`);
  };

  // ── บันทึก ──
  const save = async () => {
    if (!dirty || pending) return;
    const all = buildings.flatMap((x) => x.floors.map((f) => ({ f, W: x.buildingW || BUILDING.w, H: x.buildingH || BUILDING.h })));
    // ชั้นที่บันทึกไปแล้วแต่ข้อมูลใหม่ยังมาไม่ถึง ห้ามส่งซ้ำ (ห้องใหม่จะถูกสร้างสองรอบ)
    const jobs = dirtyIds.filter((id) => !savedRef.current.includes(id)).map((id) => ({ ...all.find((x) => x.f.id === id)!, l: drafts[id] }));
    if (!jobs.length) return;
    const gone = jobs.reduce((n, j) => n + j.f.roomsRaw.filter((r) => !j.l.rooms.some((x) => x.id === r.id)).length, 0);
    if (gone && !(await confirm({ title: `บันทึกผังและลบ ${gone} ห้อง?`, description: "อุปกรณ์ที่ผูกกับห้องที่ถูกลบจะไม่มีห้องระบุ กู้คืนไม่ได้หลังบันทึก" }))) return;
    start(async () => {
      const ok: number[] = [];
      for (const j of jobs) {
        const r = await saveFloorLayout(j.f.id, fromLayout(j.l, j.W, j.H));
        if (!r.success) { toast.error(`${j.f.name}: ${r.error ?? "บันทึกไม่สำเร็จ"}`); break; }
        ok.push(j.f.id);
      }
      if (ok.length) { savedRef.current = [...savedRef.current, ...ok]; setHist({ undo: [], redo: [] }); setSel([]); setSelWall(-1); toast.success(ok.length === jobs.length ? "บันทึกผังแล้ว" : `บันทึกแล้ว ${ok.length} จาก ${jobs.length} ชั้น`); router.refresh(); }
    });
  };
  const closeEditor = async () => {
    if (dirty && !(await confirm({ title: "ออกโดยไม่บันทึก?", description: `มี ${dirtyIds.length} ชั้นที่แก้แล้วยังไม่ได้บันทึก การแก้ไขจะหายไป` }))) return;
    onClose();
  };

  // ── คีย์ลัด ──
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [role='dialog']")) return;
      const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (ctrl && k === "s") { e.preventDefault(); void save(); }
      else if (ctrl && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (ctrl && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
      else if (ctrl && k === "d") { e.preventDefault(); duplicate(); }
      else if (e.key === "Delete" || e.key === "Backspace") { if (sel.length || selWall >= 0) { e.preventDefault(); removeSel(); } }
      else if (e.key === "Escape") { setSel([]); setSelWall(-1); }
      else if (e.key.startsWith("Arrow") && sel.length) { e.preventDefault(); nudge(e.key === "ArrowLeft" ? -GRID : e.key === "ArrowRight" ? GRID : 0, e.key === "ArrowUp" ? -GRID : e.key === "ArrowDown" ? GRID : 0); }
    };
    document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  });

  // ── กระดาน ──
  const pt = (e: { clientX: number; clientY: number }) => {
    const r = boardRef.current!.getBoundingClientRect();
    return { x: clamp(((e.clientX - r.left) / r.width) * W, 0, W), y: clamp(((e.clientY - r.top) / r.height) * H, 0, H) };
  };
  const sg = (v: number) => (snapOn ? snapGrid(v) : v);
  function onDown(e: React.PointerEvent) {
    if (locked || !layout || e.button !== 0) return;
    const t = e.target as HTMLElement, d = t.dataset, p = pt(e), roomEl = t.closest<HTMLElement>("[data-room]");
    let drag: Drag | null = null;
    if (d.vx !== undefined && mode === "outline") drag = { t: "vx", i: Number(d.vx) };
    else if (d.open !== undefined) { setSel([Number(d.room)]); setSelWall(-1); drag = { t: "open", id: Number(d.room), i: Number(d.open) }; }
    else if (d.wall !== undefined) { setSelWall(Number(d.wall)); setSel([]); return; }
    else if (d.h && mode === "room") { const r = rooms.find((x) => x.id === sel[0]); if (r) drag = { t: "size", id: r.id, h: d.h, o: r }; }
    else if (roomEl) {
      const id = Number(roomEl.dataset.room), r = rooms.find((x) => x.id === id)!;
      setSelWall(-1);
      if (mode === "door") {
        const w = OPENING_BY_TYPE[openType].w, at = nearestWall(r, p.x, p.y, w);
        commit({ ...layout, rooms: layout.rooms.map((x) => (x.id === id ? { ...x, openings: [...x.openings, { ...at, type: openType, width: w }] } : x)) }); setSel([id]); return;
      }
      if (e.shiftKey) { setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]); return; }
      const ids = sel.includes(id) ? sel : [id];
      setSel(ids);
      if (mode === "room") drag = { t: "move", p, o: rooms.filter((x) => ids.includes(x.id)).map((x) => ({ id: x.id, x: x.x, y: x.y })) };
    } else if (mode === "room") { setSel([]); setSelWall(-1); drag = { t: "new", p }; }
    else if (mode === "wall") { setSel([]); setSelWall(-1); drag = { t: "wall", p: { x: sg(p.x), y: sg(p.y) } }; }
    else { setSel([]); setSelWall(-1); }
    if (drag) { dragRef.current = drag; boardRef.current?.setPointerCapture?.(e.pointerId); }
  }
  function onMove(e: React.PointerEvent) {
    const drag = dragRef.current, cur = floor ? drafts[floor.id] ?? base : null;
    if (!drag || !cur) return;
    const p = pt(e), g: { axis: "x" | "y"; v: number }[] = [];
    const snap = (v: number, axis: "x" | "y", skip: number[]) => { if (!snapOn) return v; const s = snapValue(v, axis, cur.rooms, skip); if (s.guide !== null) g.push({ axis, v: s.guide }); return s.v; };
    if (drag.t === "new") setGhost({ x: Math.min(drag.p.x, p.x), y: Math.min(drag.p.y, p.y), w: Math.abs(p.x - drag.p.x), h: Math.abs(p.y - drag.p.y) });
    else if (drag.t === "wall") { const q = { x: sg(p.x), y: sg(p.y) }, hor = Math.abs(q.x - drag.p.x) >= Math.abs(q.y - drag.p.y); setGhost({ x1: drag.p.x, y1: drag.p.y, x2: hor ? q.x : drag.p.x, y2: hor ? drag.p.y : q.y }); }
    else if (drag.t === "move") {
      const ids = drag.o.map((o) => o.id), o0 = drag.o[0], first = cur.rooms.find((r) => r.id === o0.id)!, rx = o0.x + p.x - drag.p.x, ry = o0.y + p.y - drag.p.y;
      if (Math.abs(p.x - drag.p.x) < 0.05 && Math.abs(p.y - drag.p.y) < 0.05) return;
      // ดูดทั้งขอบซ้าย/บนและขอบขวา/ล่าง แล้วใช้ด้านที่ขยับน้อยกว่า
      let nx = snap(rx, "x", ids), ny = snap(ry, "y", ids);
      const ex = snap(rx + first.w, "x", ids) - first.w, ey = snap(ry + first.h, "y", ids) - first.h;
      if (snapOn && Math.abs(ex - rx) < Math.abs(nx - rx)) nx = ex;
      if (snapOn && Math.abs(ey - ry) < Math.abs(ny - ry)) ny = ey;
      const ax = nx - o0.x, ay = ny - o0.y;
      setLive({ ...cur, rooms: cur.rooms.map((r) => { const o = drag.o.find((x) => x.id === r.id); return o ? { ...r, x: clamp(o.x + ax, 0, W - r.w), y: clamp(o.y + ay, 0, H - r.h) } : r; }) });
    } else if (drag.t === "size") {
      const o = drag.o; let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
      if (drag.h.includes("w")) x1 = snap(p.x, "x", [o.id]); if (drag.h.includes("e")) x2 = snap(p.x, "x", [o.id]);
      if (drag.h.includes("n")) y1 = snap(p.y, "y", [o.id]); if (drag.h.includes("s")) y2 = snap(p.y, "y", [o.id]);
      setLive({ ...cur, rooms: cur.rooms.map((r) => (r.id === o.id ? { ...r, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(MIN_ROOM, Math.abs(x2 - x1)), h: Math.max(MIN_ROOM, Math.abs(y2 - y1)) } : r)) });
    } else if (drag.t === "open") {
      setLive({ ...cur, rooms: cur.rooms.map((r) => (r.id === drag.id ? { ...r, openings: r.openings.map((op, i) => (i === drag.i ? { ...op, ...nearestWall(r, p.x, p.y, op.width) } : op)) } : r)) });
    } else if (drag.t === "vx") {
      const pts = (cur.outline ?? fullOutline(W, H)).map((q, i) => (i === drag.i ? ([sg(p.x), sg(p.y)] as [number, number]) : q));
      setLive({ ...cur, outline: pts });
    }
    setGuides(g);
  }
  function onUp() {
    const drag = dragRef.current;
    if (!drag || !layout) return;
    dragRef.current = null; setGuides([]);
    const cur = (floor && drafts[floor.id]) || base!, ghost = ghostRef.current;
    if (drag.t === "new" && ghost && "w" in ghost && ghost.w >= 0.75 && ghost.h >= 0.75) {
      const s = (v: number, a: "x" | "y") => (snapOn ? snapValue(v, a, cur.rooms, []).v : v), x = s(ghost.x, "x"), y = s(ghost.y, "y");
      const r: EdRoom = { id: tmpId.current--, x, y, w: Math.max(0.75, s(ghost.x + ghost.w, "x") - x), h: Math.max(0.75, s(ghost.y + ghost.h, "y") - y), label: "ห้องใหม่", kind: "room", accent: "", usage: "", assignable: true, cut: null, openings: [] };
      commit({ ...cur, rooms: [...cur.rooms, r] }); setSel([r.id]);
    } else if (drag.t === "wall" && ghost && "x1" in ghost && Math.hypot(ghost.x2 - ghost.x1, ghost.y2 - ghost.y1) >= 0.5) commit({ ...cur, walls: [...cur.walls, ghost] });
    else if (liveRef.current) commit(liveRef.current);
    setGhost(null);
  }
  function onDbl(e: React.MouseEvent) {
    if (mode !== "outline" || locked || !layout) return;
    const d = (e.target as HTMLElement).dataset, p = pt(e);
    if (d.vx !== undefined) { if (outline.length > 3) commit({ ...layout, outline: outline.filter((_, i) => i !== Number(d.vx)) }); return; }
    const i = nearestEdge(outline, p.x, p.y), pts = [...outline]; pts.splice(i + 1, 0, [sg(p.x), sg(p.y)]);
    commit({ ...layout, outline: pts });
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
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([id]) => Number(id) !== floor.id)));
    pickFloor(b?.floors.find((x) => x.id !== floor.id)?.id ?? null);
  };
  const uploadBg = (file: File | undefined) => {
    if (!file || !floor) return;
    const fd = new FormData(); fd.set("file", file);
    run(() => uploadFloorBackground(floor.id, fd), "อัปโหลดรูปแปลนแล้ว"); setBgOn(true);
  };
  const removeBg = async () => {
    if (!floor || !(await confirm({ title: "เอารูปแปลนพื้นหลังออก?", description: `รูปแปลนของ ${floor.name} จะถูกลบออกจากระบบ ผังที่วาดไว้ไม่เปลี่ยน` }))) return;
    run(() => removeFloorBackground(floor.id), "เอารูปแปลนออกแล้ว");
  };

  const pc = (v: number, of: number) => `${(v / of) * 100}%`;
  const one = selRooms.length === 1 ? selRooms[0] : null;

  return (
    <div className="nxfp nx-enter">
      <div className="nxfp-head">
        <nav className="nxfp-path" aria-label="กำลังแก้ไข"><span className="nxfp-ttl">แก้ไขผัง{b ? ` · ${b.name}` : ""}{floor ? ` · ${floor.name.split(" · ")[0]}` : ""}</span></nav>
        <div className="nxfp-acts">
          <span className="nxfe-dirty" role="status">{dirty ? `ยังไม่ได้บันทึก ${dirtyIds.length} ชั้น` : "บันทึกครบแล้ว"}</span>
          <button className="nx-chip" onClick={() => setAddOpen(true)}>+ เพิ่มอาคาร</button>
          <button className="nx-chip" onClick={closeEditor}>ปิด</button>
          <button className="nxfp-btn" disabled={!dirty || pending} onClick={save}>{pending ? "กำลังบันทึก…" : "บันทึกผัง"}</button>
        </div>
      </div>

      {!b ? <div className="nxfp-box"><div className="nxfp-none">ยังไม่มีอาคาร — กด “เพิ่มอาคาร” เพื่อเริ่ม</div></div> : (
        <div className="nxfp-edlay">
          <div className="nxfp-col">
            <div className="nxfp-box">
              <div className="nxfp-form nxfp-formtop">
                <label>อาคาร
                  <Select aria-label="อาคาร" value={b.siteId} onChange={(e) => { const nb = buildings.find((x) => x.siteId === Number(e.target.value)); setSiteId(Number(e.target.value)); pickFloor(nb?.floors[0]?.id ?? null); }}>
                    {buildings.map((x) => <option key={x.siteId} value={x.siteId}>{x.name}</option>)}
                  </Select>
                </label>
              </div>
              <div className="nxfp-bh2"><span>{b.floors.length} ชั้น</span><button className="nx-chip" disabled={pending} onClick={() => run(() => createFloor(b.siteId), "เพิ่มชั้นแล้ว")}>+ เพิ่มชั้น</button></div>
              {[...b.floors].reverse().map((x) => {
                const n = (drafts[x.id]?.rooms ?? x.roomsRaw).length;
                return (
                  <button key={x.id} className="nxfp-rm" aria-pressed={x.id === floor?.id} onClick={() => pickFloor(x.id)}>
                    <span className="nxfp-el">{x.name}</span><small>{drafts[x.id] ? "แก้แล้ว · " : ""}{n ? `${n} ห้อง` : b.code === "115" && !drafts[x.id] ? "ผังเดิม" : "ยังไม่มีห้อง"}</small>
                  </button>
                );
              })}
              {b.floors.length === 0 && <div className="nxfp-none">ยังไม่มีชั้น — กด “เพิ่มชั้น”</div>}
              {floor && (
                <div className="nxfp-form nxfp-formtop">
                  <div className="nxfp-row">
                    <button className="nx-chip" onClick={renameFloor}>เปลี่ยนชื่อชั้น</button>
                    <button className="nx-chip crit" onClick={removeFloor}>ลบชั้น</button>
                  </div>
                  {b.floors.length > 1 && !locked && (
                    <label>คัดลอกผังจากชั้นอื่น
                      <Select aria-label="คัดลอกผังจากชั้นอื่น" value="" onChange={(e) => { if (e.target.value) void copyFrom(Number(e.target.value)); }}>
                        <option value="">เลือกชั้นต้นแบบ…</option>
                        {b.floors.filter((x) => x.id !== floor.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </Select>
                    </label>
                  )}
                </div>
              )}
            </div>
            {floor && (
              <div className="nxfp-box">
                <div className="nxfp-bh2"><span>รูปแปลนพื้นหลัง</span></div>
                <div className="nxfp-form">
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { uploadBg(e.target.files?.[0]); e.target.value = ""; }} />
                  {floor.bgUrl ? (
                    <>
                      <label className="chk"><input type="checkbox" checked={bgOn} onChange={(e) => setBgOn(e.target.checked)} />แสดงรูปแปลนใต้กระดาน</label>
                      {layout && <label>ความเข้มของรูป
                        <input type="range" className="nxfe-range" min={10} max={100} step={5} value={Math.round(layout.bgOpacity * 100)} onChange={(e) => setLive({ ...layout, bgOpacity: Number(e.target.value) / 100 })} onPointerUp={commitLive} onKeyUp={commitLive} onBlur={commitLive} />
                      </label>}
                      <div className="nxfp-row">
                        <button className="nx-chip" disabled={pending} onClick={() => fileRef.current?.click()}>เปลี่ยนรูป</button>
                        <button className="nx-chip crit" disabled={pending} onClick={removeBg}>เอารูปออก</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="nx-note">ไม่บังคับ — วางรูปแปลนของชั้นไว้ใต้กระดานเพื่อวาดห้องทับตามแนวเดิม (PNG, JPG, WebP ไม่เกิน 8MB)</p>
                      <button className="nx-chip nxfp-wide" disabled={pending} onClick={() => fileRef.current?.click()}>อัปโหลดรูปแปลน</button>
                    </>
                  )}
                </div>
              </div>
            )}
            <BuildingSettings key={b.siteId} b={b} pending={pending} dirty={dirty} onSave={(d) => run(() => updateBuildingShape(b.siteId, d), "บันทึกรูปทรงแล้ว")} />
          </div>

          <section className="nxfp-stage" aria-label="กระดานวาดผัง">
            <div className="nxfp-tb nxfe-tb">
              <div className="nx-seg" role="group" aria-label="เครื่องมือ">
                {MODES.map((m) => <button key={m.v} aria-pressed={mode === m.v} onClick={() => { setMode(m.v); setSelWall(-1); }}>{m.l}</button>)}
              </div>
              {mode === "door" && (
                <Select aria-label="ชนิดประตูหรือหน้าต่างที่จะวาง" value={openType} onChange={(e) => setOpenType(e.target.value)}>
                  {OPENING_CATALOG.map((o) => <option key={o.type} value={o.type}>{o.label}</option>)}
                </Select>
              )}
              <button className="nx-chip" disabled={!hist.undo.length} onClick={undo}>เลิกทำ</button>
              <button className="nx-chip" disabled={!hist.redo.length} onClick={redo}>ทำซ้ำ</button>
              <button className="nx-chip nxfe-tog" aria-pressed={snapOn} onClick={() => setSnapOn(!snapOn)}>ดูดเข้าแนว</button>
              <span className="nxfe-stat">{rooms.length} ห้อง · {layout?.walls.length ?? 0} ผนังกั้น</span>
            </div>
            {floor && layout ? (
              <div className="nxfp-pan">
                <div className={`nxfp-board nxfe-board m-${mode}`} ref={boardRef} style={{ aspectRatio: String(W / H), backgroundSize: `${100 / W}% ${100 / H}%` }}
                  onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDbl}>
                  {floor.bgUrl && bgOn && <div className="nxfe-bg" aria-hidden="true" style={{ backgroundImage: `url("${floor.bgUrl}")`, opacity: layout.bgOpacity }} />}
                  {preview.map((r, i) => <div key={`pv${i}`} aria-hidden="true" className={`nxfp-er pv${r.accent ? ` acc k-${ACCENT_KEY[r.accent]}` : ""}`} style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}>{r.label}</div>)}
                  {preview.length > 0 && (
                    <div className="nxfp-seed">
                      <span>ชั้นนี้ยังใช้ผังเดิมที่ฝังในระบบ — นำเข้าก่อนจึงแก้ไขได้</span>
                      <button className="nx-chip" disabled={pending} onClick={() => run(() => seedFloorRoomsFromConfig(floor.id, floor.floorNo), "นำเข้าผังเดิมแล้ว")}>นำเข้าผังนี้เพื่อแก้ไข</button>
                    </div>
                  )}
                  {rooms.map((r) => {
                    const on = sel.includes(r.id), tint = usageTint(r.usage), acc = r.accent && ACCENT_KEY[r.accent];
                    const clip = r.cut ? `polygon(${roomPolygon(r.cut).map(([x, y]) => `${x * 100}% ${y * 100}%`).join(",")})` : undefined;
                    return (
                      <div key={r.id} data-room={r.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`ห้อง ${r.label || "(ไม่มีชื่อ)"} ${fmtM(r.w)} × ${fmtM(r.h)} เมตร`}
                        className={`nxfe-rm${acc ? ` k-${acc}` : ""}${on ? " sel" : ""}`} style={{ left: pc(r.x, W), top: pc(r.y, H), width: pc(r.w, W), height: pc(r.h, H), ...(tint && !acc ? { ["--c" as string]: tint } : {}) }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(e.shiftKey ? [...new Set([...sel, r.id])] : [r.id]); setSelWall(-1); } }}>
                        <i className="bg" aria-hidden="true" style={{ clipPath: clip }} />
                        <span>{r.label}<small>{fmtM(r.w)} × {fmtM(r.h)} ม.</small></span>
                        {on && sel.length === 1 && mode === "room" && HANDLES.map((h) => <i key={h.m} className="h" data-h={h.m} aria-hidden="true" style={{ left: `${h.l}%`, top: `${h.t}%`, cursor: h.c }} />)}
                      </div>
                    );
                  })}
                  <svg className="nxfe-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                    {(mode === "outline" || layout.outline) && <polygon className="out" points={outline.map((p) => p.join(",")).join(" ")} />}
                    {rooms.map((r) => <polygon key={r.id} className={`edge${sel.includes(r.id) ? " sel" : ""}`} points={roomPolygon(r.cut).map(([x, y]) => `${r.x + x * r.w},${r.y + y * r.h}`).join(" ")} />)}
                    {layout.walls.map((w, i) => <line key={i} className={`wall${i === selWall ? " sel" : ""}`} data-wall={i} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} />)}
                    {rooms.flatMap((r) => r.openings.map((o, i) => {
                      const p = openingPoint(r, o), L = o.width / 2, def = OPENING_BY_TYPE[o.type];
                      return <line key={`${r.id}-${i}`} className={`open${def?.door ? "" : " win"}`} data-room={r.id} data-open={i} x1={p.x - p.dx * L} y1={p.y - p.dy * L} x2={p.x + p.dx * L} y2={p.y + p.dy * L} />;
                    }))}
                    {mode === "outline" && outline.map((p, i) => <circle key={i} className="vx" data-vx={i} cx={p[0]} cy={p[1]} r={0.32} />)}
                    {guides.map((g, i) => (g.axis === "x" ? <line key={i} className="guide" x1={g.v} y1={0} x2={g.v} y2={H} /> : <line key={i} className="guide" x1={0} y1={g.v} x2={W} y2={g.v} />))}
                    {ghost && ("w" in ghost ? <rect className="ghost" x={ghost.x} y={ghost.y} width={ghost.w} height={ghost.h} /> : <line className="wall sel" x1={ghost.x1} y1={ghost.y1} x2={ghost.x2} y2={ghost.y2} />)}
                  </svg>
                  {ghost && "w" in ghost && <div className="nxfe-size" style={{ left: pc(ghost.x, W), top: pc(ghost.y, H) }}>{fmtM(ghost.w)} × {fmtM(ghost.h)} ม.</div>}
                </div>
                <p className="nxfe-hint">{MODES.find((m) => m.v === mode)!.hint}</p>
              </div>
            ) : <div className="nxfp-none">เลือกหรือเพิ่มชั้นก่อน</div>}
          </section>

          <div className="nxfp-col">
            <div className="nxfp-box">
              {!layout || locked ? <><div className="nxfp-bh2"><span>ยังไม่ได้เลือก</span></div><div className="nxfp-none nxfp-noline">เลือกชั้นที่แก้ไขได้ก่อน</div></>
                : selWall >= 0 && layout.walls[selWall] ? (
                  <><div className="nxfp-bh2"><span>ผนังกั้น</span></div>
                    <div className="nxfp-form">
                      <p className="nx-note">ยาว {fmtM(Math.hypot(layout.walls[selWall].x2 - layout.walls[selWall].x1, layout.walls[selWall].y2 - layout.walls[selWall].y1))} ม.</p>
                      <button className="nx-chip crit nxfp-wide" onClick={removeSel}>ลบผนังนี้</button>
                    </div></>
                ) : selRooms.length > 1 ? (
                  <><div className="nxfp-bh2"><span>เลือก {selRooms.length} ห้อง</span></div>
                    <div className="nxfp-form">
                      <div className="two">
                        {([["l", "ชิดซ้าย"], ["r", "ชิดขวา"], ["t", "ชิดบน"], ["b", "ชิดล่าง"], ["h", "กระจายแนวนอน"], ["v", "กระจายแนวตั้ง"]] as [AlignKind, string][]).map(([k, l]) => <button key={k} className="nx-chip nxfp-wide" disabled={(k === "h" || k === "v") && selRooms.length < 3} onClick={() => align(k)}>{l}</button>)}
                      </div>
                      <div className="two"><button className="nx-chip nxfp-wide" onClick={duplicate}>ทำสำเนา</button><button className="nx-chip crit nxfp-wide" onClick={removeSel}>ลบที่เลือก</button></div>
                    </div></>
                ) : one ? (
                  <RoomForm key={one.id} r={one} W={W} H={H} change={(p) => setRooms((r) => ({ ...r, ...p }), [one.id])}
                    tweak={(p) => setLive({ ...layout, rooms: layout.rooms.map((r) => (r.id === one.id ? { ...r, ...p } : r)) })} commitLive={commitLive} onDuplicate={duplicate} onDelete={removeSel} />
                ) : mode === "outline" ? (
                  <><div className="nxfp-bh2"><span>ขอบอาคาร · {outline.length} จุด</span></div>
                    <div className="nxfp-form">
                      <p className="nx-note">{layout.outline ? "ชั้นนี้ตั้งเส้นรอบอาคารเอง" : "ยังเป็นสี่เหลี่ยมเต็มแผ่นชั้น"}</p>
                      <button className="nx-chip nxfp-wide" disabled={!layout.outline} onClick={() => commit({ ...layout, outline: null })}>คืนเป็นสี่เหลี่ยมเต็มแผ่น</button>
                    </div></>
                ) : <><div className="nxfp-bh2"><span>ยังไม่ได้เลือก</span></div><div className="nxfp-none nxfp-noline">กดห้องเพื่อแก้ชื่อ ประเภท ขนาด และประตู</div></>}
            </div>
            <div className="nxfp-box">
              <div className="nxfp-bh2"><span>ห้องในชั้นนี้ · {rooms.length}</span></div>
              <div className="nxfp-list">
                {rooms.map((r) => (
                  <button key={r.id} className="nxfp-rm" aria-pressed={sel.includes(r.id)} onClick={() => { setSel([r.id]); setSelWall(-1); }}>
                    <span className="nxfp-el">{r.label || "(ไม่มีชื่อ)"}</span><small>{ROOM_KIND_OPTIONS.find((k) => k.v === r.kind)?.l ?? "ห้อง"}</small>
                  </button>
                ))}
                {rooms.length === 0 && <div className="nxfp-none">ยังไม่มีห้อง — ลากวาดบนกระดาน</div>}
              </div>
            </div>
            <div className="nxfp-box">
              <div className="nxfp-bh2"><span>คีย์ลัด</span></div>
              <ul className="nxfe-keys">
                <li><b>ลูกศร</b> เลื่อนทีละ 0.25 ม. · <b>Shift+คลิก</b> เลือกหลายห้อง</li>
                <li><b>Ctrl+D</b> ทำสำเนา · <b>Delete</b> ลบ · <b>Esc</b> เลิกเลือก</li>
                <li><b>Ctrl+Z</b> เลิกทำ · <b>Ctrl+Y</b> ทำซ้ำ · <b>Ctrl+S</b> บันทึกผัง</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {addOpen && <AddBuildingDialog onClose={() => setAddOpen(false)} onCreated={(id) => { setSiteId(id); pickFloor(null); router.refresh(); }} />}
      {dialog}{promptDialog}
    </div>
  );
}

/** ช่องตัวเลข (เมตร) — พิมพ์ได้อิสระ ยืนยันเมื่อออกจากช่องหรือกด Enter */
function Num({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit: (v: number) => void }) {
  const [s, setS] = useState(fmtM(value));
  useEffect(() => { setS(fmtM(value)); }, [value]);
  const done = () => { const n = Number(s); if (s.trim() && Number.isFinite(n) && Math.abs(clamp(n, min, max) - value) > 1e-6) onCommit(clamp(n, min, max)); else setS(fmtM(value)); };
  return <label>{label}<input type="number" inputMode="decimal" step={GRID} min={min} max={max} value={s} onChange={(e) => setS(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>;
}

function RoomForm({ r, W, H, change, tweak, commitLive, onDuplicate, onDelete }: {
  r: EdRoom; W: number; H: number; change: (p: Partial<EdRoom>) => void; tweak: (p: Partial<EdRoom>) => void; commitLive: () => void; onDuplicate: () => void; onDelete: () => void;
}) {
  const [label, setLabel] = useState(r.label);
  useEffect(() => { setLabel(r.label); }, [r.label]);
  const setOpen = (i: number, p: Partial<EdOpening>, liveOnly = false) => {
    const openings = r.openings.map((o, k) => {
      if (k !== i) return o;
      const n = { ...o, ...p }, len = n.side === "n" || n.side === "s" ? r.w : r.h;
      return { ...n, pos: clampOpeningPos(n.pos, n.width, len) };
    });
    (liveOnly ? tweak : change)({ openings });
  };
  const slide = { onPointerUp: commitLive, onKeyUp: commitLive, onBlur: commitLive };
  return (
    <>
      <div className="nxfp-bh2"><span>ห้องที่เลือก</span></div>
      <div className="nxfp-form">
        <label>ชื่อห้อง
          <input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== r.label && change({ label })} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        </label>
        <div className="two">
          <label>ชนิด<Select aria-label="ชนิด" value={r.kind} onChange={(e) => change({ kind: e.target.value })}>{ROOM_KIND_OPTIONS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}</Select></label>
          <label>ประเภทการใช้งาน<Select aria-label="ประเภทการใช้งาน" value={r.usage} onChange={(e) => change({ usage: e.target.value })}>{ROOM_USAGES.map((u) => <option key={u.v} value={u.v}>{u.l}</option>)}</Select></label>
        </div>
        <div className="two">
          <Num label="กว้าง (ม.)" value={r.w} min={MIN_ROOM} max={W - r.x} onCommit={(w) => change({ w })} />
          <Num label="ลึก (ม.)" value={r.h} min={MIN_ROOM} max={H - r.y} onCommit={(h) => change({ h })} />
          <Num label="ห่างขอบซ้าย (ม.)" value={r.x} min={0} max={W - r.w} onCommit={(x) => change({ x })} />
          <Num label="ห่างขอบบน (ม.)" value={r.y} min={0} max={H - r.h} onCommit={(y) => change({ y })} />
        </div>
        <div className="two">
          <label>สีเน้น<Select aria-label="สีเน้น" value={r.accent} onChange={(e) => change({ accent: e.target.value })}>{ROOM_ACCENT_OPTIONS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}</Select></label>
          <label>ตัดมุม (ห้องตัวแอล)
            <Select aria-label="ตัดมุม (ห้องตัวแอล)" value={r.cut?.c ?? ""} onChange={(e) => change({ cut: e.target.value ? { c: e.target.value as Corner, cw: r.cut?.cw ?? 0.4, ch: r.cut?.ch ?? 0.4 } : null })}>
              <option value="">ไม่ตัด</option>{CORNERS.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
            </Select>
          </label>
        </div>
        {r.cut && (
          <div className="two">
            <label>ส่วนที่ตัด กว้าง {fmtM(r.cut.cw * r.w)} ม.<input type="range" className="nxfe-range" min={10} max={90} step={5} value={Math.round(r.cut.cw * 100)} onChange={(e) => tweak({ cut: { ...r.cut!, cw: Number(e.target.value) / 100 } })} {...slide} /></label>
            <label>ส่วนที่ตัด ลึก {fmtM(r.cut.ch * r.h)} ม.<input type="range" className="nxfe-range" min={10} max={90} step={5} value={Math.round(r.cut.ch * 100)} onChange={(e) => tweak({ cut: { ...r.cut!, ch: Number(e.target.value) / 100 } })} {...slide} /></label>
          </div>
        )}
        <label className="chk"><input type="checkbox" checked={r.assignable} onChange={(e) => change({ assignable: e.target.checked })} />เก็บอุปกรณ์ได้ (เลือกห้องนี้เป็นที่ตั้งอุปกรณ์ได้)</label>
      </div>
      <div className="nxfp-bh2"><span>ประตูและหน้าต่าง · {r.openings.length}</span><button className="nx-chip" onClick={() => change({ openings: [...r.openings, { side: (["s", "n", "e", "w"] as Side[])[r.openings.length % 4], pos: 0.5, type: "door", width: OPENING_BY_TYPE.door.w }] })}>+ เพิ่ม</button></div>
      <div className="nxfp-form">
        {r.openings.length === 0 && <p className="nx-note">ยังไม่ได้ตั้ง — ฉาก 3 มิติใช้ประตูกลางผนังด้านที่หันเข้าทางเดินให้อัตโนมัติ</p>}
        {r.openings.map((o, i) => (
          <div key={i} className="nxfe-op">
            <Select aria-label={`ชนิดของช่องเปิดที่ ${i + 1}`} value={o.type} onChange={(e) => setOpen(i, { type: e.target.value, width: OPENING_BY_TYPE[e.target.value].w })}>{OPENING_CATALOG.map((d) => <option key={d.type} value={d.type}>{d.label}</option>)}</Select>
            <button className="nx-chip crit" aria-label={`ลบช่องเปิดที่ ${i + 1}`} onClick={() => change({ openings: r.openings.filter((_, k) => k !== i) })}>ลบ</button>
            <div className="two">
              <label>ผนัง<Select aria-label="ผนัง" value={o.side} onChange={(e) => setOpen(i, { side: e.target.value as Side })}>{SIDES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</Select></label>
              <Num label="กว้าง (ม.)" value={o.width} min={OPENING_MIN_W} max={OPENING_MAX_W} onCommit={(width) => setOpen(i, { width })} />
            </div>
            <label>ตำแหน่งตามแนวผนัง<input type="range" className="nxfe-range" min={0} max={100} value={Math.round(o.pos * 100)} onChange={(e) => setOpen(i, { pos: Number(e.target.value) / 100 }, true)} {...slide} /></label>
          </div>
        ))}
        <div className="two"><button className="nx-chip nxfp-wide" onClick={onDuplicate}>ทำสำเนา</button><button className="nx-chip crit nxfp-wide" onClick={onDelete}>ลบห้องนี้</button></div>
      </div>
    </>
  );
}

function BuildingSettings({ b, pending, dirty, onSave }: { b: BuildingDTO; pending: boolean; dirty: boolean; onSave: (d: { shape?: string; buildingW?: number; buildingH?: number; defaultFloors?: number }) => void }) {
  const [shape, setShape] = useState(b.shape ?? "block");
  const [w, setW] = useState(String(b.buildingW || BUILDING.w));
  const [h, setH] = useState(String(b.buildingH || BUILDING.h));
  const [floors, setFloors] = useState(String(b.defaultFloors ?? (b.floors.length || 1)));
  const num = (s: string) => { const n = Number(s); return Number.isFinite(n) && n > 0 ? n : undefined; };
  return (
    <div className="nxfp-box">
      <div className="nxfp-bh2"><span>รูปทรงอาคาร</span></div>
      <div className="nxfp-form">
        <label>โมเดลตึก<Select aria-label="โมเดลตึก" value={shape} onChange={(e) => setShape(e.target.value)}>{SHAPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select></label>
        <div className="two">
          <label>กว้าง (ม.)<input type="number" min={1} value={w} onChange={(e) => setW(e.target.value)} /></label>
          <label>ลึก (ม.)<input type="number" min={1} value={h} onChange={(e) => setH(e.target.value)} /></label>
        </div>
        <label>จำนวนชั้น<input type="number" min={1} value={floors} onChange={(e) => setFloors(e.target.value)} /></label>
        {dirty && <p className="nx-note">บันทึกผังก่อน จึงเปลี่ยนรูปทรงและขนาดอาคารได้ (ผังที่ยังไม่บันทึกคิดตามขนาดเดิม)</p>}
        <button className="nx-chip nxfp-wide" disabled={pending || dirty} onClick={() => onSave({ shape, buildingW: num(w), buildingH: num(h), defaultFloors: num(floors) })}>บันทึกรูปทรง</button>
      </div>
    </div>
  );
}
