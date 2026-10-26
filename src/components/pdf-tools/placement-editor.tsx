"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { PdfPageCanvas } from "./pdf-parts";
import { clampBox, nudgeBox, type PlacedBox } from "@/lib/pdf-tools/placement.pure";
import type { LoadedPdf } from "@/lib/pdf-tools/engine";

/**
 * ตัวแก้ไขวางกล่องบนหน้า — ใช้ร่วมกันระหว่างลายเซ็น/ตรา (/tools/pdf/sign) และปิดทับข้อมูล (/tools/pdf/redact)
 * ซ้าย: แถบเลือกหน้า · ขวา: หน้าใหญ่ + กล่อง (พิกัด % ของหน้าที่เห็น — placement.pure.ts)
 * ลากกล่องเพื่อย้าย · มุมขวาล่างเพื่อย่อขยาย · draw = ลากบนพื้นที่ว่างเพื่อวาดกล่องใหม่ (ปิดทับ)
 * คีย์บอร์ด: เลือกกล่องแล้วกดลูกศร (Shift = ทีละ 5%) · Delete ลบ — ทำได้ครบโดยไม่ต้องใช้เมาส์
 */
type Drag = { kind: "move" | "resize" | "draw"; id: number; px: number; py: number; start: PlacedBox };

export function PlacementEditor({
  pdf, page, onPage, boxes, onChange, selected, onSelect, draw, boxLabel, renderBox, showOnPage,
}: {
  pdf: LoadedPdf;
  page: number;
  onPage: (p: number) => void;
  boxes: PlacedBox[];
  onChange: (next: PlacedBox[]) => void;
  selected: number | null;
  onSelect: (id: number | null) => void;
  draw: boolean;
  boxLabel: (b: PlacedBox) => string;
  renderBox: (b: PlacedBox) => ReactNode;
  /** กล่องไหนแสดงบนหน้าปัจจุบัน (ลายเซ็น "ทุกหน้า" แสดงทุกหน้า) */
  showOnPage?: (b: PlacedBox, page: number) => boolean;
}) {
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [live, setLiveState] = useState<PlacedBox | null>(null);
  // ค่าล่าสุดเก็บใน ref ด้วย — ลากเร็วจนปล่อยเมาส์ก่อน React วาดใหม่ up() ต้องเห็นตำแหน่งสุดท้าย ไม่ใช่ของรอบก่อน
  const liveRef = useRef<PlacedBox | null>(null);
  const setLive = (b: PlacedBox | null) => { liveRef.current = b; setLiveState(b); };
  const shown = boxes.filter((b) => (showOnPage ? showOnPage(b, page) : b.page === page));

  const pct = (e: PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const p = pct(e);
    const t = e.target as HTMLElement;
    const handle = t.closest<HTMLElement>("[data-rz]");
    const el = t.closest<HTMLElement>("[data-box]");
    if (handle || el) {
      const id = Number((handle ?? el)!.dataset.rz ?? el!.dataset.box);
      const b = boxes.find((x) => x.id === id);
      if (!b) return;
      onSelect(id);
      drag.current = { kind: handle ? "resize" : "move", id, px: p.x, py: p.y, start: b };
    } else if (draw) {
      const id = Math.max(0, ...boxes.map((b) => b.id)) + 1;
      const b: PlacedBox = { id, page, x: p.x, y: p.y, w: 0, h: 0 };
      drag.current = { kind: "draw", id, px: p.x, py: p.y, start: b };
      setLive(b);
      onSelect(id);
    } else {
      onSelect(null);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const p = pct(e);
    const s = d.start;
    const next =
      d.kind === "move" ? clampBox({ ...s, x: s.x + p.x - d.px, y: s.y + p.y - d.py })
      : d.kind === "resize" ? clampBox({ ...s, w: s.w + p.x - d.px, h: s.h + p.y - d.py })
      : { ...s, x: Math.min(p.x, d.px), y: Math.min(p.y, d.py), w: Math.abs(p.x - d.px), h: Math.abs(p.y - d.py) };
    setLive(next);
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    // คิดตำแหน่งจากจุดที่ปล่อยด้วย — บางอุปกรณ์ส่งแค่กดกับปล่อย ไม่มี pointermove ระหว่างทาง
    if (drag.current && e.type === "pointerup") move(e);
    const d = drag.current;
    const live = liveRef.current;
    drag.current = null;
    if (!d || !live) { setLive(null); return; }
    if (d.kind === "draw") {
      // ลากสั้นเกินไป = แค่แตะ ไม่ใช่วาดกล่อง
      if (live.w >= 2 && live.h >= 1) onChange([...boxes, clampBox(live)]);
      else onSelect(null);
    } else {
      onChange(boxes.map((b) => (b.id === d.id ? { ...live, page: b.page } : b)));
    }
    setLive(null);
  }
  function key(e: KeyboardEvent<HTMLButtonElement>, b: PlacedBox) {
    const step = e.shiftKey ? 5 : 1;
    const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (mv[e.key]) {
      e.preventDefault();
      onChange(boxes.map((x) => (x.id === b.id ? { ...nudgeBox(x, ...mv[e.key]), page: x.page } : x)));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onChange(boxes.filter((x) => x.id !== b.id));
      onSelect(null);
    }
  }

  const render = [...shown.filter((b) => b.id !== live?.id), ...(live && (live.page === page || showOnPage) ? [live] : [])];
  return (
    <div className="nxpdf-ed">
      <ol className="nxpdf-strip" aria-label="เลือกหน้า">
        {Array.from({ length: pdf.pageCount }, (_, i) => {
          const has = boxes.some((b) => (showOnPage ? showOnPage(b, i) : b.page === i));
          return (
            <li key={i}>
              <button type="button" className={`nxpdf-thumb${i === page ? " on" : ""}`} onClick={() => { onPage(i); onSelect(null); }} aria-current={i === page} aria-label={`หน้า ${i + 1}${has ? " (มีกล่อง)" : ""}`}>
                <span className="nxpdf-sheet nxpdf-static real"><PdfPageCanvas src={pdf} page={i} /></span>
                <b>{i + 1}{has ? " •" : ""}</b>
              </button>
            </li>
          );
        })}
      </ol>
      <div className={`nxpdf-canvas${draw ? " draw" : ""}`} ref={area} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span className="nxpdf-sheet nxpdf-bigsheet real"><PdfPageCanvas src={pdf} page={page} renderWidth={900} /></span>
        {render.map((b) => (
          <button
            key={b.id}
            type="button"
            className={`nxpdf-box ${draw ? "redact" : "sig"}${b.id === selected ? " on" : ""}`}
            data-box={b.id}
            style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }}
            onFocus={() => onSelect(b.id)}
            onKeyDown={(e) => key(e, b)}
            aria-label={`${boxLabel(b)} — ลูกศรเพื่อเลื่อน Delete เพื่อลบ`}
          >
            {renderBox(b)}
            <span className="nxpdf-rz" data-rz={b.id} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
