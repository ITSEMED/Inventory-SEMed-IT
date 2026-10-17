"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "@/components/pm/nx-pm.css";
import "@/components/pm/nx-pm-form-settings.css";
import "@/components/settings/nx-pdf-layout-b.css";

/**
 * ชิ้นส่วนร่วมของตัววางช่องบนแม่แบบ PDF แบบ B (ใบ KPI · ใบขอสิทธิ์ — ผู้ใช้เลือก 2569-10-17)
 * กระดาษขยายเต็มคอลัมน์ (ผู้ใช้สั่ง: ทำให้เต็มหน้า กล่องใหญ่วางง่าย) — ความกว้างวัดจากกรอบจริงด้วย ResizeObserver
 * หน้าตาใช้ชิ้นส่วน nxpf- ของตัวแก้ไขใบ PM (nx-pm-form-settings.css) · ตรรกะลาก/ปรับขนาด/คีย์ลูกศรเหมือนของเดิมทุกประการ
 */

/** ความกว้างเนื้อในของกรอบ (px) = ความกว้างของกระดาษที่ซูม 100% · คืน callback ref เพราะกรอบโผล่หลังโหลดข้อมูลเสร็จ */
export function useFitWidth(fallback = 700) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const cs = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (inner > 0) setW(Math.floor(inner));
    };
    read();
    // หน่วงตอนย่อ/ขยายหน้าต่าง — ทุกครั้งที่ความกว้างเปลี่ยน ภาพ PDF ต้องวาดใหม่ทั้งหน้า
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(read, 120); });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [el]);
  return [setEl, w] as const;
}

export function NumInput({ value, onChange, onFocus, label }: { value: number; onChange: (v: number) => void; onFocus?: () => void; label: string }) {
  return (
    <label>
      {label}
      <input type="number" value={Math.round(value * 10) / 10} onFocus={onFocus} onChange={(e) => onChange(Number(e.target.value) || 0)} className="nxpf-in" />
    </label>
  );
}

/** ปุ่มขยับทีละ 1 pt — ทางเลือกของจอสัมผัส กล่องบนกระดาษเล็กเกินจะลากด้วยนิ้วให้แม่น */
export function NudgePad({ onNudge, hint }: { onNudge: (dx: number, dy: number) => void; hint: string }) {
  return (
    <div className="nxlb-nudge">
      <p><b>ขยับทีละ 1 pt</b>{hint}</p>
      <div className="nxlb-pad">
        <button type="button" className="nxpf-ic u" aria-label="ขยับขึ้น" onClick={() => onNudge(0, -1)}><ArrowUp aria-hidden="true" /></button>
        <button type="button" className="nxpf-ic l" aria-label="ขยับซ้าย" onClick={() => onNudge(-1, 0)}><ArrowLeft aria-hidden="true" /></button>
        <button type="button" className="nxpf-ic d" aria-label="ขยับลง" onClick={() => onNudge(0, 1)}><ArrowDown aria-hidden="true" /></button>
        <button type="button" className="nxpf-ic r" aria-label="ขยับขวา" onClick={() => onNudge(1, 0)}><ArrowRight aria-hidden="true" /></button>
      </div>
    </div>
  );
}

type PdfDoc = Awaited<ReturnType<typeof import("pdfjs-dist")["getDocument"]>["promise"]>;

/**
 * หน้าแรกของ PDF เป็นภาพพื้นหลังด้วย pdfjs-dist (workerSrc แบบ static path กัน Turbopack resolve พัง — เหมือนตัวแก้ไขใบ PM)
 * โหลดไฟล์ครั้งเดียวต่อ URL แล้ววาดใหม่เฉพาะตอนความกว้างเปลี่ยน · ยกเลิกรอบวาดเก่าก่อนวาดรอบใหม่ (canvas เดียวกันวาดซ้อนสองรอบไม่ได้)
 * วาดตามความละเอียดจอ (สูงสุด 2 เท่า) ให้เส้นประบนกระดาษคม เล็งกล่องได้แม่น
 */
export function PdfPageImage({ pdfUrl, widthPx, heightPx }: { pdfUrl: string; widthPx: number; heightPx: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<{ url: string; doc: Promise<PdfDoc> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    setError(null);
    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        if (docRef.current?.url !== pdfUrl) docRef.current = { url: pdfUrl, doc: pdfjsLib.getDocument({ url: pdfUrl }).promise };
        const page = await (await docRef.current.doc).getPage(1);
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: (widthPx * dpr) / page.getViewport({ scale: 1 }).width });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const t = page.render({ canvas, canvasContext: ctx, viewport });
        task = t;
        await t.promise;
      } catch (e) {
        if (!cancelled && (e as Error).name !== "RenderingCancelledException") setError((e as Error).message || "แสดงตัวอย่าง PDF ไม่สำเร็จ");
      }
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [pdfUrl, widthPx]);
  if (error) return <div className="nxpf-pdferr" role="alert"><b>แสดงตัวอย่าง PDF ไม่สำเร็จ</b><span>{error}</span></div>;
  return <canvas ref={canvasRef} className="absolute left-0 top-0" style={{ width: widthPx, height: heightPx }} />;
}

/** ซูม + สถานะ + กระดาษ + คำแนะนำ — กรอบเดียวกันทั้งสองตัวแก้ไข */
export function PaperSheet({ label, zoom, setZoom, dirty, fitRef, widthPx, heightPx, hint, children }: {
  label: string; zoom: number; setZoom: (z: number) => void; dirty: boolean; fitRef: (el: HTMLElement | null) => void;
  widthPx: number; heightPx: number; hint: string; children: React.ReactNode;
}) {
  const z = (d: number) => setZoom(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, +(zoom + d * ZOOM_STEP).toFixed(2))));
  return (
    <section className="nxpm-panel nx-still nxpf-sheet" aria-label={label}>
      <div className="nxpf-bar">
        <div className="nxpf-zoom">
          <button type="button" className="nxpf-ic" onClick={() => z(-1)} disabled={zoom <= ZOOM_MIN} aria-label="ซูมออก"><ZoomOut aria-hidden="true" /></button>
          <button type="button" className="nxpf-ic" onClick={() => setZoom(1)} aria-label={`ซูม ${Math.round(zoom * 100)}% กดเพื่อรีเซ็ตเป็นพอดีกรอบ`}>{Math.round(zoom * 100)}%</button>
          <button type="button" className="nxpf-ic" onClick={() => z(1)} disabled={zoom >= ZOOM_MAX} aria-label="ซูมเข้า"><ZoomIn aria-hidden="true" /></button>
        </div>
        <span className="nxpf-dirty" role="status">
          <i className="nxpf-dot" style={{ "--c": `var(${dirty ? "--nx-warn" : "--nx-ok"})` } as React.CSSProperties} />
          {dirty ? "มีการแก้ไขที่ยังไม่ได้บันทึก" : "บันทึกแล้วทุกช่อง"}
        </span>
      </div>
      <div ref={fitRef} className="nxpf-scroll">
        <div className="nxpf-page" style={{ width: widthPx, height: heightPx }}>{children}</div>
      </div>
      <p className="nxpf-hint">{hint}</p>
    </section>
  );
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;


const KEY_STEP_PX = 1;

/** กล่องช่องบนกระดาษ — ลากย้าย ลากมุมปรับขนาด ลูกศรย้าย Shift+ลูกศรปรับขนาด · ghostOffsetsPx = แถวที่ซ้ำ (เส้นประ) · split = เส้นแบ่งคอลัมน์ย่อยจำลอง */
export function FieldBox({
  label, selected, badge, repeating, split, ghostOffsetsPx = [], xPx, yPx, widthPx, heightPx, xPt, yPt, fontSizePx, align, onSelect, onDragStart, onMove, onResize, canvasWidthPx, canvasHeightPx,
}: {
  label: string; selected: boolean; badge?: string; repeating?: boolean; split?: boolean; ghostOffsetsPx?: number[];
  xPx: number; yPx: number; widthPx: number; heightPx: number; xPt: number; yPt: number; fontSizePx: number; align: "left" | "center" | "right";
  onSelect: () => void; onDragStart: () => void; onMove: (dx: number, dy: number) => void; onResize: (dw: number, dh: number) => void;
  canvasWidthPx: number; canvasHeightPx: number;
}) {
  const dragRef = useRef<{ mode: "move" | "resize"; startX: number; startY: number } | null>(null);
  const [live, setLive] = useState("");

  function start(mode: "move" | "resize", e: React.PointerEvent) {
    e.stopPropagation();
    onSelect();
    onDragStart();
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX, dy = e.clientY - dragRef.current.startY;
    dragRef.current.startX = e.clientX;
    dragRef.current.startY = e.clientY;
    if (dragRef.current.mode === "move") onMove(Math.max(-xPx, Math.min(dx, canvasWidthPx - xPx - widthPx)), Math.max(-yPx, Math.min(dy, canvasHeightPx - yPx - heightPx)));
    else onResize(dx, dy);
  }
  const onPointerUp = () => { dragRef.current = null; };
  function onKeyDown(e: React.KeyboardEvent) {
    const d = ({ ArrowUp: [0, -KEY_STEP_PX], ArrowDown: [0, KEY_STEP_PX], ArrowLeft: [-KEY_STEP_PX, 0], ArrowRight: [KEY_STEP_PX, 0] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    onDragStart();
    if (e.shiftKey) { onResize(d[0], d[1]); setLive(`${label}: ปรับขนาดแล้ว`); }
    else { onMove(Math.max(-xPx, Math.min(d[0], canvasWidthPx - xPx - widthPx)), Math.max(-yPx, Math.min(d[1], canvasHeightPx - yPx - heightPx))); setLive(`${label}: ตำแหน่ง x ${Math.round(xPt)}, y ${Math.round(yPt)} pt`); }
  }

  return (
    <>
      {ghostOffsetsPx.map((o, i) => <i key={i} aria-hidden="true" className={cn("nxpf-ghost", selected && "on")} style={{ left: xPx, top: yPx + o, width: widthPx, height: heightPx }} />)}
      <div
        role="button" tabIndex={0} aria-pressed={selected}
        aria-label={`ช่อง ${label} — ตำแหน่ง x ${Math.round(xPt)} y ${Math.round(yPt)} pt${badge ? ` ${badge}` : ""} — ลูกศรย้าย, Shift+ลูกศรปรับขนาด`}
        onPointerDown={(e) => start("move", e)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onFocus={onSelect} onKeyDown={onKeyDown}
        style={{ left: xPx, top: yPx, width: widthPx, height: heightPx, touchAction: "none" }}
        className={cn("nxpf-box", repeating && "nxlb-rep")}
      >
        {selected && <em aria-hidden="true">{label}{badge ? ` ${badge}` : ""}</em>}
        <u aria-hidden="true" style={{ fontSize: fontSizePx, lineHeight: `${fontSizePx}px`, textAlign: align }}>{label}</u>
        {split && <><i className="nxlb-split" style={{ left: "33.3%" }} aria-hidden="true" /><i className="nxlb-split" style={{ left: "66.6%" }} aria-hidden="true" /></>}
        <div onPointerDown={(e) => start("resize", e)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} aria-hidden="true" title="ลากเพื่อปรับขนาด" style={{ touchAction: "none" }} className="nxpf-grip"><s /></div>
        <span role="status" aria-live="polite" className="sr-only">{live}</span>
      </div>
    </>
  );
}
