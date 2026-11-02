"use client";

import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";
import { useConfirm } from "@/components/ui/use-confirm";
import { nxFontVars } from "@/styles/nx-fonts";
import { createMediaUploadTicket } from "@/lib/actions/signage";
import { type DrawLayer, type InkStroke, type LedLayer, type Ori, type Pos, type ShapeKind, type ShapeLayer, type SlideDoc, type SlideLayer, type TextLayer, MAX_INK_NUMBERS, SHAPE_KINDS, SLIDE_REF, TEMPLATE_KEYS, nextLayerId, validateSlideDoc } from "@/lib/signage/slide-doc.pure";
import { TEMPLATES, templateDoc } from "@/lib/signage/slide-templates.pure";
import { type AssetResolver, EXIT_SEC, enterEndMs, fitScale, hasExit, rgba, textStyle } from "@/lib/signage/slide-render.pure";
import {
  type Guide, type Handle, type Hist, HIST_MAX, alignToCanvas, copyLayout, eraseInk, extendInk, histInit, histRedo, histUndo, layoutTargetNote, moveLayer, newDrawLayer, newImageLayer, newLedLayer, newShapeLayer, newTextLayer, placeLayer, resizeBox, snapMove,
} from "@/lib/signage/slide-edit.pure";
import { slideFontClass } from "@/lib/signage/slide-fonts";
import { SlideCanvas, SlideThumb } from "./slide-canvas";
import { type ColorKey, ColorPicker, InkPanel, MotionPanel, PropsPanel } from "./slide-editor-props";
import { uploadWithProgress } from "./signage-upload";
import "@/styles/nx-theme.css";
import "./slide-editor.css";

// ตัวแก้ไขสไลด์ข้อความแบบเต็มจอ — แบบที่ผู้ใช้อนุมัติ docs/mockups/signage-editor.src.html (ตรรกะยกมาจาก mockup)
// ประวัติ: live = เปลี่ยนค่าที่เห็นอย่างเดียว · commit = ลงประวัติเลิกทำ 1 ขั้น (ลาก/พิมพ์จบ)
// handler ของ pointer/คีย์บอร์ดอ่านสถานะจาก ref เสมอ (กับดัก: pointerup มาก่อน React render แล้วอ่าน state เก่า)

const MAX_IMG_BYTES = 50 * 1024 * 1024;
const SHAPE_ICON: Record<ShapeKind, [string, string]> = { rect: ["▭", "สี่เหลี่ยม"], circle: ["◯", "วงกลม"], tri: ["△", "สามเหลี่ยม"], star: ["☆", "ดาว"], line: ["╱", "เส้นตรง"], arrow: ["→", "ลูกศร"] };
const LAYER_ICON: Record<SlideLayer["type"], string> = { text: "T", image: "▣", shape: "◇", draw: "✎", led: "⠿" };
type Tool = "move" | "pen" | "erase";
type Act = { kind: "move" | "r" | Handle; id: number; start: Pos; pt: { x: number; y: number }; size: number; h: number; moved: boolean; typeOnClick: boolean };

export function SlideEditor({ title, initial, initialUrls, screens, onDone, onCancel }: {
  title: string; initial: SlideDoc; initialUrls: Record<string, string>;
  /** จอในปลายทางของสื่อนี้ — บอกว่าแบบจอนอน/จอตั้งจะขึ้นจอไหน */
  screens: { name: string; portrait: boolean }[];
  onDone: (doc: SlideDoc, urls: Record<string, string>) => void; onCancel: () => void;
}) {
  const [h, setH] = useState<Hist>(() => histInit(initial));
  const hRef = useRef(h);
  const committed = useRef(initial);
  const [ori, setOri] = useState<Ori>("land");
  const [sel, setSel] = useState<number | null>(null);
  const selRef = useRef<number | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>(initialUrls);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const [typing, setTyping] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("move");
  const [tab, setTab] = useState<"style" | "motion">("style");
  const [preview, setPreview] = useState<{ key: number; exitInMs: number | null } | null>(null);
  const previewT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pen, setPen] = useState({ w: 10, c: "#b3121b" });
  const [eraseW, setEraseW] = useState(40);
  const inking = useRef<{ id: number } | null>(null);
  const [lyDrag, setLyDrag] = useState<{ id: number; over: number | null } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [cp, setCp] = useState<{ key: ColorKey; rect: DOMRect; value: string } | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [stage, setStage] = useState({ w: 800, h: 450 });
  const stageRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<"layer" | "bg">("layer");
  const act = useRef<Act | null>(null);
  const nudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const doc = h.present;
  const setHist = (n: Hist) => { hRef.current = n; setH(n); };
  const live = useCallback((fn: (d: SlideDoc) => SlideDoc) => setHist({ ...hRef.current, present: fn(hRef.current.present) }), []);
  const commit = useCallback(() => {
    const x = hRef.current;
    if (x.present === committed.current) return;
    setHist({ past: [...x.past, committed.current].slice(-HIST_MAX), present: x.present, future: [] });
    committed.current = x.present;
  }, []);
  const change = useCallback((fn: (d: SlideDoc) => SlideDoc) => { live(fn); commit(); }, [live, commit]);
  const undo = () => { commit(); const n = histUndo(hRef.current); committed.current = n.present; setHist(n); };
  const redo = () => { commit(); const n = histRedo(hRef.current); committed.current = n.present; setHist(n); };
  const pick = (id: number | null) => { selRef.current = id; setSel(id); };
  const patchLayer = (isLive: boolean) => (fn: (l: SlideLayer) => SlideLayer) => {
    const id = selRef.current;
    if (id === null) return;
    (isLive ? live : change)((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? fn(l) : l)) }));
  };

  // ── ขนาดผืนงาน ──
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const upd = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [RW, RH] = SLIDE_REF[ori];
  const s = zoom ?? fitScale(ori, Math.max(1, stage.w - 48), Math.max(1, stage.h - 48));
  const scaleRef = useRef(s);
  scaleRef.current = s;

  // ความสูงที่วาดจริงของแต่ละชั้น (กรอบเลือก/จัดวาง/เส้นนำแนว) — วัดหลังวาดทุกครั้ง เปลี่ยนเมื่อค่าต่างเท่านั้น
  useLayoutEffect(() => {
    const root = docRef.current;
    if (!root) return;
    const next: Record<number, number> = {};
    root.querySelectorAll<HTMLElement>("[data-id]").forEach((el) => { next[Number(el.dataset.id)] = el.offsetHeight; });
    const same = Object.keys(next).length === Object.keys(heights).length && Object.entries(next).every(([k, v]) => heights[Number(k)] === v);
    if (!same) setHeights(next);
  });

  const resolve: AssetResolver = (src) => ("builtin" in src ? "/semed-logo.png" : urls[src.path] ?? null);
  const L = (id: number | null) => (id === null ? null : hRef.current.present.layers.find((l) => l.id === id) ?? null);

  // ── เล่นตัวอย่าง: เข้าครบ + ค้างให้เห็น 1.5 วิ แล้วเล่นตอนออก ──
  const playPreview = () => {
    if (previewT.current) clearTimeout(previewT.current);
    const d = hRef.current.present, exit = hasExit(d) ? EXIT_SEC * 1000 : 0, total = enterEndMs(d) + 1500 + exit;
    pick(null);
    setPreview({ key: Date.now(), exitInMs: exit ? total : null });
    previewT.current = setTimeout(() => setPreview(null), total + 200);
  };
  useEffect(() => () => { if (previewT.current) clearTimeout(previewT.current); }, []);

  // ── ปากกา / ยางลบ: วาดลงชั้นลายเส้นชั้นเดียว · ลากอยู่ = live, ปล่อยเมาส์ = ลงประวัติ 1 ขั้น ──
  const setInk = useCallback((id: number, o: Ori, fn: (s: InkStroke[]) => InkStroke[]) => {
    live((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id && l.type === "draw" ? { ...l, ink: { ...l.ink, [o]: fn(l.ink[o]) } } : l)) }));
  }, [live]);
  const inkAt = (e: { clientX: number; clientY: number }, id: number) => {
    const p = docPt(e);
    if (tool === "erase") { setInk(id, ori, (s) => eraseInk(s, Math.round(p.x), Math.round(p.y), eraseW / 2)); return; }
    setInk(id, ori, (s) => {
      const last = s[s.length - 1];
      const pts = extendInk(last.pts, Math.round(p.x), Math.round(p.y));
      return pts === last.pts ? s : [...s.slice(0, -1), { ...last, pts }];
    });
  };
  const startInk = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = hRef.current.present;
    let lay = cur.layers.find((l): l is DrawLayer => l.type === "draw");
    if (tool === "erase" && !lay) return;
    if (lay?.locked) { setErr("ชั้นลายเส้นล็อกอยู่ — ปลดล็อกก่อนจึงวาดได้"); return; }
    if (tool === "pen" && !lay && cur.layers.length >= 40) { setErr("ใส่ได้ไม่เกิน 40 ชั้น"); return; }
    if (tool === "pen" && lay && lay.ink.land.concat(lay.ink.port).reduce((n, s) => n + s.pts.length, 0) >= MAX_INK_NUMBERS) { setErr("ลายเส้นยาวเกินไป ลบบางส่วนก่อน"); return; }
    if (!lay) { lay = newDrawLayer(nextLayerId(cur)); const add = lay; live((d) => ({ ...d, layers: [...d.layers, add] })); }
    if (lay.hidden) live((d) => ({ ...d, layers: d.layers.map((l) => (l.id === lay!.id ? { ...l, hidden: false } : l)) }));
    setErr("");
    e.preventDefault();
    inking.current = { id: lay.id };
    stageRef.current!.setPointerCapture(e.pointerId);
    const p = docPt(e), x = Math.round(p.x), y = Math.round(p.y);
    if (tool === "pen") setInk(lay.id, ori, (s) => [...s, { c: pen.c, w: pen.w, pts: [x, y, x, y] }]);
    else inkAt(e, lay.id);
  };
  const changeTool = (t: Tool) => { setTool(t); if (t !== "move") pick(null); };

  // ── ลาก / ย่อขยาย / หมุน ──
  const docPt = (e: { clientX: number; clientY: number }) => {
    const r = docRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scaleRef.current, y: (e.clientY - r.top) / scaleRef.current };
  };
  const onStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.closest(".nxsle-zoom, .nxsle-hint, .nxsle-type") || preview) return;
    if (typing !== null) { commit(); setTyping(null); }
    if (tool !== "move") { startInk(e); return; }
    const hEl = t.closest<HTMLElement>("[data-h]");
    const lay = t.closest<HTMLElement>("[data-id]");
    if (!hEl && !lay) { pick(null); return; }
    const id = hEl ? selRef.current! : Number(lay!.dataset.id);
    const l = L(id);
    if (!l) return;
    const wasSel = selRef.current === id;
    if (!wasSel) pick(id);
    if (l.locked) return;
    e.preventDefault();
    // คลิกตัวอักษรของชิ้นที่เลือกอยู่แล้ว (ไม่ลาก) = พิมพ์ทันที
    act.current = { kind: hEl ? (hEl.dataset.h as Act["kind"]) : "move", id, start: { ...l[ori] }, pt: docPt(e), size: l.type === "text" ? l.size : 0, h: heights[id] ?? 100, moved: false, typeOnClick: wasSel && !hEl && l.type === "text" };
    stageRef.current!.setPointerCapture(e.pointerId);
  };
  const onStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (inking.current) { inkAt(e, inking.current.id); return; }
    const a = act.current;
    if (!a) return;
    const pt = docPt(e);
    const dx = pt.x - a.pt.x, dy = pt.y - a.pt.y, s0 = a.start;
    if (!a.moved && (Math.abs(dx) + Math.abs(dy)) * scaleRef.current < 4) return; // เมาส์สั่นตอนคลิก ไม่นับเป็นการลาก
    a.moved = true;
    let p: Pos = { ...s0 };
    let size: number | null = null;
    if (a.kind === "move") {
      const others = hRef.current.present.layers.filter((l) => l.id !== a.id && !l.hidden && l.type !== "draw").map((l) => l[ori]);
      const box = { x: s0.x + dx, y: s0.y + dy, w: s0.w, h: a.h };
      const r = e.altKey ? { x: Math.round(box.x), y: Math.round(box.y), guides: [] } : snapMove(box, others, ori, 8 / scaleRef.current);
      p = { ...s0, x: r.x, y: r.y };
      setGuides(r.guides);
    } else if (a.kind !== "r") {
      const r = resizeBox(s0, a.h, a.kind, dx, dy, e.shiftKey);
      p = r.pos;
      if (r.f !== null && a.size) size = Math.max(8, Math.min(600, Math.round(a.size * r.f)));
    } else {
      const cx = s0.x + s0.w / 2, cy = s0.y + a.h / 2;
      let deg = (Math.atan2(pt.y - cy, pt.x - cx) * 180) / Math.PI + 90;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      p.r = Math.round(((deg + 540) % 360) - 180);
    }
    live((d) => ({ ...d, layers: d.layers.map((l) => (l.id === a.id ? ({ ...l, [ori]: p, ...(size !== null && l.type === "text" ? { size } : {}) } as SlideLayer) : l)) }));
  };
  const onStageUp = () => {
    if (inking.current) { inking.current = null; commit(); return; }
    const a = act.current;
    act.current = null;
    setGuides([]);
    if (a?.moved) commit();
    else if (a?.typeOnClick) setTyping(a.id);
  };

  // ── ลากสลับชั้น: จับที่ ⋮⋮ · อ่านลำดับจาก ref ตอนปล่อย (pointerup อาจมาก่อน render) ──
  const lyOver = useRef<number | null>(null);
  const onLyDown = (e: React.PointerEvent<HTMLButtonElement>, id: number) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    lyOver.current = null;
    setLyDrag({ id, over: null });
  };
  const onLyMove = (e: React.PointerEvent<HTMLButtonElement>, id: number) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-ly]");
    const over = row ? Number(row.dataset.ly) : null;
    if (over === lyOver.current) return;
    lyOver.current = over;
    setLyDrag({ id, over });
  };
  const onLyUp = (id: number) => {
    const over = lyOver.current;
    lyOver.current = null;
    setLyDrag(null);
    if (over !== null && over !== id) change((d) => placeLayer(d, id, over));
  };

  // ── ปุ่มลัด ──
  const removeSel = () => { const id = selRef.current; if (id === null) return; change((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) })); pick(null); };
  const dupSel = () => {
    const l = L(selRef.current);
    if (!l || l.type === "draw") return;
    const id = nextLayerId(hRef.current.present);
    const c = { ...structuredClone(l), id, name: `${l.name} (สำเนา)`.slice(0, 60), locked: false };
    c.land = { ...c.land, x: c.land.x + 30, y: c.land.y + 30 };
    c.port = { ...c.port, x: c.port.x + 30, y: c.port.y + 30 };
    change((d) => ({ ...d, layers: [...d.layers, c] }));
    pick(id);
  };
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest?.("input, textarea, select, [role='dialog'][aria-label='เลือกสี']")) return;
    if (t.closest?.("[data-ly-grip]") && e.key.startsWith("Arrow")) return; // ลูกศรบน ⋮⋮ = สลับลำดับชั้น
    if (document.querySelector("[role='alertdialog']")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if (e.key === "Escape") { pick(null); setTool("move"); return; }
    const l = L(selRef.current);
    if (!l || l.locked) return;
    if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); dupSel(); return; }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeSel(); return; }
    if (l.type === "draw") return;
    const mv = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!mv) return;
    e.preventDefault();
    const st = e.shiftKey ? 10 : 1;
    patchLayer(true)((x) => ({ ...x, [ori]: { ...x[ori], x: x[ori].x + mv[0] * st, y: x[ori].y + mv[1] * st } }) as SlideLayer);
    if (nudgeTimer.current) clearTimeout(nudgeTimer.current);
    nudgeTimer.current = setTimeout(commit, 400);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); if (nudgeTimer.current) clearTimeout(nudgeTimer.current); };
  }, []);

  // ── สี ──
  const getColor = (k: ColorKey): string => {
    if (k === "pen") return pen.c;
    const d = hRef.current.present;
    if (k === "bg.c1" || k === "bg.c2") return d.bg.kind === "solid" ? d.bg.c1 : d.bg.kind === "grad" ? d.bg[k === "bg.c1" ? "c1" : "c2"] : "#000000";
    const l = L(selRef.current);
    if (!l) return "#000000";
    if (k.startsWith("led.")) { const m = l as LedLayer; return k === "led.bg" ? m.bg : m.colors[Number(k.slice(4))]; }
    if (k === "fill") return (l as ShapeLayer).fill;
    if (k === "color") return (l as TextLayer).color;
    if (k === "box.color") return (l as TextLayer).box.color;
    if (k === "box.bc") return (l as TextLayer).box.bc;
    if (k === "box.d3c") return (l as TextLayer).box.d3c;
    if (k === "d3.color") return (l as TextLayer).d3.color;
    return l[k === "stroke.color" ? "stroke" : "shadow"].color;
  };
  const setColor = (k: ColorKey, hex: string) => {
    if (k === "pen") { setPen((p) => ({ ...p, c: hex })); return; }
    if (k === "bg.c1" || k === "bg.c2") {
      live((d) => (d.bg.kind === "solid" ? { ...d, bg: { ...d.bg, c1: hex } } : d.bg.kind === "grad" ? { ...d, bg: { ...d.bg, [k === "bg.c1" ? "c1" : "c2"]: hex } } : d));
      return;
    }
    patchLayer(true)((l) => {
      if (k.startsWith("led.")) {
        const m = l as LedLayer;
        if (k === "led.bg") return { ...m, bg: hex };
        const colors = [...m.colors] as LedLayer["colors"];
        colors[Number(k.slice(4))] = hex;
        return { ...m, colors };
      }
      if (k === "fill") return { ...(l as ShapeLayer), fill: hex };
      if (k === "color") return { ...(l as TextLayer), color: hex };
      if (k === "box.color") return { ...(l as TextLayer), box: { ...(l as TextLayer).box, color: hex } };
      if (k === "box.bc") return { ...(l as TextLayer), box: { ...(l as TextLayer).box, bc: hex } };
      if (k === "box.d3c") return { ...(l as TextLayer), box: { ...(l as TextLayer).box, d3c: hex } };
      if (k === "d3.color") return { ...(l as TextLayer), d3: { ...(l as TextLayer).d3, color: hex } };
      const part = k === "stroke.color" ? "stroke" : "shadow";
      return { ...l, [part]: { ...l[part], color: hex } } as SlideLayer;
    });
  };
  const closeCp = useCallback((hex: string) => {
    setRecent((r) => [hex, ...r.filter((c) => c !== hex)].slice(0, 8));
    commit();
    setCp(null);
  }, [commit]);

  // ── อัปโหลดรูป ──
  const askUpload = (target: "layer" | "bg") => { uploadTarget.current = target; fileRef.current?.click(); };
  const onFile = async (f: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!f) return;
    const mime = f.type === "image/png" || /\.png$/i.test(f.name) ? "image/png" : f.type === "image/jpeg" || /\.jpe?g$/i.test(f.name) ? "image/jpeg" : "";
    if (!mime) { setErr("รองรับเฉพาะรูป PNG หรือ JPG"); return; }
    if (f.size > MAX_IMG_BYTES) { setErr("รูปเกิน 50 MB"); return; }
    const target = uploadTarget.current, layerId = selRef.current;
    setErr("");
    setUploading(true);
    try {
      const t = await createMediaUploadTicket("land", f.name, mime).catch(() => ({ ok: false as const, error: "อัปโหลดไม่สำเร็จ — ตรวจการเชื่อมต่อแล้วลองใหม่" }));
      if (!t.ok) { setErr(t.error); return; }
      const e2 = await uploadWithProgress(t.path, t.token, f, () => {}).promise;
      if (e2) { setErr(e2); return; }
      setUrls((u) => ({ ...u, [t.path]: URL.createObjectURL(f) }));
      if (target === "bg") change((d) => ({ ...d, bg: { kind: "img", path: t.path } }));
      else change((d) => ({ ...d, layers: d.layers.map((l) => (l.id === layerId && l.type === "image" ? { ...l, src: { path: t.path } } : l)) }));
    } finally {
      setUploading(false);
    }
  };

  // ── ปิด / เสร็จ ──
  const dirty = h.past.length > 0 || h.present !== committed.current;
  const cancel = async () => {
    if (dirty && !(await confirm({ title: "ทิ้งการแก้ไขสไลด์?", description: "สิ่งที่แก้ในตัวแก้ไขนี้จะหายทั้งหมด และกลับไปใช้สไลด์ก่อนเปิดตัวแก้ไข", confirmLabel: "ทิ้งการแก้ไข", tone: "destructive" }))) return;
    onCancel();
  };
  const done = () => {
    commit();
    const d = hRef.current.present;
    const m = validateSlideDoc(d);
    if (m) { setErr(m); return; }
    onDone(d, urls);
  };

  const selLayer = doc.layers.find((l) => l.id === sel) ?? null;
  const shown: SlideDoc = typing === null ? doc : { ...doc, layers: doc.layers.map((l) => (l.id === typing ? { ...l, hidden: true } : l)) };
  const typingLayer = typing === null ? null : (doc.layers.find((l) => l.id === typing && l.type === "text") as TextLayer | undefined) ?? null;
  const otherOri: Ori = ori === "land" ? "port" : "land";
  const note = layoutTargetNote(ori, screens);
  const tx = (stage.w - RW * s) / 2, ty = (stage.h - RH * s) / 2;

  return (
    <FullscreenPortal active>
      <div className={`nasx nxsle ${nxFontVars} ${slideFontClass}`} role="dialog" aria-modal="true" aria-label={`แต่งสไลด์ · ${title}`}>
        <div className="nxsle-top">
          <h2>แต่งสไลด์ · {title || "สไลด์ข้อความ"}</h2>
          <div className="nxsle-grp" role="group" aria-label="แก้ไข">
            <button type="button" className="nxsle-ib" onClick={undo} disabled={!h.past.length && h.present === committed.current} title="เลิกทำ (Ctrl+Z)" aria-label="เลิกทำ">↶</button>
            <button type="button" className="nxsle-ib" onClick={redo} disabled={!h.future.length} title="ทำซ้ำ (Ctrl+Y)" aria-label="ทำซ้ำ">↷</button>
          </div>
          <div className="nxsle-grp" role="group" aria-label="แนวจอ">
            <button type="button" className="nxsle-ib" aria-pressed={ori === "land"} onClick={() => { setOri("land"); setZoom(null); }}>▭ จอนอน</button>
            <button type="button" className="nxsle-ib" aria-pressed={ori === "port"} onClick={() => { setOri("port"); setZoom(null); }}>▯ จอตั้ง</button>
          </div>
          <button type="button" className="nxsle-ib" title={`คัดลอกตำแหน่งจาก${otherOri === "land" ? "จอนอน" : "จอตั้ง"}มาใช้กับแนวนี้`} onClick={() => change((d) => copyLayout(d, otherOri))}>⇄ ใช้ตำแหน่งจากอีกแนว</button>
          <button type="button" className="nxsle-ib" onClick={cancel}>ยกเลิก</button>
          <button type="button" className="nxsle-go" onClick={done} disabled={uploading}>เสร็จ</button>
          {err && <p className="nxsle-err" role="alert">{err}</p>}
        </div>
        <p className={`nxsle-where${note.warn ? " warn" : ""}`}><i className={ori} aria-hidden="true" />{note.text}</p>
        <div className="nxsle-body">
          <aside className="nxsle-left" aria-label="แบบและชั้น">
            <div>
              <p className="nxsle-h">แบบเริ่มต้น</p>
              <div className="nxsle-tpls">
                {TEMPLATE_KEYS.map((k) => (
                  <button key={k} type="button" className="nxsle-tpl" aria-pressed={doc.tpl === k} onClick={async () => {
                    if (doc.tpl === k) return;
                    if (dirty && !(await confirm({ title: `เปลี่ยนเป็นแบบ "${TEMPLATES[k].name}"?`, description: "ข้อความและชั้นทั้งหมดจะถูกแทนด้วยค่าเริ่มต้นของแบบใหม่ (กดเลิกทำย้อนกลับได้)", confirmLabel: "เปลี่ยนแบบ" }))) return;
                    change(() => templateDoc(k));
                    pick(null);
                  }}>
                    <span className="thumb"><SlideThumb doc={templateDoc(k)} ori="land" resolve={resolve} width={104} /></span>
                    {TEMPLATES[k].name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="nxsle-h">เครื่องมือ</p>
              <div className="nxsle-tools" role="group" aria-label="เครื่องมือ">
                {([["move", "↖", "เลือก"], ["pen", "✎", "ปากกา"], ["erase", "⌫", "ยางลบ"]] as const).map(([k, ic, n]) => (
                  <button key={k} type="button" className="nxsle-ib" aria-pressed={tool === k} onClick={() => changeTool(k)}><span aria-hidden="true">{ic}</span>{n}</button>
                ))}
              </div>
            </div>
            <div>
              <p className="nxsle-h">เพิ่ม</p>
              <div className="nxsle-row2">
                <button type="button" className="nxsle-ib" disabled={doc.layers.length >= 40} onClick={() => { const id = nextLayerId(hRef.current.present); change((d) => ({ ...d, layers: [...d.layers, newTextLayer(id)] })); changeTool("move"); pick(id); }}>＋ ข้อความ</button>
                <button type="button" className="nxsle-ib" disabled={doc.layers.length >= 40} onClick={() => { const id = nextLayerId(hRef.current.present); change((d) => ({ ...d, layers: [...d.layers, newImageLayer(id, null)] })); changeTool("move"); pick(id); }}>＋ โลโก้ / รูป</button>
              </div>
              <button type="button" className="nxsle-ib nxsle-addled" disabled={doc.layers.length >= 40}
                onClick={() => { const id = nextLayerId(hRef.current.present); change((d) => ({ ...d, layers: [...d.layers, newLedLayer(id)] })); changeTool("move"); pick(id); }}>⠿ ป้ายไฟ LED</button>
              <div className="nxsle-shapes" role="group" aria-label="เพิ่มรูปทรง">
                {SHAPE_KINDS.map((k) => (
                  <button key={k} type="button" className="nxsle-ib" title={SHAPE_ICON[k][1]} aria-label={`เพิ่ม${SHAPE_ICON[k][1]}`} disabled={doc.layers.length >= 40}
                    onClick={() => { const id = nextLayerId(hRef.current.present); change((d) => ({ ...d, layers: [...d.layers, newShapeLayer(id, k)] })); changeTool("move"); pick(id); }}>{SHAPE_ICON[k][0]}</button>
                ))}
              </div>
            </div>
            <div>
              <p className="nxsle-h">ชั้น · ลาก ⋮⋮ เพื่อสลับลำดับ (บนสุดอยู่บน)</p>
              <div className="nxsle-layers">
                {[...doc.layers].reverse().map((l) => (
                  <div key={l.id} data-ly={l.id} className={`nxsle-lyr${l.id === sel ? " on" : ""}${l.hidden ? " hid" : ""}${lyDrag?.id === l.id ? " drag" : ""}${lyDrag && lyDrag.over === l.id && lyDrag.id !== l.id ? " over" : ""}`}>
                    <button type="button" className="gr" data-ly-grip aria-label={`ย้ายลำดับ ${l.name} (ลูกศรขึ้น/ลง)`} title="ลากเพื่อสลับลำดับ"
                      onPointerDown={(e) => onLyDown(e, l.id)} onPointerMove={(e) => onLyMove(e, l.id)} onPointerUp={() => onLyUp(l.id)} onPointerCancel={() => { lyOver.current = null; setLyDrag(null); }}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                        e.preventDefault();
                        change((d) => moveLayer(d, l.id, e.key === "ArrowUp" ? "up" : "down"));
                      }}>⋮⋮</button>
                    <button type="button" aria-label={`${l.hidden ? "แสดง" : "ซ่อน"} ${l.name}`} title={l.hidden ? "แสดง" : "ซ่อน"} onClick={() => change((d) => ({ ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, hidden: !x.hidden } : x)) }))}>{l.hidden ? "◌" : "◉"}</button>
                    <button type="button" className="nm" title={l.name} onClick={() => pick(l.id)}><span>{LAYER_ICON[l.type]}  {l.name || "(ไม่มีชื่อ)"}</span></button>
                    <button type="button" aria-label={`${l.locked ? "ปลดล็อก" : "ล็อก"} ${l.name}`} title={l.locked ? "ปลดล็อก" : "ล็อก"} onClick={() => change((d) => ({ ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, locked: !x.locked } : x)) }))}><span style={{ opacity: l.locked ? 1 : 0.3 }}>🔒</span></button>
                    <button type="button" className="del" aria-label={`ลบชั้น ${l.name}`} title={l.locked ? "ปลดล็อกก่อนจึงลบได้" : "ลบชั้น"} disabled={l.locked}
                      onClick={() => { change((d) => ({ ...d, layers: d.layers.filter((x) => x.id !== l.id) })); if (selRef.current === l.id) pick(null); }}>✕</button>
                  </div>
                ))}
              </div>
            </div>
          </aside>
          <div className={`nxsle-stage${tool === "move" ? "" : " ink"}`} ref={stageRef} onPointerDown={onStageDown} onPointerMove={onStageMove} onPointerUp={onStageUp} onPointerCancel={onStageUp}>
            <div ref={docRef} className="nxsle-doc" style={{ width: RW, height: RH, transform: `translate(${tx}px, ${ty}px) scale(${s})`, "--s": s } as CSSProperties}>
              {preview
                ? <SlideCanvas key={preview.key} doc={doc} ori={ori} resolve={resolve} play={{ exitInMs: preview.exitInMs }} />
                : <SlideCanvas doc={shown} ori={ori} resolve={resolve} editing
                    onLayerDoubleClick={(id) => { const l = L(id); if (l?.type === "text" && !l.locked) { pick(id); setTyping(id); } }} />}
              {selLayer && !selLayer.hidden && selLayer.type !== "draw" && typing === null && (
                <div className="nxsle-sel" style={{ left: selLayer[ori].x, top: selLayer[ori].y, width: selLayer[ori].w, height: selLayer[ori].h ?? heights[selLayer.id] ?? 100, transform: `rotate(${selLayer[ori].r}deg)` }}>
                  <span className="tag">{selLayer.name}{selLayer.locked ? " · ล็อก" : ""}</span>
                  {!selLayer.locked && (["r", "n", "s", "e", "w", "nw", "ne", "sw", "se"] as const).map((k) => <span key={k} className={`h ${k}`} data-h={k} />)}
                </div>
              )}
              {guides.map((g, i) => (g.v !== undefined
                ? <div key={i} className="nxsle-guide v" style={{ left: g.v }} />
                : <div key={i} className="nxsle-guide h" style={{ top: g.h }} />))}
              {typingLayer && (
                <textarea
                  className="nxsle-type" autoFocus aria-label="พิมพ์ข้อความ" value={typingLayer.text} maxLength={2000}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => { const v = e.target.value; live((d) => ({ ...d, layers: d.layers.map((l) => (l.id === typingLayer.id ? { ...l, text: v } : l)) })); }}
                  onBlur={() => { commit(); setTyping(null); }}
                  onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.currentTarget.blur(); } }}
                  style={{
                    ...textStyle(typingLayer), color: rgba(typingLayer.color), left: typingLayer[ori].x, top: typingLayer[ori].y, width: typingLayer[ori].w,
                    height: Math.max(heights[typingLayer.id] ?? 0, typingLayer.size * typingLayer.lh + (typingLayer.box.on ? typingLayer.box.pad * 2 : 0)),
                    transform: `rotate(${typingLayer[ori].r}deg)`, position: "absolute",
                  }}
                />
              )}
            </div>
            <div className="nxsle-zoom">
              <button type="button" className="nxsle-ib" aria-label="ย่อ" onClick={() => setZoom(Math.max(0.1, s / 1.25))}>−</button>
              <span>{zoom === null ? "พอดีจอ" : `${Math.round(s * 100)}%`}</span>
              <button type="button" className="nxsle-ib" aria-label="ขยาย" onClick={() => setZoom(Math.min(2, s * 1.25))}>＋</button>
              <button type="button" className="nxsle-ib" onClick={() => setZoom(null)}>พอดี</button>
              <button type="button" className="nxsle-ib" onClick={playPreview}>▶ เล่นตัวอย่าง</button>
            </div>
            <div className="nxsle-hint">ลาก = ย้าย · มือจับ 8 จุด = ยืดอิสระ · Shift ค้างตอนยืด = รักษาสัดส่วน · วงกลมบน = หมุน (Shift = ทีละ 15°) · Alt = ไม่ดูดเส้นนำแนว · คลิกตัวอักษรของชิ้นที่เลือกอยู่ = พิมพ์ · ลูกศร = ขยับ 1px (Shift = 10) · Del = ลบ · Ctrl+D = ทำซ้ำ</div>
          </div>
          <aside className="nxsle-right" aria-label="คุณสมบัติ">
            {tool !== "move" ? (
              <InkPanel tool={tool} pen={pen} eraseW={eraseW} setPen={setPen} setEraseW={setEraseW} openColor={(btn) => setCp({ key: "pen", rect: btn.getBoundingClientRect(), value: pen.c })} />
            ) : <>
            <div className="nxsle-tabs" role="tablist" aria-label="แผงคุณสมบัติ">
              {([["style", "หน้าตา"], ["motion", "การเคลื่อนไหว"]] as const).map(([k, n]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>
              ))}
            </div>
            {tab === "motion" ? <MotionPanel sel={selLayer} live={patchLayer(true)} commit={commit} /> : <PropsPanel
              doc={doc} ori={ori} sel={selLayer} live={live} commit={commit} change={change} patchLayer={patchLayer}
              openColor={(key, btn) => setCp({ key, rect: btn.getBoundingClientRect(), value: getColor(key) })}
              onDelete={removeSel} onDuplicate={dupSel} uploading={uploading}
              onAlign={(how) => patchLayer(false)((l) => ({ ...l, [ori]: alignToCanvas(l[ori], heights[l.id] ?? 100, ori, how) }) as SlideLayer)}
              onUploadImage={() => askUpload("layer")} onUploadBg={() => askUpload("bg")}
            />}
            </>}
          </aside>
        </div>
        <input ref={fileRef} type="file" hidden accept=".png,.jpg,.jpeg,image/png,image/jpeg" onChange={(e) => void onFile(e.target.files?.[0])} />
        {cp && <ColorPicker key={`${cp.key}-${sel}`} anchor={cp.rect} value={cp.value} recent={recent} onLive={(hex) => setColor(cp.key, hex)} onClose={closeCp} />}
        {confirmDialog}
      </div>
    </FullscreenPortal>
  );
}
