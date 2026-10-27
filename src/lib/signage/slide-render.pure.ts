// สูตรสไตล์ของสไลด์ข้อความ (pure) — ใช้ร่วมกันโดย SlideCanvas ในตัวแก้ไข ภาพย่อหลังบ้าน และหน้าเล่น /tv
// ตรงกับ layerHtml/bgCss ของ docs/mockups/signage-editor.src.html · ห้ามพึ่ง DOM ที่นี่
import type { CSSProperties } from "react";
import { type ImageLayer, type Ori, type SlideDoc, type SlideFont, type SlideLayer, type TextLayer, SLIDE_REF } from "./slide-doc.pure";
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
  return { position: "absolute", left: p.x, top: p.y, width: p.w, transform: `rotate(${p.r}deg)`, transformOrigin: "50% 50%", opacity: l.opacity / 100 };
}

const slug = (f: SlideFont) => f.toLowerCase().replace(/\s+/g, "-");
/** ฟอนต์ที่ฝังในระบบผ่าน next/font (ตัวแปร --sf-*) ตามด้วยชื่อจริง เผื่อเครื่องมีฟอนต์อยู่แล้ว */
export function fontFamily(f: SlideFont): string {
  return `var(--sf-${slug(f)}), '${f}', sans-serif`;
}
export const fontVarName = (f: SlideFont) => `--sf-${slug(f)}`;

/** กล่องข้อความ (ฟอนต์ + กล่องพื้นหลัง) */
export function textStyle(l: TextLayer): CSSProperties {
  return {
    position: "relative", whiteSpace: "pre-wrap", overflowWrap: "anywhere",
    fontFamily: fontFamily(l.font), fontSize: l.size, fontWeight: l.weight, fontStyle: l.italic ? "italic" : "normal",
    textDecoration: l.underline ? "underline" : "none", lineHeight: l.lh, letterSpacing: `${l.ls / 100}em`, textAlign: l.align,
    ...(l.box.on ? { background: rgba(l.box.color, l.box.alpha), borderRadius: l.box.radius, padding: l.box.pad } : {}),
  };
}

const textShadow = (l: TextLayer) => (l.shadow.on ? `${l.shadow.x}px ${l.shadow.y}px ${l.shadow.blur}px ${rgba(l.shadow.color, l.shadow.alpha)}` : undefined);

/** ชั้นเติมสี (บนสุด) — มีเส้นขอบแล้วเงาย้ายไปอยู่ชั้นเส้นขอบ */
export function fillStyle(l: TextLayer): CSSProperties {
  return { position: "relative", color: rgba(l.color), textShadow: l.stroke.on ? undefined : textShadow(l) };
}

/** ชั้นเส้นขอบตัวอักษร (ซ้อนใต้) — -webkit-text-stroke หนา×2 ครึ่งในถูกชั้นเติมสีทับ ใช้ได้บน WebView ทีวีเก่า */
export function strokeStyle(l: TextLayer): CSSProperties {
  return {
    position: "absolute", inset: 0, color: "transparent", pointerEvents: "none",
    WebkitTextStroke: `${l.stroke.w * 2}px ${l.stroke.color}`, textShadow: textShadow(l),
    ...(l.box.on ? { padding: l.box.pad } : {}),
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

/** สเกลให้ผืนขนาดอ้างอิงพอดีกล่อง w×h */
export function fitScale(ori: Ori, w: number, h: number): number {
  const [rw, rh] = SLIDE_REF[ori];
  return Math.max(0.01, Math.min(w / rw, h / rh));
}
