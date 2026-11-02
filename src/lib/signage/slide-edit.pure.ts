// ตรรกะ pure ของตัวแก้ไขสไลด์ — เส้นนำแนว, คัดลอกตำแหน่งข้ามแนว, ลำดับชั้น, จัดวางเทียบจอ, ประวัติเลิกทำ/ทำซ้ำ
// ยกจาก docs/mockups/signage-editor.src.html (pointermove/copyLayout/data-al/commit) · ห้ามพึ่ง DOM ที่นี่
import { type DrawLayer, type ImageLayer, type ImageSrc, type InkStroke, type LedLayer, type Ori, type Pos, type ShapeKind, type ShapeLayer, type SlideDoc, type TextLayer, ANIM_DEFAULT, IMAGE_FX_DEFAULT, LED_DEFAULT, SLIDE_REF } from "./slide-doc.pure";

export type Guide = { v?: number; h?: number };

/**
 * ดูดตำแหน่งชั้นที่กำลังลากเข้าเส้นนำแนว: แกน X = ซ้าย/กลาง/ขวาของจอ + ของชั้นอื่น · แกน Y = บน/กลาง/ล่างของจอ
 * ใช้จุดที่ใกล้สุดภายในเกณฑ์ (หน่วยพิกเซลของผืนอ้างอิง)
 */
export function snapMove(
  box: { x: number; y: number; w: number; h: number }, others: Pos[], ori: Ori, th: number,
): { x: number; y: number; guides: Guide[] } {
  const [W, H] = SLIDE_REF[ori];
  const xs = [0, W / 2, W, ...others.flatMap((q) => [q.x, q.x + q.w / 2, q.x + q.w])];
  const ys = [0, H / 2, H];
  const best = (pos: number, size: number, targets: number[]) => {
    let hit: { val: number; at: number; d: number } | null = null;
    for (const t of targets) for (const off of [0, size / 2, size]) {
      const d = Math.abs(pos + off - t);
      if (d <= th && (!hit || d < hit.d)) hit = { val: t - off, at: t, d };
    }
    return hit;
  };
  const gx = best(box.x, box.w, xs);
  const gy = best(box.y, box.h, ys);
  const guides: Guide[] = [];
  if (gx) guides.push({ v: gx.at });
  if (gy) guides.push({ h: gy.at });
  return { x: Math.round(gx ? gx.val : box.x), y: Math.round(gy ? gy.val : box.y), guides };
}

/** ตำแหน่งของแนวจออีกด้านคิดสัดส่วนจากแนว from (ปุ่ม "ใช้ตำแหน่งจากอีกแนว") */
export function copyLayout(doc: SlideDoc, from: Ori): SlideDoc {
  const to: Ori = from === "land" ? "port" : "land";
  const [W1, H1] = SLIDE_REF[from], [W2, H2] = SLIDE_REF[to];
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      const q = l[from];
      if (l.type === "draw") {
        return { ...l, ink: { ...l.ink, [to]: l.ink[from].map((s) => ({ ...s, pts: s.pts.map((n, i) => Math.round((n / (i % 2 ? H1 : W1)) * (i % 2 ? H2 : W2))) })) } };
      }
      return { ...l, [to]: { x: Math.round((q.x / W1) * W2), y: Math.round((q.y / H1) * H2), w: Math.max(20, Math.round((q.w / W1) * W2)), r: q.r, ...(q.h !== undefined ? { h: Math.max(20, Math.round((q.h / H1) * H2)) } : {}) } };
    }),
  };
}

/** เลื่อนลำดับชั้น — ท้าย array = บนสุดบนจอ */
export function moveLayer(doc: SlideDoc, id: number, dir: "up" | "down" | "top" | "bottom"): SlideDoc {
  const i = doc.layers.findIndex((l) => l.id === id);
  if (i < 0) return doc;
  const layers = [...doc.layers];
  const [l] = layers.splice(i, 1);
  const j = dir === "top" ? layers.length : dir === "bottom" ? 0 : Math.max(0, Math.min(layers.length, dir === "up" ? i + 1 : i - 1));
  layers.splice(j, 0, l);
  return { ...doc, layers };
}

/** ลากชั้นไปวางแทนที่ชั้นเป้าหมาย (ลากขึ้นหรือลงก็ได้ตำแหน่งของเป้าหมายเสมอ) */
export function placeLayer(doc: SlideDoc, id: number, targetId: number): SlideDoc {
  const from = doc.layers.findIndex((l) => l.id === id), to = doc.layers.findIndex((l) => l.id === targetId);
  if (from < 0 || to < 0 || from === to) return doc;
  const layers = [...doc.layers];
  const [l] = layers.splice(from, 1);
  layers.splice(to, 0, l);
  return { ...doc, layers };
}

/** ข้อความแถบ "แบบนี้ขึ้นจอไหน" — จอแนวนอนใช้แบบจอนอน จอแนวตั้งทั้งสองทิศใช้แบบจอตั้ง */
export function layoutTargetNote(ori: Ori, screens: { name: string; portrait: boolean }[]): { warn: boolean; text: string } {
  const label = ori === "land" ? "แนวนอน" : "แนวตั้ง";
  const mine = screens.filter((s) => s.portrait === (ori === "port"));
  if (!screens.length) return { warn: true, text: "ยังไม่ได้เลือกจอปลายทาง — เลือกที่หน้าต่างลงสื่อ" };
  if (!mine.length) return { warn: true, text: `ไม่มีจอ${label}ในปลายทาง — แบบนี้จะยังไม่ขึ้นจอไหน` };
  const names = mine.slice(0, 3).map((s) => s.name).join(", ");
  return { warn: false, text: `แบบจอ${ori === "land" ? "นอน" : "ตั้ง"}นี้จะขึ้นบน ${mine.length} จอ${label}: ${names}${mine.length > 3 ? ` และอีก ${mine.length - 3} จอ` : ""}` };
}

/** จัดวางชั้นเทียบกับจอ (h = ความสูงที่วาดจริงของชั้น) */
export function alignToCanvas(p: Pos, h: number, ori: Ori, how: "l" | "cx" | "r" | "t" | "cy" | "b"): Pos {
  const [W, H] = SLIDE_REF[ori];
  const x = how === "l" ? 0 : how === "cx" ? Math.round((W - p.w) / 2) : how === "r" ? W - p.w : p.x;
  const y = how === "t" ? 0 : how === "cy" ? Math.round((H - h) / 2) : how === "b" ? H - h : p.y;
  return { ...p, x, y };
}

// ─── ประวัติเลิกทำ/ทำซ้ำ (เก็บสำเนาทั้งเอกสาร — เอกสารเล็ก ≤40 ชั้น) ───
export const HIST_MAX = 80;
export type Hist = { past: SlideDoc[]; present: SlideDoc; future: SlideDoc[] };
export const histInit = (d: SlideDoc): Hist => ({ past: [], present: d, future: [] });
export function histPush(h: Hist, next: SlideDoc): Hist {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-HIST_MAX), present: next, future: [] };
}
export function histUndo(h: Hist): Hist {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}
export function histRedo(h: Hist): Hist {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}

// ─── ถาดสี (hex ↔ hsv) ───
export type Hsv = { h: number; s: number; v: number; a: number };
export function hexToHsv(hex: string): Hsv {
  const x = hex.replace("#", "");
  const n = parseInt(x.slice(0, 6), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let hh = 0;
  if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(hh * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx, a: x.length === 8 ? parseInt(x.slice(6), 16) / 255 : 1 };
}
export function hsvToHex({ h, s, v, a }: Hsv): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  const x = (n: number) => n.toString(16).padStart(2, "0");
  return "#" + x(f(5)) + x(f(3)) + x(f(1)) + (a < 1 ? x(Math.round(a * 255)) : "");
}

// ─── ชั้นใหม่ (ปุ่ม "+ ข้อความ" / "+ โลโก้ / รูป") ค่าเริ่มต้นตาม addText/addLogo ของ mockup ───
export function newTextLayer(id: number): TextLayer {
  return {
    id, type: "text", name: "ข้อความใหม่", hidden: false, locked: false, text: "พิมพ์ข้อความ", font: "Noto Sans Thai", size: 72, weight: 700,
    italic: false, underline: false, align: "center", lh: 1.3, ls: 0, color: "#3e5122", opacity: 100,
    stroke: { on: false, w: 4, color: "#ffffff" }, shadow: { on: false, x: 0, y: 6, blur: 14, alpha: 45, color: "#000000" },
    box: { on: false, color: "#ffffff", alpha: 80, radius: 16, pad: 24, bw: 0, bc: "#ffffff", sh: false, d3: 0, d3c: "#000000" }, d3: { w: 0, color: "#000000" },
    mq: { on: false, sec: 12 }, anim: { ...ANIM_DEFAULT },
    land: { x: 560, y: 480, w: 800, r: 0 }, port: { x: 140, y: 880, w: 800, r: 0 },
  };
}
export function newImageLayer(id: number, src: ImageSrc): ImageLayer {
  return {
    id, type: "image", name: "โลโก้ / รูปใหม่", hidden: false, locked: false, src, opacity: 100, img: { ...IMAGE_FX_DEFAULT }, anim: { ...ANIM_DEFAULT },
    stroke: { on: false, w: 4, color: "#ffffff" }, shadow: { on: false, x: 0, y: 8, blur: 18, alpha: 40, color: "#000000" },
    land: { x: 810, y: 470, w: 300, r: 0 }, port: { x: 390, y: 900, w: 300, r: 0 },
  };
}

const SHAPE_NAME: Record<ShapeKind, string> = { rect: "สี่เหลี่ยม", circle: "วงกลม", tri: "สามเหลี่ยม", star: "ดาว", line: "เส้นตรง", arrow: "ลูกศร" };
export function newShapeLayer(id: number, shape: ShapeKind): ShapeLayer {
  const land = shape === "line" ? { w: 400, h: 60 } : shape === "arrow" ? { w: 400, h: 200 } : { w: 280, h: 280 };
  return {
    id, type: "shape", shape, name: SHAPE_NAME[shape], hidden: false, locked: false, opacity: 100, fill: "#1d4ed8", radius: 0, d3: { w: 0, color: "#000000" }, anim: { ...ANIM_DEFAULT },
    stroke: { on: shape === "line", w: 12, color: "#ffffff" }, shadow: { on: false, x: 0, y: 8, blur: 18, alpha: 40, color: "#000000" },
    land: { x: 820, y: 420, r: 0, ...land }, port: { x: 400, y: 820, r: 0, ...land },
  };
}
export function newLedLayer(id: number): LedLayer {
  return {
    id, type: "led", name: "ป้าย LED", hidden: false, locked: false, opacity: 100, text: "ยินดีต้อนรับ", ...LED_DEFAULT, colors: [...LED_DEFAULT.colors], anim: { ...ANIM_DEFAULT },
    stroke: { on: false, w: 4, color: "#ffffff" }, shadow: { on: false, x: 0, y: 8, blur: 18, alpha: 40, color: "#000000" },
    land: { x: 260, y: 300, w: 1400, h: 480, r: 0 }, port: { x: 60, y: 700, w: 960, h: 520, r: 0 },
  };
}
export function newDrawLayer(id: number): DrawLayer {
  return {
    id, type: "draw", name: "ลายเส้น", hidden: false, locked: false, opacity: 100, ink: { land: [], port: [] }, anim: { ...ANIM_DEFAULT },
    stroke: { on: false, w: 4, color: "#ffffff" }, shadow: { on: false, x: 0, y: 8, blur: 18, alpha: 40, color: "#000000" },
    land: { x: 0, y: 0, w: 1920, h: 1080, r: 0 }, port: { x: 0, y: 0, w: 1080, h: 1920, r: 0 },
  };
}

/** ต่อจุดใหม่ท้ายเส้น: ใกล้กว่า minGap = ข้าม · ไกลกว่า maxGap = เติมจุดคั่น (ยางลบตัดเส้นได้ละเอียดแม้ลากเร็ว) */
export function extendInk(pts: number[], x: number, y: number, minGap = 3, maxGap = 8): number[] {
  const lx = pts[pts.length - 2], ly = pts[pts.length - 1], d = Math.hypot(x - lx, y - ly);
  if (d < minGap) return pts;
  const out = [...pts], n = Math.ceil(d / maxGap);
  for (let i = 1; i <= n; i++) out.push(Math.round(lx + ((x - lx) * i) / n), Math.round(ly + ((y - ly) * i) / n));
  return out;
}

/** ลบจุดที่อยู่ในรัศมี r รอบ (x,y) — เส้นขาดเป็นหลายเส้น เศษที่เหลือจุดเดียวทิ้ง · ไม่มีอะไรโดน = คืนชุดเดิม */
export function eraseInk(strokes: InkStroke[], x: number, y: number, r: number): InkStroke[] {
  let hit = false;
  const out: InkStroke[] = [];
  for (const s of strokes) {
    const R = r + s.w / 2;
    let run: number[] = [], cut = false;
    const flush = () => { if (run.length >= 4) out.push({ ...s, pts: run }); run = []; };
    for (let i = 0; i < s.pts.length; i += 2) {
      if (Math.hypot(s.pts[i] - x, s.pts[i + 1] - y) <= R) { flush(); cut = true; } else run.push(s.pts[i], s.pts[i + 1]);
    }
    if (cut) { hit = true; flush(); } else out.push(s);
  }
  return hit ? out : strokes;
}

export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
/**
 * ยืดชิ้นงานจากมือจับ 8 จุด — ยืดอิสระแยกกว้าง/สูง · keep (Shift ค้าง) = รักษาสัดส่วน: มุมยึดมุมตรงข้าม ขอบขยายรอบแกนกลาง
 * h = ความสูงตอนเริ่มลาก (ของจริงที่วาดอยู่ แม้ชั้นยังสูงอัตโนมัติ) · คืนตัวคูณ f เมื่อรักษาสัดส่วน เพื่อให้ตัวอักษรขยายตาม
 */
export function resizeBox(s: Pos, h: number, k: Handle, dx: number, dy: number, keep: boolean): { pos: Pos; f: number | null } {
  const MIN = 40, MAX = 4000, cl = (v: number) => Math.min(MAX, Math.max(MIN, Math.round(v)));
  const E = k.includes("e"), W = k.includes("w"), S = k.includes("s"), N = k.includes("n");
  let nw = E ? cl(s.w + dx) : W ? cl(s.w - dx) : s.w;
  let nh = S ? cl(h + dy) : N ? cl(h - dy) : h;
  let f: number | null = null;
  if (keep) {
    const fx = nw / s.w, fy = nh / h;
    f = k.length === 2 ? Math.max(fx, fy) : E || W ? fx : fy;
    f = Math.max(MIN / Math.min(s.w, h), Math.min(MAX / Math.max(s.w, h), f));
    nw = Math.round(s.w * f);
    nh = Math.round(h * f);
  }
  const x = W ? s.x + s.w - nw : E ? s.x : Math.round(s.x + (s.w - nw) / 2);
  const y = N ? Math.round(s.y + h - nh) : S ? s.y : Math.round(s.y + (h - nh) / 2);
  const touchH = keep || N || S;
  const pos: Pos = { ...s, x, y, w: nw, ...(touchH ? { h: nh } : {}) };
  return { pos, f };
}

/** ค่าจากช่องตัวเลขระหว่างพิมพ์ — ไม่ใช่ตัวเลข/ยังไม่อยู่ในช่วง = null (ยังไม่เปลี่ยนค่าจริง ไม่บังคับค่าทับสิ่งที่กำลังพิมพ์) */
export function parseNumInput(text: string, min: number, max: number): number | null {
  if (!/^-?\d+(\.\d+)?$/.test(text.trim())) return null;
  const v = Number(text);
  return v >= min && v <= max ? v : null;
}
