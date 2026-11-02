// เอกสารสไลด์ข้อความของจอประชาสัมพันธ์ (สื่อ kind = "text") — โครงข้อมูล + parse + ตรวจรูปแบบ
// เอกสารมาจากเบราว์เซอร์ (ไม่น่าเชื่อถือ): parse คัดเฉพาะฟิลด์ที่รู้จัก แล้ว validate ค่าทุกตัว
// ห้ามเก็บ CSS ดิบ — สีเป็น hex เท่านั้น ฟอนต์จากรายการ พื้นหลังแบบ template อ้างด้วยคีย์ (CSS อยู่ใน slide-templates.pure.ts)
// ห้าม import server-only/prisma/next ที่นี่ (หน้าเล่นทีวีและตัวแก้ไขใช้ร่วม)

export type Ori = "land" | "port";
export const SLIDE_REF: Record<Ori, [number, number]> = { land: [1920, 1080], port: [1080, 1920] };

export const SLIDE_FONTS = ["Noto Sans Thai", "Noto Serif Thai", "Sarabun", "Kanit", "Prompt", "Mitr"] as const;
export type SlideFont = (typeof SLIDE_FONTS)[number];

/** น้ำหนักที่ฝังจริง (slide-fonts.ts) — ฟอนต์ variable มีครบ · ฟอนต์อื่นเลือกนอกช่วงจะได้น้ำหนักใกล้เคียงแทนเงียบ ๆ */
export function fontWeights(f: SlideFont): number[] {
  if (f === "Noto Sans Thai" || f === "Noto Serif Thai") return [300, 400, 500, 600, 700, 800, 900];
  return f === "Mitr" ? [400, 500, 600, 700] : [400, 500, 600, 700, 800];
}

export const TEMPLATE_KEYS = ["notice", "urgent", "closed", "welcome", "hours", "health", "guest", "led"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

/** h ไม่มี = สูงตามเนื้อหา (ข้อความ) หรือตามสัดส่วนไฟล์ (รูป) */
export type Pos = { x: number; y: number; w: number; r: number; h?: number };
export type Stroke = { on: boolean; w: number; color: string };
export type Shadow = { on: boolean; x: number; y: number; blur: number; alpha: number; color: string };
/** กล่องพื้นหลังข้อความ — bw/bc = เส้นขอบ · sh = เงา · d3/d3c = ยกนูน 3 มิติ (จำนวนพิกเซล/สีด้านข้าง) */
export type TextBox = { on: boolean; color: string; alpha: number; radius: number; pad: number; bw: number; bc: string; sh: boolean; d3: number; d3c: string };
/** ยกนูน 3 มิติของตัวอักษร · w = 0 ปิด */
export type Depth = { w: number; color: string };
/** ปรับแต่งรูป: radius กรอบ · zoom/ox/oy ครอป · bright/contrast/satur เป็น % (100 = เดิม) · hue องศา · warm/gray % · blur px · sharp 0–100 */
export type ImageFx = {
  radius: number; zoom: number; ox: number; oy: number; bright: number; contrast: number; satur: number; hue: number;
  warm: number; gray: number; blur: number; sharp: number; flipX: boolean; flipY: boolean;
};
export const IMAGE_FX_DEFAULT: ImageFx = { radius: 0, zoom: 100, ox: 50, oy: 50, bright: 100, contrast: 100, satur: 100, hue: 0, warm: 0, gray: 0, blur: 0, sharp: 0, flipX: false, flipY: false };
/** ค่าปรับแสงสีกลับค่าเดิม (ไม่แตะกรอบกับครอป) */
export const IMAGE_ADJUST_KEYS = ["bright", "contrast", "satur", "hue", "warm", "gray", "blur", "sharp", "flipX", "flipY"] as const;
export type Align = "left" | "center" | "right" | "justify";

export const ENTER_ANIMS = ["none", "fade", "up", "left", "zoom", "pop"] as const;
export const EXIT_ANIMS = ["none", "fade", "down", "zoom"] as const;
/** การเคลื่อนไหวของชั้น: delay/dur เป็นวินาที · ตอนออกเล่นก่อนสไลด์จบ (สไลด์ค้างไว้ไม่มีตอนออก) */
export type LayerAnim = { enter: (typeof ENTER_ANIMS)[number]; exit: (typeof EXIT_ANIMS)[number]; delay: number; dur: number };
export const ANIM_DEFAULT: LayerAnim = { enter: "none", exit: "none", delay: 0, dur: 0.8 };
type LayerBase = { id: number; name: string; hidden: boolean; locked: boolean; opacity: number; stroke: Stroke; shadow: Shadow; land: Pos; port: Pos; anim: LayerAnim };
export type TextLayer = LayerBase & {
  type: "text"; text: string; font: SlideFont; size: number; weight: number; italic: boolean; underline: boolean;
  align: Align; lh: number; ls: number; color: string; box: TextBox; d3: Depth;
  /** ตัวอักษรวิ่ง: sec = วินาทีต่อรอบ */
  mq: { on: boolean; sec: number };
};
/** null = ช่องว่างรอใส่รูป (ตัวแก้ไขวาดกรอบเส้นประ ทีวีไม่วาด) */
export type ImageSrc = { builtin: "semed-logo" } | { path: string } | null;
export type ImageLayer = LayerBase & { type: "image"; src: ImageSrc; img: ImageFx };
export const SHAPE_KINDS = ["rect", "circle", "tri", "star", "line", "arrow"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
/** รูปทรง — ความกว้าง/สูงอยู่ใน Pos (h มีเสมอ) · เส้นตรงใช้สี fill หนาเท่า stroke.w */
export type ShapeLayer = LayerBase & { type: "shape"; shape: ShapeKind; fill: string; radius: number; d3: Depth };
/** ลายเส้นหนึ่งเส้น: pts = x,y สลับกันเป็นพิกัดของผืนอ้างอิง */
export type InkStroke = { c: string; w: number; pts: number[] };
/** ลายเส้นปากกา — เป็นเวกเตอร์ แยกต่อแนวจอ (ผืนจอนอน/จอตั้งคนละขนาด จึงใช้เส้นชุดเดียวกันไม่ได้) */
export type DrawLayer = LayerBase & { type: "draw"; ink: Record<Ori, InkStroke[]> };
export const LED_MODES = ["one", "tri", "rainbow"] as const;
/** ป้ายไฟ LED แบบเม็ด — สีเป็น hex · dot = ขนาดเม็ด · speed = เม็ด/วินาที · fsz = % ของความสูงหนึ่งบรรทัด */
export type LedLayer = LayerBase & {
  type: "led"; text: string; font: SlideFont; fsz: number; colors: [string, string, string]; mode: (typeof LED_MODES)[number];
  glow: number; frame: boolean; bg: string; clear: boolean; dim: boolean; dot: number; scroll: boolean; speed: number;
};
export const LED_DEFAULT = { font: "Kanit" as SlideFont, fsz: 78, colors: ["#ff2a1f", "#29e36b", "#2a7bff"] as [string, string, string], mode: "one" as const, glow: 28, frame: false, bg: "#000000", clear: false, dim: true, dot: 16, scroll: true, speed: 20 };
export const MAX_LED_TEXT = 200;
export type SlideLayer = TextLayer | ImageLayer | ShapeLayer | DrawLayer | LedLayer;

export type SlideBg =
  | { kind: "tpl" }
  | { kind: "solid"; c1: string }
  | { kind: "grad"; c1: string; c2: string; angle: number }
  | { kind: "img"; path: string };

export type SlideDoc = { v: 1; tpl: TemplateKey; bg: SlideBg; layers: SlideLayer[] };

export const MAX_LAYERS = 40;
export const MAX_TEXT = 2000;
export const MAX_DEPTH = 40;
/** จำนวนตัวเลขพิกัดรวมในชั้นลายเส้น (เอกสารเก็บใน JSON และส่งลงทีวีทุกรอบ) */
export const MAX_INK_NUMBERS = 60000;
export const SLIDE_MEDIA_PREFIX = "signage/media/";
const ALIGNS: readonly Align[] = ["left", "center", "right", "justify"];
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

// ---------- parse: คัดเฉพาะฟิลด์ที่รู้จัก (ค่าที่ขาดใช้ค่าเริ่มต้นเดียวกับ TXT()/IMGL() ของ mockup) ----------
type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
const num = (x: unknown, d: number) => (typeof x === "number" ? x : d);
const str = (x: unknown, d: string) => (typeof x === "string" ? x : d);
const bool = (x: unknown, d: boolean) => (typeof x === "boolean" ? x : d);

function pPos(x: unknown): Pos {
  const o = isObj(x) ? x : {};
  return { x: num(o.x, 0), y: num(o.y, 0), w: num(o.w, 600), r: num(o.r, 0), ...(typeof o.h === "number" ? { h: o.h } : {}) };
}
function pStroke(x: unknown): Stroke {
  const o = isObj(x) ? x : {};
  return { on: bool(o.on, false), w: num(o.w, 4), color: str(o.color, "#ffffff") };
}
function pShadow(x: unknown, d: { y: number; blur: number; alpha: number }): Shadow {
  const o = isObj(x) ? x : {};
  return { on: bool(o.on, false), x: num(o.x, 0), y: num(o.y, d.y), blur: num(o.blur, d.blur), alpha: num(o.alpha, d.alpha), color: str(o.color, "#000000") };
}
function pBox(x: unknown): TextBox {
  const o = isObj(x) ? x : {};
  return {
    on: bool(o.on, false), color: str(o.color, "#ffffff"), alpha: num(o.alpha, 80), radius: num(o.radius, 16), pad: num(o.pad, 24),
    bw: num(o.bw, 0), bc: str(o.bc, "#ffffff"), sh: bool(o.sh, false), d3: num(o.d3, 0), d3c: str(o.d3c, "#000000"),
  };
}
function pDepth(x: unknown): Depth {
  const o = isObj(x) ? x : {};
  return { w: num(o.w, 0), color: str(o.color, "#000000") };
}
function pImageFx(x: unknown): ImageFx {
  const o = isObj(x) ? x : {}, d = IMAGE_FX_DEFAULT;
  return {
    radius: num(o.radius, d.radius), zoom: num(o.zoom, d.zoom), ox: num(o.ox, d.ox), oy: num(o.oy, d.oy), bright: num(o.bright, d.bright), contrast: num(o.contrast, d.contrast),
    satur: num(o.satur, d.satur), hue: num(o.hue, d.hue), warm: num(o.warm, d.warm), gray: num(o.gray, d.gray), blur: num(o.blur, d.blur), sharp: num(o.sharp, d.sharp),
    flipX: bool(o.flipX, false), flipY: bool(o.flipY, false),
  };
}
function pSrc(x: unknown): ImageSrc {
  if (!isObj(x)) return null;
  if (x.builtin === "semed-logo") return { builtin: "semed-logo" };
  if (typeof x.path === "string") return { path: x.path };
  return null;
}
function pMq(x: unknown): TextLayer["mq"] {
  const o = isObj(x) ? x : {};
  return { on: bool(o.on, false), sec: num(o.sec, 12) };
}
function pInk(x: unknown): InkStroke[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((s) => (isObj(s) && Array.isArray(s.pts) ? [{ c: str(s.c, "#000000"), w: num(s.w, 10), pts: s.pts.filter((n): n is number => typeof n === "number") }] : []));
}
function pAnim(x: unknown): LayerAnim {
  const o = isObj(x) ? x : {};
  return { enter: str(o.enter, "none") as LayerAnim["enter"], exit: str(o.exit, "none") as LayerAnim["exit"], delay: num(o.delay, 0), dur: num(o.dur, 0.8) };
}
function pLayer(x: unknown): SlideLayer | null {
  if (!isObj(x)) return null;
  const base = {
    id: num(x.id, 0), name: str(x.name, ""), hidden: bool(x.hidden, false), locked: bool(x.locked, false),
    opacity: num(x.opacity, 100), stroke: pStroke(x.stroke), land: pPos(x.land), port: pPos(x.port), anim: pAnim(x.anim),
  };
  if (x.type === "image") return { ...base, type: "image", src: pSrc(x.src), shadow: pShadow(x.shadow, { y: 8, blur: 18, alpha: 40 }), img: pImageFx(x.img) };
  if (x.type === "shape") {
    return {
      ...base, type: "shape", shape: str(x.shape, "rect") as ShapeKind, fill: str(x.fill, "#1d4ed8"), radius: num(x.radius, 0),
      d3: pDepth(x.d3), shadow: pShadow(x.shadow, { y: 8, blur: 18, alpha: 40 }),
    };
  }
  if (x.type === "draw") {
    const ink = isObj(x.ink) ? x.ink : {};
    return { ...base, type: "draw", ink: { land: pInk(ink.land), port: pInk(ink.port) }, shadow: pShadow(x.shadow, { y: 8, blur: 18, alpha: 40 }) };
  }
  if (x.type === "led") {
    const c = Array.isArray(x.colors) ? x.colors : [], d = LED_DEFAULT;
    return {
      ...base, type: "led", shadow: pShadow(x.shadow, { y: 8, blur: 18, alpha: 40 }), text: str(x.text, ""), font: str(x.font, d.font) as SlideFont, fsz: num(x.fsz, d.fsz),
      colors: [str(c[0], d.colors[0]), str(c[1], d.colors[1]), str(c[2], d.colors[2])], mode: str(x.mode, d.mode) as LedLayer["mode"], glow: num(x.glow, d.glow), frame: bool(x.frame, d.frame),
      bg: str(x.bg, d.bg), clear: bool(x.clear, d.clear), dim: bool(x.dim, d.dim), dot: num(x.dot, d.dot), scroll: bool(x.scroll, d.scroll), speed: num(x.speed, d.speed),
    };
  }
  if (x.type !== "text") return null;
  return {
    ...base, type: "text", shadow: pShadow(x.shadow, { y: 6, blur: 14, alpha: 45 }),
    text: str(x.text, ""), font: str(x.font, "Noto Sans Thai") as SlideFont, size: num(x.size, 64), weight: num(x.weight, 700),
    italic: bool(x.italic, false), underline: bool(x.underline, false), align: str(x.align, "center") as Align,
    lh: num(x.lh, 1.3), ls: num(x.ls, 0), color: str(x.color, "#3e5122"), box: pBox(x.box), d3: pDepth(x.d3), mq: pMq(x.mq),
  };
}
function pBg(x: unknown): SlideBg | null {
  if (!isObj(x)) return null;
  if (x.kind === "tpl") return { kind: "tpl" };
  if (x.kind === "solid") return { kind: "solid", c1: str(x.c1, "#000000") };
  if (x.kind === "grad") return { kind: "grad", c1: str(x.c1, "#000000"), c2: str(x.c2, "#ffffff"), angle: num(x.angle, 180) };
  if (x.kind === "img" && typeof x.path === "string") return { kind: "img", path: x.path };
  return null;
}

/** แปลงค่าดิบเป็น SlideDoc (คัดเฉพาะฟิลด์ที่รู้จัก) — โครงผิด = null · ค่าในช่วงหรือไม่ ให้ validateSlideDoc ตัดสิน */
export function parseSlideDoc(raw: unknown): SlideDoc | null {
  if (!isObj(raw) || raw.v !== 1 || typeof raw.tpl !== "string" || !Array.isArray(raw.layers)) return null;
  const bg = pBg(raw.bg);
  if (!bg) return null;
  const layers: SlideLayer[] = [];
  for (const l of raw.layers) {
    const p = pLayer(l);
    if (!p) return null;
    layers.push(p);
  }
  return { v: 1, tpl: raw.tpl as TemplateKey, bg, layers };
}

// ---------- validate ----------
const inRange = (n: number, lo: number, hi: number) => typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
const isHex = (c: string) => typeof c === "string" && HEX.test(c);

/** path รูปในสไลด์: ใต้ signage/media/ ไม่มี .. หรือ \ และเป็น jpg/png */
export function isSlideImagePath(p: string): boolean {
  return typeof p === "string" && p.startsWith(SLIDE_MEDIA_PREFIX) && !p.includes("..") && !p.includes("\\") && /\.(jpe?g|png)$/i.test(p);
}

function checkPos(p: Pos, label: string): string | null {
  if (!inRange(p.x, -4000, 6000) || !inRange(p.y, -4000, 6000)) return `${label}: ตำแหน่งเกินขอบเขต`;
  if (!inRange(p.w, 20, 4000)) return `${label}: ความกว้างต้องอยู่ระหว่าง 20–4000`;
  if (!inRange(p.r, -360, 360)) return `${label}: มุมหมุนต้องอยู่ระหว่าง -360–360`;
  if (p.h !== undefined && !inRange(p.h, 20, 4000)) return `${label}: ความสูงต้องอยู่ระหว่าง 20–4000`;
  return null;
}

/** คืนข้อความข้อแรกที่ผิด หรือ null ถ้าผ่าน */
export function validateSlideDoc(doc: SlideDoc): string | null {
  if (!(TEMPLATE_KEYS as readonly string[]).includes(doc.tpl)) return "แบบสไลด์ไม่ถูกต้อง";
  const bg = doc.bg;
  if (bg.kind === "solid" && !isHex(bg.c1)) return "สีพื้นหลังไม่ถูกต้อง";
  if (bg.kind === "grad") {
    if (!isHex(bg.c1) || !isHex(bg.c2)) return "สีพื้นหลังไม่ถูกต้อง";
    if (!inRange(bg.angle, 0, 360)) return "มุมไล่สีต้องอยู่ระหว่าง 0–360";
  }
  if (bg.kind === "img" && !isSlideImagePath(bg.path)) return "รูปพื้นหลังไม่ถูกต้อง";
  if (doc.layers.length > MAX_LAYERS) return `ใส่ได้ไม่เกิน ${MAX_LAYERS} ชั้น`;
  const ids = new Set<number>();
  for (const l of doc.layers) {
    const label = `ชั้น "${l.name || l.id}"`;
    if (!Number.isInteger(l.id) || l.id < 1 || ids.has(l.id)) return `${label}: รหัสชั้นไม่ถูกต้อง`;
    ids.add(l.id);
    if (l.name.length > 60) return `${label}: ชื่อชั้นยาวเกิน 60 ตัวอักษร`;
    if (!inRange(l.opacity, 0, 100)) return `${label}: ความโปร่งต้องอยู่ระหว่าง 0–100`;
    if (!isHex(l.stroke.color) || !inRange(l.stroke.w, 0, 40)) return `${label}: เส้นขอบไม่ถูกต้อง`;
    const s = l.shadow;
    if (!isHex(s.color) || !inRange(s.x, -200, 200) || !inRange(s.y, -200, 200) || !inRange(s.blur, 0, 200) || !inRange(s.alpha, 0, 100)) return `${label}: เงาไม่ถูกต้อง`;
    const pe = checkPos(l.land, label) ?? checkPos(l.port, label);
    if (pe) return pe;
    if (!(ENTER_ANIMS as readonly string[]).includes(l.anim.enter) || !(EXIT_ANIMS as readonly string[]).includes(l.anim.exit)
      || !inRange(l.anim.delay, 0, 10) || !inRange(l.anim.dur, 0.1, 5)) return `${label}: การเคลื่อนไหวไม่ถูกต้อง`;
    if (l.type === "image") {
      if (l.src && "path" in l.src && !isSlideImagePath(l.src.path)) return `${label}: ไฟล์รูปไม่ถูกต้อง`;
      const m = l.img;
      if (!inRange(m.radius, 0, 999) || !inRange(m.zoom, 100, 400) || !inRange(m.ox, 0, 100) || !inRange(m.oy, 0, 100)) return `${label}: กรอบหรือครอปรูปไม่ถูกต้อง`;
      if (!inRange(m.bright, 0, 200) || !inRange(m.contrast, 0, 200) || !inRange(m.satur, 0, 200) || !inRange(m.hue, -180, 180)
        || !inRange(m.warm, 0, 100) || !inRange(m.gray, 0, 100) || !inRange(m.blur, 0, 40) || !inRange(m.sharp, 0, 100)) return `${label}: ค่าปรับแสงสีไม่ถูกต้อง`;
      continue;
    }
    if (l.type === "shape") {
      if (!(SHAPE_KINDS as readonly string[]).includes(l.shape)) return `${label}: ชนิดรูปทรงไม่ถูกต้อง`;
      if (l.land.h === undefined || l.port.h === undefined) return `${label}: รูปทรงต้องมีความสูง`;
      if (!isHex(l.fill) || !inRange(l.radius, 0, 999) || !isHex(l.d3.color) || !inRange(l.d3.w, 0, MAX_DEPTH)) return `${label}: ค่ารูปทรงไม่ถูกต้อง`;
      continue;
    }
    if (l.type === "led") {
      if (l.land.h === undefined || l.port.h === undefined) return `${label}: ป้าย LED ต้องมีความสูง`;
      if (l.text.length > MAX_LED_TEXT) return `${label}: ข้อความบนป้ายยาวเกิน ${MAX_LED_TEXT} ตัวอักษร`;
      if (!(SLIDE_FONTS as readonly string[]).includes(l.font) || !(LED_MODES as readonly string[]).includes(l.mode)) return `${label}: ฟอนต์หรือรูปแบบสีไม่ถูกต้อง`;
      if (!l.colors.every(isHex) || !isHex(l.bg)) return `${label}: สีป้ายไม่ถูกต้อง`;
      if (!inRange(l.fsz, 30, 120) || !inRange(l.dot, 6, 40) || !inRange(l.glow, 0, 100) || !inRange(l.speed, 2, 60)) return `${label}: ค่าป้าย LED ไม่ถูกต้อง`;
      continue;
    }
    if (l.type === "draw") {
      let total = 0;
      for (const o of ["land", "port"] as const) for (const s of l.ink[o]) {
        total += s.pts.length;
        if (!isHex(s.c) || !inRange(s.w, 1, 200) || s.pts.length < 2 || s.pts.length % 2 || s.pts.some((n) => !inRange(n, -500, 5000))) return `${label}: ลายเส้นไม่ถูกต้อง`;
      }
      if (total > MAX_INK_NUMBERS) return `${label}: ลายเส้นยาวเกินไป ลบบางส่วนก่อน`;
      continue;
    }
    if (l.text.length > MAX_TEXT) return `${label}: ข้อความยาวเกิน ${MAX_TEXT} ตัวอักษร`;
    if (!(SLIDE_FONTS as readonly string[]).includes(l.font)) return `${label}: ฟอนต์ไม่ถูกต้อง`;
    if (!inRange(l.size, 8, 600)) return `${label}: ขนาดตัวอักษรต้องอยู่ระหว่าง 8–600`;
    if (!Number.isInteger(l.weight) || l.weight % 100 !== 0 || !inRange(l.weight, 100, 900)) return `${label}: น้ำหนักตัวอักษรไม่ถูกต้อง`;
    if (!ALIGNS.includes(l.align)) return `${label}: การจัดวางไม่ถูกต้อง`;
    if (!inRange(l.lh, 0.8, 3)) return `${label}: ระยะบรรทัดต้องอยู่ระหว่าง 0.8–3`;
    if (!inRange(l.ls, -20, 100)) return `${label}: ระยะตัวอักษรต้องอยู่ระหว่าง -20–100`;
    if (!isHex(l.color)) return `${label}: สีตัวอักษรไม่ถูกต้อง`;
    if (!inRange(l.mq.sec, 3, 60)) return `${label}: ความเร็วตัวอักษรวิ่งไม่ถูกต้อง`;
    const b = l.box;
    if (!isHex(b.color) || !inRange(b.alpha, 0, 100) || !inRange(b.radius, 0, 999) || !inRange(b.pad, 0, 200)) return `${label}: กล่องพื้นหลังไม่ถูกต้อง`;
    if (!isHex(b.bc) || !inRange(b.bw, 0, 60) || !isHex(b.d3c) || !inRange(b.d3, 0, MAX_DEPTH)) return `${label}: เส้นขอบหรือยกนูนของกล่องไม่ถูกต้อง`;
    if (!isHex(l.d3.color) || !inRange(l.d3.w, 0, MAX_DEPTH)) return `${label}: ยกนูนตัวอักษรไม่ถูกต้อง`;
  }
  return null;
}

/** path ใน Storage ทั้งหมดที่เอกสารใช้ (รูปชั้น + รูปพื้นหลัง) ไม่ซ้ำ */
export function docPaths(doc: SlideDoc | null): string[] {
  if (!doc) return [];
  const out = new Set<string>();
  if (doc.bg.kind === "img") out.add(doc.bg.path);
  for (const l of doc.layers) if (l.type === "image" && l.src && "path" in l.src) out.add(l.src.path);
  return [...out];
}

/** ข้อความชั้นแรกที่ไม่ว่าง (บรรทัดแรก ≤60 ตัว) — ใช้ตั้งชื่อสื่ออัตโนมัติ */
export function docSummary(doc: SlideDoc): string {
  for (const l of doc.layers) {
    if ((l.type !== "text" && l.type !== "led") || l.hidden) continue;
    const line = l.text.split("\n").map((s) => s.trim()).find(Boolean);
    if (line && !/^[!\s]*ประกาศด่วน$/.test(line) && line !== "สาระสุขภาพ") return line.slice(0, 60);
  }
  return "";
}

export function nextLayerId(doc: SlideDoc): number {
  return doc.layers.reduce((m, l) => Math.max(m, l.id), 0) + 1;
}
