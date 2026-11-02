"use client";

import { type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useState } from "react";
import { type DrawLayer, type Ori, type ShapeLayer, type SlideDoc, SLIDE_REF } from "@/lib/signage/slide-doc.pure";
import {
  type AssetResolver, EXIT_SEC, animStyle, bgCss, fillStyle, fitScale, imageFilter, imageFrameStyle, imageStyle, layerBoxStyle, rgba, shapeFilter, shapePoints, sharpFilterId, sharpKernel, strokeStyle, textStyle,
} from "@/lib/signage/slide-render.pure";
import { LedBoard } from "./slide-led";
import "./slide-canvas.css";

// ตัววาดสไลด์ข้อความตัวเดียว — ตัวแก้ไข ภาพย่อหลังบ้าน และหน้าเล่น /tv ใช้ร่วมกัน
// วาดที่ขนาดอ้างอิง (1920×1080 / 1080×1920) แล้ว scale ลงตามกล่อง · สไตล์ทั้งหมดเป็น inline (ไม่พึ่งไฟล์ CSS)
// ต้องมี slideFontClass (src/lib/signage/slide-fonts.ts) ครอบไว้ที่ใดที่หนึ่งด้านบน ไม่งั้นฟอนต์ตกเป็นฟอนต์ระบบ

function ShapeArt({ l, ori }: { l: ShapeLayer; ori: Ori }) {
  const w = l[ori].w, h = l[ori].h ?? l[ori].w, fill = rgba(l.fill);
  const line = l.stroke.on ? { stroke: rgba(l.stroke.color), strokeWidth: l.stroke.w } : {};
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" style={{ display: "block", overflow: "visible", pointerEvents: "none" }}>
      {l.shape === "rect" && <rect width={w} height={h} rx={l.radius} fill={fill} {...line} />}
      {l.shape === "circle" && <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={fill} {...line} />}
      {l.shape === "line" && <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke={fill} strokeWidth={l.stroke.on ? l.stroke.w : 12} strokeLinecap="round" />}
      {(l.shape === "tri" || l.shape === "star" || l.shape === "arrow") && <polygon points={shapePoints(l.shape, w, h)} fill={fill} {...line} />}
    </svg>
  );
}

function InkArt({ l, ori, fx }: { l: DrawLayer; ori: Ori; fx?: CSSProperties }) {
  const [w, h] = SLIDE_REF[ori];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, opacity: l.opacity / 100, pointerEvents: "none", ...fx }}>
      {l.ink[ori].map((s, i) => <polyline key={i} points={s.pts.join(" ")} fill="none" stroke={rgba(s.c)} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  );
}

export function SlideCanvas({
  doc, ori, resolve, scale = 1, editing = false, play, onLayerPointerDown, onLayerDoubleClick, className,
}: {
  doc: SlideDoc; ori: Ori; resolve: AssetResolver; scale?: number; editing?: boolean; className?: string;
  /** เล่นการเคลื่อนไหว (ทีวี/ปุ่มเล่นตัวอย่าง) — exitInMs = อีกกี่มิลลิวินาทีสไลด์จบ · null = ค้างไว้ไม่มีตอนออก · เปลี่ยนรอบให้เปลี่ยน key ของคอมโพเนนต์ */
  play?: { exitInMs: number | null };
  onLayerPointerDown?: (id: number, e: ReactPointerEvent<HTMLDivElement>) => void;
  onLayerDoubleClick?: (id: number) => void;
}) {
  const [w, h] = SLIDE_REF[ori];
  const [exiting, setExiting] = useState(false);
  const exitInMs = play?.exitInMs ?? null;
  useEffect(() => {
    if (exitInMs === null) return;
    const t = setTimeout(() => setExiting(true), Math.max(0, exitInMs - EXIT_SEC * 1000));
    return () => clearTimeout(t);
  }, [exitInMs]);
  const live = editing || !!play; // ภาพย่อหลังบ้านไม่วิ่ง
  return (
    <div
      className={className}
      style={{
        position: "absolute", left: 0, top: 0, width: w, height: h, overflow: "hidden",
        transform: `scale(${scale})`, transformOrigin: "0 0", background: bgCss(doc, ori, resolve),
      }}
    >
      {doc.layers.map((l) => {
        if (l.hidden) return null;
        const fx = play ? animStyle(l, exiting ? "exit" : "enter") : undefined;
        const ev = editing
          ? { "data-id": l.id, onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => onLayerPointerDown?.(l.id, e), onDoubleClick: () => onLayerDoubleClick?.(l.id) }
          : {};
        if (l.type === "draw") return <InkArt key={l.id} l={l} ori={ori} fx={fx} />; // ไม่รับคลิก เลือกจากรายการชั้นเท่านั้น (ไม่งั้นบังทุกชิ้นด้านล่าง)
        if (l.type === "shape") return <div key={l.id} {...ev} style={{ ...layerBoxStyle(l, ori), filter: shapeFilter(l), ...fx }}><ShapeArt l={l} ori={ori} /></div>;
        if (l.type === "led") return <div key={l.id} {...ev} style={{ ...layerBoxStyle(l, ori), ...fx }}><LedBoard l={l} ori={ori} live={live} /></div>;
        if (l.type === "image") {
          const url = l.src ? resolve(l.src) : null;
          if (!url) {
            if (!editing) return null;
            // ช่องว่างรอใส่รูป — เห็นเฉพาะในตัวแก้ไข
            return (
              <div key={l.id} {...ev} style={{ ...layerBoxStyle(l, ori), aspectRatio: "3 / 1", border: "4px dashed rgb(0 0 0 / .35)", borderRadius: 12, display: "grid", placeItems: "center", color: "rgb(0 0 0 / .5)", fontSize: Math.max(18, l[ori].w / 14), background: "rgb(255 255 255 / .35)" }}>
                {l.name || "รูป"} — กดเลือกรูป
              </div>
            );
          }
          return (
            <div key={l.id} {...ev} style={{ ...layerBoxStyle(l, ori), filter: imageFilter(l), ...fx }}>
              {l.img.sharp > 0 && (
                <svg width={0} height={0} aria-hidden="true" style={{ position: "absolute" }}>
                  <filter id={sharpFilterId(l.img.sharp)}><feConvolveMatrix order={3} preserveAlpha kernelMatrix={sharpKernel(l.img.sharp)} /></filter>
                </svg>
              )}
              <div style={imageFrameStyle(l, ori)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" draggable={false} style={imageStyle(l, ori)} />
              </div>
            </div>
          );
        }
        const mq = l.mq.on && live;
        return (
          <div key={l.id} {...ev} style={{ ...layerBoxStyle(l, ori), ...fx }}>
            <div style={textStyle(l)}>
              <div style={{ position: "relative", width: "100%", ...(mq ? { overflow: "hidden" } : {}) }}>
                <div style={mq ? ({ position: "relative", width: "max-content", whiteSpace: "nowrap", animation: `sf-mq ${l.mq.sec}s linear infinite`, "--mq-w": `${l[ori].w}px` } as CSSProperties) : { position: "relative" }}>
                  {l.stroke.on && <span aria-hidden="true" style={strokeStyle(l)}>{l.text}</span>}
                  <span style={fillStyle(l)}>{l.text}</span>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** สเกลให้ผืนขนาดอ้างอิงพอดีกล่องที่ ref ชี้ (ตามขนาดจริงของกล่อง) */
export function useSlideScale(ref: RefObject<HTMLElement | null>, ori: Ori, pad = 0): number {
  const [s, setS] = useState(0.1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const upd = () => setS(fitScale(ori, Math.max(1, el.clientWidth - pad * 2), Math.max(1, el.clientHeight - pad * 2)));
    upd();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", upd);
      return () => window.removeEventListener("resize", upd);
    }
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, ori, pad]);
  return s;
}

/** ภาพย่อสไลด์ขนาดคงที่ (หลังบ้าน) — กว้าง width px ตามสัดส่วนแนวจอ */
export function SlideThumb({ doc, ori, resolve, width }: { doc: SlideDoc; ori: Ori; resolve: AssetResolver; width: number }) {
  const [rw, rh] = SLIDE_REF[ori];
  const s = width / rw;
  return (
    <span style={{ position: "relative", display: "block", width, height: Math.round(rh * s), overflow: "hidden" }} aria-hidden="true">
      <SlideCanvas doc={doc} ori={ori} resolve={resolve} scale={s} />
    </span>
  );
}
