"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eraser, Check, Undo2, Maximize2, X, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DEFAULT_SIGNATURE_STYLE, drawInk, parseSignatureStyle,
  type InkPoint, type InkStroke, type SignatureStyle,
} from "@/lib/signature-ink.pure";

interface SignaturePadProps {
  onSave: (dataUrl: string) => void;
  className?: string;
  /**
   * ปุ่ม "บันทึกลายเซ็น" เป็นปุ่มขอบ ไม่ใช่ปุ่มสีทึบ — ใช้ในหน้าต่างที่มีปุ่มยืนยันหลักของตัวเองอยู่แล้ว
   * (หนึ่งหน้าต่างมีปุ่มสีทึบปุ่มเดียว — DESIGN.md §15) ค่าเริ่มต้นคงเป็นปุ่มสีทึบเหมือนเดิม
   */
  quietSave?: boolean;
  /** แจ้งว่ามีเส้นที่วาดไว้แต่ยังไม่ได้กดบันทึก — ให้ฟอร์มที่ครอบอยู่กันการส่งทั้งที่ลายเซ็นยังไม่ถูกเก็บ */
  onPendingChange?: (pending: boolean) => void;
}

/**
 * จุดในเส้นลายเซ็น เก็บเป็นสัดส่วน 0..1 ของกรอบวาด (ไม่ใช่พิกเซล)
 * เพื่อให้ย้ายไปวาดบนกรอบขนาดอื่น (เต็มจอ / หมุนจอ / ปรับขนาดหน้าต่าง) แล้วเส้นไม่หาย
 * t = เวลาที่จุดนั้นเกิด (ms) ใช้คิดเส้นหนาบางตามความเร็ว
 */
export type Stroke = InkStroke;

const INK = "#0f172a";
/** ความหนาเส้นคิดจากด้านที่สั้นกว่าของกรอบ — กรอบเล็กเส้นบาง กรอบใหญ่เส้นหนาขึ้นตามสัดส่วน */
const strokeWidthFor = (w: number, h: number) => Math.max(2, Math.min(w, h) * 0.008);
/** เวลาที่เส้นใช้จัดตัวเป็นเส้นเนียนหลังยกนิ้ว */
const SETTLE_MS = 220;

/**
 * ค่าการปรับเส้นทั้งระบบ (แอดมินตั้งที่ /settings/signature-style) — โหลดครั้งเดียวต่อการเปิดหน้า
 * ผ่าน /api/signature-style (กล่องเซ็นของฟอร์มสาธารณะไม่มี session จึงใช้ server action ไม่ได้)
 * โหลดไม่สำเร็จ = ค่าเริ่มต้น · ผู้เซ็นเปลี่ยนค่าเองไม่ได้ (ผู้ใช้สั่ง 2569-11-07)
 */
let loadedStyle: SignatureStyle = { ...DEFAULT_SIGNATURE_STYLE };
let stylePromise: Promise<SignatureStyle> | null = null;
function loadSignatureStyle(): Promise<SignatureStyle> {
  stylePromise ??= fetch("/api/signature-style", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((v) => { loadedStyle = parseSignatureStyle(v ? JSON.stringify(v) : null); return loadedStyle; })
    .catch(() => loadedStyle);
  return stylePromise;
}
/** override = หน้าตั้งค่าใช้พรีวิวค่าที่ยังไม่บันทึก */
function useSignatureStyle(override?: SignatureStyle): SignatureStyle {
  const [style, setStyle] = useState<SignatureStyle>(loadedStyle);
  useEffect(() => {
    if (override) return;
    let alive = true;
    loadSignatureStyle().then((s) => { if (alive) setStyle(s); });
    return () => { alive = false; };
  }, [override]);
  return override ?? style;
}

/** พื้นที่วาดจริง — ปรับขนาดตามกล่องแม่ × devicePixelRatio และวาดเส้นใหม่ทุกครั้งที่ขนาดเปลี่ยน
 *  (export ให้ components/public/signature-field.tsx ของฟอร์มสาธารณะใช้ตัวเดียวกัน)
 *  ระหว่างลาก = เส้นดิบตามนิ้ว · ยกนิ้ว = เส้นนั้นจัดตัวเป็นเส้นเนียนใน SETTLE_MS (signature-ink.pure.ts) */
export function SignatureCanvas({
  strokes,
  onStrokesChange,
  className,
  styleOverride,
}: {
  strokes: Stroke[];
  onStrokesChange: (next: Stroke[]) => void;
  className?: string;
  styleOverride?: SignatureStyle;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const currentRef = useRef<Stroke>([]);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const style = useSignatureStyle(styleOverride);
  const styleRef = useRef(style);
  styleRef.current = style;
  const settlingRef = useRef<{ stroke: Stroke; f: number } | null>(null);

  /** วาดทุกเส้นใหม่ทั้งหมด (ใช้ตอน resize / undo / clear / ระหว่างจัดตัว) */
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const dpr = canvas.width / width;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawInk(ctx, strokesRef.current, width, height, strokeWidthFor(width, height), styleRef.current, {
      live: drawingRef.current ? currentRef.current : null,
      settling: settlingRef.current,
      ink: INK,
    });
  }, []);

  // ปรับ bitmap ให้ตรงกับขนาดจริง × dpr — เดิม canvas ตายตัว 500×200 แต่ CSS ยืดเต็มความกว้าง
  // ทำให้ลายเซ็นบนมือถือถูกบีบแนวนอนและเส้นเบลอบนจอ retina
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect();
      if (width === 0 || height === 0) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      redraw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [redraw]);

  useEffect(() => {
    redraw();
  }, [strokes, style, redraw]);

  function pointFrom(e: { clientX: number; clientY: number; timeStamp: number }, rect: DOMRect): InkPoint {
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
      t: e.timeStamp,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    // ปากกา/นิ้ว/เมาส์ ใช้เส้นทางเดียวกัน · setPointerCapture กันเส้นขาดตอนลากออกนอกกรอบ
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    currentRef.current = [pointFrom(e, e.currentTarget.getBoundingClientRect())];
    redraw();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    // coalesced events = จุดย่อยระหว่างเฟรม (มือถือส่งมาถี่กว่าที่วาด) — ได้เส้นละเอียดขึ้น ความเร็วแม่นขึ้น
    const native = e.nativeEvent;
    const evs = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    for (const ev of evs.length > 0 ? evs : [native]) currentRef.current.push(pointFrom(ev, rect));
    redraw();
  }

  function settle(stroke: Stroke) {
    if (styleRef.current.smooth <= 0) return;
    settlingRef.current = { stroke, f: 0 };
    const t0 = performance.now();
    const tick = (now: number) => {
      const s = settlingRef.current;
      if (!s || s.stroke !== stroke) return;
      const x = Math.min(1, (now - t0) / SETTLE_MS);
      s.f = 1 - Math.pow(1 - x, 3);
      if (x >= 1) settlingRef.current = null;
      redraw();
      if (x < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function handlePointerUp() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const stroke = currentRef.current;
    currentRef.current = [];
    if (stroke.length > 0) {
      settle(stroke);
      onStrokesChange([...strokesRef.current, stroke]);
    }
  }

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      aria-label="พื้นที่เซ็นชื่อ"
      role="img"
      className={cn("h-full w-full touch-none select-none bg-white", className)}
    />
  );
}

/**
 * แปลงเส้นเป็น PNG ขนาดคงที่ เพื่อให้ไฟล์ที่บันทึกมีขนาดเท่ากันเสมอไม่ว่าเซ็นบนจอไหน
 * ใช้การปรับเส้นชุดเดียวกับที่เห็นบนจอ (ค่าทั้งระบบที่โหลดแล้ว หรือ style ที่ส่งมา)
 */
export function strokesToDataUrl(strokes: Stroke[], width = 1000, height = 400, style: SignatureStyle = loadedStyle): string | null {
  if (strokes.length === 0) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // ขั้นต่ำ 6px (ไม่ใช่ 3.2 ที่ strokeWidthFor คืนให้ที่ 1000×400) — ภาพนี้ถูกย่อไปโชว์ในกล่องพรีวิว
  // กว้างราว 112px ด้วย object-contain เส้น 3.2px จึงเหลือ ~0.36 CSS px คือจางจนแทบมองไม่เห็น
  // (ส่วนหนึ่งของอาการ "เซ็นแล้วลายเซ็นหาย" ที่ผู้ใช้แจ้ง 2569-08-30 — อีกส่วนคือพื้นหลังการ์ดสีเข้ม)
  // เส้นหนาบางลดได้ถึง 0.45× → ช่วงบางสุดยังราว 2.7px ซึ่งตั้งใจให้เห็นน้ำหนักเส้นแบบปากกา
  drawInk(ctx, strokes, width, height, Math.max(6, strokeWidthFor(width, height)), style, { ink: INK });
  return canvas.toDataURL("image/png");
}

export function SignaturePad({ onSave, className, quietSave, onPendingChange }: SignaturePadProps) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const hasDrawn = strokes.length > 0;
  useEffect(() => { onPendingChange?.(hasDrawn); }, [hasDrawn, onPendingChange]);

  // แนะนำให้หมุนจอตอนเซ็นเต็มจอ — iOS Safari ไม่รองรับการสั่งล็อกแนวจอด้วยโค้ด
  // (screen.orientation.lock ใช้ไม่ได้) จึงทำได้แค่บอกใบ้ และต้องเซ็นได้ทั้งสองแนวอยู่ดี
  useEffect(() => {
    if (!fullscreen) return;
    const mq = window.matchMedia("(orientation: portrait)");
    const update = () => setPortrait(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [fullscreen]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    // กันหน้าเบื้องหลังเลื่อนขณะเซ็น
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // แผงเต็มจอนี้ portal ไป document.body = อยู่ "นอก" DialogContent ของ Radix
    // DismissableLayer ของ Radix ดัก pointerdown ที่ document แล้วถือว่าเป็นการคลิกนอก dialog
    // → จะปิด dialog ที่อยู่ข้างหลังทิ้งทันทีที่แตะจะเซ็น ต้องหยุด event ไม่ให้ขึ้นไปถึง document
    //
    // ต้องดักที่ document.body ไม่ใช่ที่ตัว overlay: React ผูก listener ของ portal ไว้ที่
    // container ของ portal (= body) ถ้าไปหยุดตั้งแต่ชั้น overlay ซึ่งอยู่ "ต่ำกว่า" body
    // ในสาย bubble ตัว React จะไม่ได้รับ event เลย → onPointerDown ของ canvas ไม่ทำงาน เซ็นไม่ติด
    // (เจอจริงตอนเทสต์) ลำดับที่ต้องการคือ: canvas → body (React แจกจ่ายให้ canvas) → หยุดที่นี่
    const stopAtBody = (e: Event) => {
      if (overlayRef.current?.contains(e.target as Node)) e.stopPropagation();
    };
    document.body.addEventListener("pointerdown", stopAtBody);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      document.body.removeEventListener("pointerdown", stopAtBody);
    };
  }, [fullscreen]);

  const clear = () => setStrokes([]);
  const undo = () => setStrokes((s) => s.slice(0, -1));

  const save = () => {
    const dataUrl = strokesToDataUrl(strokes);
    if (!dataUrl) return;
    onSave(dataUrl);
    setFullscreen(false);
  };

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      {/* ย้ายมาจากมุมขวาบนของกรอบวาด (absolute ทับ canvas) — เดิมกินพื้นที่ราวหนึ่งในสี่ของกรอบสูง
          160px มุมขวาบน ซึ่งเป็นจุดที่คนถนัดขวาเริ่มลากเส้นลายเซ็นพอดี นิ้วจึงไปโดนปุ่มแทนวาดเส้น
          (พบตอนรีวิวมือถือ 2569-08-30) ย้ายมาไว้แถวปุ่มด้านล่างแทน ไม่ทับพื้นที่วาดอีกต่อไป */}
      <button
        type="button"
        onClick={() => setFullscreen(true)}
        className="flex min-h-[44px] sm:min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl border border-border bg-background/60 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        เซ็นเต็มจอ
      </button>
      <button
        type="button"
        onClick={undo}
        disabled={!hasDrawn}
        className="flex min-h-[44px] sm:min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl border border-border bg-background/60 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
        เลิกทำ
      </button>
      <button
        type="button"
        onClick={clear}
        disabled={!hasDrawn}
        className="flex min-h-[44px] sm:min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl border border-border bg-background/60 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
        ล้าง
      </button>
      <button
        type="button"
        onClick={save}
        disabled={!hasDrawn}
        className={cn(
          "flex min-h-[44px] sm:min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50",
          quietSave ? "border border-primary/60 bg-primary/10 text-foreground hover:bg-primary/15" : "bg-primary text-primary-foreground hover:brightness-110",
        )}
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        บันทึกลายเซ็น
      </button>
    </div>
  );

  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative h-40 overflow-hidden rounded-xl border border-border">
        <SignatureCanvas strokes={strokes} onStrokesChange={setStrokes} />
        {!hasDrawn && (
          <p className="pointer-events-none absolute inset-x-0 bottom-3 px-3 text-center text-xs text-slate-400">
            เซ็นชื่อในกรอบนี้ หรือกด “เซ็นเต็มจอ” เพื่อให้พื้นที่กว้างขึ้น
          </p>
        )}
      </div>
      {actions}

      {fullscreen && createPortal(
        <div
          ref={overlayRef}
          role="dialog"
          aria-modal="true"
          aria-label="เซ็นชื่อเต็มจอ"
          // NB: แผงนี้ portal ไป document.body — Radix Dialog (modal) ตั้ง pointer-events:none ทั้ง body
          // จึงต้องใส่ `pointer-events-auto` ไม่งั้นจะเซ็นไม่ได้เลยเมื่อ SignaturePad อยู่ใน dialog
          // (บั๊กเดียวกับที่ DatePicker เคยเจอ — ดูคอมเมนต์ใน ui/date-picker.tsx)
          className="pointer-events-auto fixed inset-0 z-[200] flex flex-col bg-white [overscroll-behavior:contain]"
          style={{
            // 100dvh ไม่ใช่ 100vh — แถบ URL ของ Safari บนมือถือทำให้ 100vh ล้นจอ
            height: "100dvh",
            paddingTop: "env(safe-area-inset-top)",
            paddingBottom: "env(safe-area-inset-bottom)",
            paddingLeft: "env(safe-area-inset-left)",
            paddingRight: "env(safe-area-inset-right)",
          }}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-800">เซ็นชื่อผู้ปฏิบัติงาน</p>
              {portrait && (
                <p className="flex items-center gap-1 text-xs text-slate-500">
                  <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                  หมุนโทรศัพท์เป็นแนวนอนจะเซ็นได้ถนัดกว่า
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              aria-label="ปิดหน้าเซ็นชื่อ"
              className="flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl border border-slate-300 text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative min-h-0 flex-1">
            <SignatureCanvas strokes={strokes} onStrokesChange={setStrokes} />
            {/* เส้นบรรทัดจางๆ ให้เซ็นตรง — ไม่รับ pointer จึงไม่ขวางการวาด */}
            <div className="pointer-events-none absolute inset-x-8 bottom-[28%] border-b border-dashed border-slate-300" />
            {!hasDrawn && (
              <p className="pointer-events-none absolute inset-x-0 bottom-[20%] text-center text-sm text-slate-400">
                เซ็นชื่อที่นี่
              </p>
            )}
          </div>

          <div className="shrink-0 border-t border-slate-200 px-3 py-2">{actions}</div>
        </div>,
        document.body
      )}
    </div>
  );
}
