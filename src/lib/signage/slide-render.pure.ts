// สูตรสไตล์ของสไลด์ข้อความ (pure) — ใช้ร่วมกันโดย SlideCanvas ในตัวแก้ไข ภาพย่อหลังบ้าน และหน้าเล่น /tv
// ตรงกับ layerHtml/bgCss ของ docs/mockups/signage-editor.src.html · ห้ามพึ่ง DOM ที่นี่
import type { CSSProperties } from "react";
import { type ImageLayer, type LedLayer, type Ori, type ShapeLayer, type SlideDoc, type SlideFont, type SlideLayer, type TextLayer, SLIDE_REF } from "./slide-doc.pure";
import { TEMPLATES } from "./slide-templates.pure";

/** แปลงที่อยู่รูปเป็น URL ที่วาดได้ — null = ข้ามชั้นนั้น (ไฟล์หาย/ยังไม่โหลด) */
export type AssetResolver = (src: { builtin: "semed-logo" } | { path: string }) => string | null;

/** hex (#rrggbb หรือ #rrggbbaa) → rgb() คูณความโปร่ง alphaPct (0–100) */
export function rgba(hex: string, alphaPct = 100): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.slice(0, 6), 16);
  const al = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${(alphaPct / 100) * al})`;
}

const cssUrl = (u: string) => `url("${u.replace(/["\\\n\r]/g, (c) => encodeURIComponent(c))}")`;

export function bgCss(doc: SlideDoc, ori: Ori, resolve: AssetResolver): string {
  const bg = doc.bg;
  if (bg.kind === "tpl") {
    if (!TEMPLATES[doc.tpl]) return "#000000"; // ข้อมูลเก่าที่แบบถูกเอาออกไปแล้ว — ห้ามทำหน้าเล่นพัง
    const sw = `${Math.round(Math.min(...SLIDE_REF[ori]) * 0.62)}px`;
    return TEMPLATES[doc.tpl].bgCss.replace(/\{\{SW\}\}/g, sw);
  }
  if (bg.kind === "solid") return bg.c1;
  if (bg.kind === "grad") return `linear-gradient(${bg.angle}deg, ${bg.c1}, ${bg.c2})`;
  const u = resolve({ path: bg.path });
  return u ? `${cssUrl(u)} center / cover no-repeat` : "#000000";
}

export function layerBoxStyle(l: SlideLayer, ori: Ori): CSSProperties {
  const p = l[ori];
  return { position: "absolute", left: p.x, top: p.y, width: p.w, ...(p.h !== undefined ? { height: p.h } : {}), transform: `rotate(${p.r}deg)`, transformOrigin: "50% 50%", opacity: l.opacity / 100 };
}

const slug = (f: SlideFont) => f.toLowerCase().replace(/\s+/g, "-");
/** ฟอนต์ที่ฝังในระบบผ่าน next/font (ตัวแปร --sf-*) ตามด้วยชื่อจริง เผื่อเครื่องมีฟอนต์อยู่แล้ว */
export function fontFamily(f: SlideFont): string {
  return `var(--sf-${slug(f)}), '${f}', sans-serif`;
}
export const fontVarName = (f: SlideFont) => `--sf-${slug(f)}`;

/** ยกนูน 3 มิติ = เงาทึบซ้อนทีละพิกเซลไปทางขวาล่าง */
export function depthShadow(n: number, color: string): string {
  return Array.from({ length: n }, (_, i) => `${i + 1}px ${i + 1}px 0 ${rgba(color)}`).join(", ");
}

function boxStyle(b: TextLayer["box"]): CSSProperties {
  const sh = [b.d3 > 0 ? depthShadow(b.d3, b.d3c) : "", b.sh ? "0 18px 40px rgb(0 0 0 / .35)" : ""].filter(Boolean).join(", ");
  return {
    background: rgba(b.color, b.alpha), borderRadius: b.radius, padding: b.pad, boxSizing: "border-box",
    ...(b.bw > 0 ? { border: `${b.bw}px solid ${rgba(b.bc)}` } : {}), ...(sh ? { boxShadow: sh } : {}),
  };
}

/** กล่องข้อความ (ฟอนต์ + กล่องพื้นหลัง) — ยืดสูงแล้วข้อความอยู่กึ่งกลางแนวตั้ง */
export function textStyle(l: TextLayer): CSSProperties {
  return {
    position: "relative", display: "flex", alignItems: "center", height: "100%", whiteSpace: "pre-wrap", overflowWrap: "anywhere",
    fontFamily: fontFamily(l.font), fontSize: l.size, fontWeight: l.weight, fontStyle: l.italic ? "italic" : "normal",
    textDecoration: l.underline ? "underline" : "none", lineHeight: l.lh, letterSpacing: `${l.ls / 100}em`, textAlign: l.align,
    ...(l.box.on ? boxStyle(l.box) : {}),
  };
}

const textShadow = (l: TextLayer) => [l.d3.w > 0 ? depthShadow(l.d3.w, l.d3.color) : "", l.shadow.on ? `${l.shadow.x}px ${l.shadow.y}px ${l.shadow.blur}px ${rgba(l.shadow.color, l.shadow.alpha)}` : ""].filter(Boolean).join(", ") || undefined;

/** ชั้นเติมสี (บนสุด) — มีเส้นขอบแล้วเงาย้ายไปอยู่ชั้นเส้นขอบ */
export function fillStyle(l: TextLayer): CSSProperties {
  return { position: "relative", color: rgba(l.color), textShadow: l.stroke.on ? undefined : textShadow(l) };
}

/** ชั้นเส้นขอบตัวอักษร (ซ้อนใต้) — -webkit-text-stroke หนา×2 ครึ่งในถูกชั้นเติมสีทับ ใช้ได้บน WebView ทีวีเก่า */
export function strokeStyle(l: TextLayer): CSSProperties {
  return {
    position: "absolute", inset: 0, color: "transparent", pointerEvents: "none",
    WebkitTextStroke: `${l.stroke.w * 2}px ${l.stroke.color}`, textShadow: textShadow(l),
  };
}

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
/** เส้นขอบรูป = drop-shadow 8 ทิศ · เงา = drop-shadow อีกชั้น */
export function imageFilter(l: ImageLayer): string | undefined {
  const f: string[] = [];
  if (l.stroke.on) for (const [x, y] of DIRS) f.push(`drop-shadow(${(x * l.stroke.w).toFixed(1)}px ${(y * l.stroke.w).toFixed(1)}px 0 ${l.stroke.color})`);
  if (l.shadow.on) f.push(`drop-shadow(${l.shadow.x}px ${l.shadow.y}px ${l.shadow.blur}px ${rgba(l.shadow.color, l.shadow.alpha)})`);
  return f.length ? f.join(" ") : undefined;
}

/** วินาทีของการเล่นตอนออก (เท่ากันทุกแบบ) */
export const EXIT_SEC = 0.7;
const hasFx = (x: string) => x !== "none";
/** สไตล์การเคลื่อนไหวของชั้น — ไม่มีการเคลื่อนไหวในช่วงนั้น = ไม่ใส่อะไร */
export function animStyle(l: SlideLayer, phase: "enter" | "exit"): CSSProperties {
  const a = l.anim;
  if (phase === "enter") return hasFx(a.enter) ? { animation: `sf-${a.enter} ${a.dur}s ease-out ${a.delay}s both` } : {};
  return hasFx(a.exit) ? { animation: `sf-x-${a.exit} ${EXIT_SEC}s ease-in both` } : {};
}
/** เวลาที่ชั้นทั้งหมดเข้าจอครบ (มิลลิวินาที) — ใช้กับปุ่มเล่นตัวอย่าง */
export function enterEndMs(doc: SlideDoc): number {
  return Math.round(Math.max(0, ...doc.layers.filter((l) => !l.hidden && hasFx(l.anim.enter)).map((l) => l.anim.delay + l.anim.dur)) * 1000);
}
export const hasExit = (doc: SlideDoc) => doc.layers.some((l) => !l.hidden && hasFx(l.anim.exit));

/** สีเม็ดไฟ ณ คอลัมน์ q ของข้อความ — สีผูกกับตัวอักษร จึงวิ่งไปพร้อมข้อความ */
export function ledTone(mode: LedLayer["mode"], colors: LedLayer["colors"], q: number): string {
  if (mode === "rainbow") return `hsl(${(q * 4) % 360} 100% 58%)`;
  if (mode === "tri") return colors[Math.floor((q % 60) / 20)];
  return colors[0];
}

/** จุดของรูปทรงเหลี่ยมในกรอบ w×h (rect/circle/line วาดด้วยธาตุ SVG ของมันเอง) */
export function shapePoints(shape: ShapeLayer["shape"], w: number, h: number): string {
  if (shape === "tri") return `${w / 2},0 ${w},${h} 0,${h}`;
  if (shape === "star") {
    return Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? 0.4 : 1, t = -Math.PI / 2 + (i * Math.PI) / 5;
      return `${(w / 2 + (w / 2) * r * Math.cos(t)).toFixed(1)},${(h / 2 + (h / 2) * r * Math.sin(t)).toFixed(1)}`;
    }).join(" ");
  }
  return `0,${h * 0.35} ${w * 0.65},${h * 0.35} ${w * 0.65},0 ${w},${h / 2} ${w * 0.65},${h} ${w * 0.65},${h * 0.65} 0,${h * 0.65}`;
}

/** ยกนูนกับเงาของรูปทรงตามขอบจริง */
export function shapeFilter(l: ShapeLayer): string | undefined {
  const f: string[] = [];
  if (l.d3.w > 0) f.push(`drop-shadow(${l.d3.w}px ${l.d3.w}px 0 ${rgba(l.d3.color)})`);
  if (l.shadow.on) f.push(`drop-shadow(${l.shadow.x}px ${l.shadow.y}px ${l.shadow.blur}px ${rgba(l.shadow.color, l.shadow.alpha)})`);
  return f.length ? f.join(" ") : undefined;
}

/** กรอบรูป: ตัดมุมโค้ง + ส่วนเกินจากครอป */
export function imageFrameStyle(l: ImageLayer, ori: Ori): CSSProperties {
  return { overflow: "hidden", borderRadius: l.img.radius, ...(l[ori].h !== undefined ? { height: "100%" } : {}) };
}

export const sharpFilterId = (sharp: number) => `sf-sharp-${sharp}`;
/** เมทริกซ์ความคมชัด (unsharp แบบ 3×3) ของ feConvolveMatrix */
export function sharpKernel(sharp: number): string {
  const a = sharp / 25;
  return `0 ${-a} 0 ${-a} ${1 + 4 * a} ${-a} 0 ${-a} 0`;
}

/** ตัวรูป: ครอป/พลิกด้วย transform · ปรับแสงสีด้วย filter (ใส่เฉพาะค่าที่เปลี่ยนจากเดิม) */
export function imageStyle(l: ImageLayer, ori: Ori): CSSProperties {
  const m = l.img, z = m.zoom / 100;
  const f = [
    m.bright !== 100 ? `brightness(${m.bright}%)` : "", m.contrast !== 100 ? `contrast(${m.contrast}%)` : "", m.satur !== 100 ? `saturate(${m.satur}%)` : "",
    m.hue ? `hue-rotate(${m.hue}deg)` : "", m.warm ? `sepia(${m.warm}%)` : "", m.gray ? `grayscale(${m.gray}%)` : "",
    m.blur ? `blur(${m.blur}px)` : "", m.sharp ? `url(#${sharpFilterId(m.sharp)})` : "",
  ].filter(Boolean).join(" ");
  const flip = m.flipX || m.flipY || z !== 1;
  return {
    display: "block", width: "100%", height: l[ori].h !== undefined ? "100%" : "auto", objectFit: "cover", pointerEvents: "none", userSelect: "none",
    ...(flip ? { transform: `scale(${(m.flipX ? -1 : 1) * z}, ${(m.flipY ? -1 : 1) * z})`, transformOrigin: `${m.ox}% ${m.oy}%` } : {}),
    ...(f ? { filter: f } : {}),
  };
}

/** สเกลให้ผืนขนาดอ้างอิงพอดีกล่อง w×h */
export function fitScale(ori: Ori, w: number, h: number): number {
  const [rw, rh] = SLIDE_REF[ori];
  return Math.max(0.01, Math.min(w / rw, h / rh));
}
