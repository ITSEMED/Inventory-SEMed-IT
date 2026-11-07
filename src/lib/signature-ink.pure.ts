/**
 * ปรับเส้นลายเซ็นให้เนียน + เส้นหนาบางตามความเร็ว — ใช้กับกล่องเซ็นทุกจุด (SignatureCanvas / strokesToDataUrl)
 * แบบที่ผู้ใช้เลือก: docs/mockups/signature-smoothing.html แบบ B (2569-11-07)
 *
 * หลักการ: เก็บจุดที่เซ็นจริงไว้ครบเสมอ ปรับเฉพาะตอนวาด — ระหว่างลากวาดเส้นดิบตามนิ้ว (ไม่หน่วง)
 * ยกนิ้วแล้วเส้นนั้นค่อย ๆ จัดตัวเป็นเส้นเนียน (settle) · ผู้เซ็นปรับอะไรไม่ได้ ค่ามาจาก
 * AppSetting `signature_style` ที่แอดมินตั้งที่ /settings/signature-style
 *
 * ไฟล์นี้ไม่มี DOM — วาดผ่าน interface `InkContext` (CanvasRenderingContext2D ใช้ได้ตรง ๆ) เพื่อให้เทสต์ได้
 */

/** จุดในเส้น เป็นสัดส่วน 0..1 ของกรอบวาด · t = เวลา (ms) ใช้คิดความเร็วของเส้นหนาบาง ไม่มี = ความหนาคงที่ */
export type InkPoint = { x: number; y: number; t?: number };
export type InkStroke = InkPoint[];

export type SignatureStyle = {
  /** ความเนียน 0..100 (0 = ปิด วาดเส้นตรงต่อจุดเหมือนเดิมทุกประการ) */
  smooth: number;
  /** เส้นหนาบางตามความเร็ว (ลากเร็ว = บาง ช้า = หนา) */
  pen: boolean;
};

export const SIGNATURE_STYLE_KEY = "signature_style";
/** ค่าเริ่มต้นที่ผู้ใช้เลือก (2569-11-07): ระดับ "น้อย" + เปิดเส้นหนาบาง */
export const DEFAULT_SIGNATURE_STYLE: SignatureStyle = { smooth: 25, pen: true };

/** ป้ายระดับสำหรับหน้าตั้งค่า — ช่วงเดียวกับปุ่มใน mockup */
export function smoothLabel(smooth: number): string {
  if (smooth <= 0) return "ปิด";
  if (smooth < 38) return "น้อย";
  if (smooth < 63) return "กลาง";
  if (smooth < 88) return "มาก";
  return "สูงสุด";
}

export function clampSmooth(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return DEFAULT_SIGNATURE_STYLE.smooth;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** อ่านค่าจาก AppSetting (JSON) — ค่าเสีย/ว่าง = ค่าเริ่มต้น ไม่โยน error (กล่องเซ็นต้องใช้ได้เสมอ) */
export function parseSignatureStyle(raw: string | null | undefined): SignatureStyle {
  if (!raw) return { ...DEFAULT_SIGNATURE_STYLE };
  try {
    const v = JSON.parse(raw) as Partial<SignatureStyle>;
    return {
      smooth: v.smooth === undefined ? DEFAULT_SIGNATURE_STYLE.smooth : clampSmooth(v.smooth),
      pen: typeof v.pen === "boolean" ? v.pen : DEFAULT_SIGNATURE_STYLE.pen,
    };
  } catch {
    return { ...DEFAULT_SIGNATURE_STYLE };
  }
}

type Px = { x: number; y: number; t: number };

/** แปลงเป็นพิกเซลแล้ววางจุดใหม่ให้ห่างเท่ากันตามระยะทาง — Gaussian จะได้เฉลี่ยตาม "ความยาวเส้น" ไม่ใช่ตามจำนวน event */
export function resample(stroke: InkStroke, W: number, H: number, step: number): Px[] {
  const px: Px[] = stroke.map((p, i) => ({ x: p.x * W, y: p.y * H, t: p.t ?? i * 16 }));
  if (px.length < 2 || step <= 0) return px;
  const out: Px[] = [px[0]];
  let carry = 0;
  for (let i = 1; i < px.length; i++) {
    const a = px[i - 1], b = px[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d === 0) continue;
    let pos = step - carry;
    while (pos <= d) {
      const r = pos / d;
      out.push({ x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r, t: a.t + (b.t - a.t) * r });
      pos += step;
    }
    carry = d - (pos - step);
  }
  const last = px[px.length - 1], tail = out[out.length - 1];
  if (tail.x !== last.x || tail.y !== last.y) out.push(last);
  return out;
}

/** เฉลี่ยแบบ Gaussian โดยหน้าต่างหดลงเข้าหาปลายเส้น — จุดแรกและจุดสุดท้ายจึงอยู่ที่เดิมเสมอ (ลายเซ็นไม่หด/เลื่อน) */
export function gaussian(pts: Px[], sigma: number): Px[] {
  if (sigma <= 0 || pts.length < 3) return pts;
  const n = pts.length, K = Math.ceil(sigma * 2.5);
  const w: number[] = [];
  for (let k = 0; k <= K; k++) w.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  return pts.map((p, i) => {
    const r = Math.min(K, i, n - 1 - i);
    let sx = 0, sy = 0, sw = 0;
    for (let k = -r; k <= r; k++) {
      const ww = w[Math.abs(k)];
      sx += pts[i + k].x * ww; sy += pts[i + k].y * ww; sw += ww;
    }
    return { x: sx / sw, y: sy / sw, t: p.t };
  });
}

/**
 * จุดที่จะวาดจริง (หน่วยพิกเซลของกรอบ W×H)
 * f = สัดส่วนการปรับ 0..1 — เส้นที่เพิ่งยกนิ้วไล่ f จาก 0 → 1 ให้เห็นเส้นจัดตัว
 * ความเนียนคิดตามขนาดกรอบ (scale) — เซ็นในกรอบเล็กหรือเต็มจอแล้วได้ผลเท่ากัน และ PNG 1000×400 ตรงกับจอ
 */
export function inkPoints(stroke: InkStroke, W: number, H: number, smooth: number, f = 1): Px[] {
  if (smooth <= 0 || f <= 0) return stroke.map((p, i) => ({ x: p.x * W, y: p.y * H, t: p.t ?? i * 16 }));
  const scale = Math.min(W, H) / 200;
  const base = resample(stroke, W, H, 1.5 * scale);
  const sm = gaussian(base, (smooth / 100) * 12);
  if (f >= 1) return sm;
  return base.map((p, i) => ({ x: p.x + (sm[i].x - p.x) * f, y: p.y + (sm[i].y - p.y) * f, t: p.t }));
}

/**
 * ความหนาของแต่ละช่วงเส้น (ยาว = จำนวนจุด − 1) — เร็ว = บาง ช้า = หนา ช่วง 0.45×–1.5× ของความหนาฐาน
 * ไล่ค่าแบบค่อยเป็นค่อยไป (0.8/0.2) ไม่ให้กระโดด · ความเร็วหารด้วย scale จึงไม่ขึ้นกับขนาดกรอบ
 */
export function penWidths(pts: Px[], baseWidth: number, W: number, H: number): number[] {
  const scale = Math.max(1e-6, Math.min(W, H) / 200);
  const out: number[] = [];
  let prev = baseWidth;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dt = Math.max(1, b.t - a.t);
    const v = Math.hypot(b.x - a.x, b.y - a.y) / dt / scale;
    // 0.5 (ไม่ใช่ 0.9 ของ mockup): ความเร็วเขียนปกติ ~1 px/ms ได้ราว 1× ของความหนาฐาน — ค่า 0.9 ทำให้
    // ลายเซ็นทั้งเส้นบางเหลือ ~0.6× เพราะความหนาฐานของกล่องจริง (0.008) บางกว่าของ mockup (0.012)
    const target = baseWidth * Math.max(0.45, Math.min(1.5, 1.5 - v * 0.5));
    prev = prev * 0.8 + target * 0.2;
    out.push(prev);
  }
  return out;
}

/** ส่วนของ CanvasRenderingContext2D ที่ใช้จริง — ให้เทสต์ส่ง context ปลอมได้ */
export interface InkContext {
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  stroke(): void;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  strokeStyle: string | CanvasGradient | CanvasPattern;
}

function drawPath(ctx: InkContext, pts: Px[], width: number, curved: boolean) {
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) {
    // แตะจุดเดียว — ลากสั้นมากให้ lineCap วาดเป็นจุดกลม ไม่งั้นมองไม่เห็นอะไรเลย
    ctx.lineTo(pts[0].x + 0.01, pts[0].y);
  } else if (!curved || pts.length < 3) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    }
    const L = pts[pts.length - 1];
    ctx.lineTo(L.x, L.y);
  }
  ctx.stroke();
}

/**
 * วาดเส้นลายเซ็นทั้งชุดลง ctx (ผู้เรียกล้างพื้นและตั้ง transform เอง)
 * - `live` = เส้นที่กำลังลากอยู่: วาดดิบตามนิ้วเสมอ ไม่ปรับ ไม่หนาบาง
 * - `settling` = เส้นที่เพิ่งยกนิ้ว พร้อมสัดส่วนการจัดตัว f
 */
export function drawInk(
  ctx: InkContext,
  strokes: InkStroke[],
  W: number,
  H: number,
  baseWidth: number,
  style: SignatureStyle,
  opts: { live?: InkStroke | null; settling?: { stroke: InkStroke; f: number } | null; ink?: string } = {},
) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = opts.ink ?? "#0f172a";
  for (const s of strokes) {
    if (s.length === 0) continue;
    const f = opts.settling && opts.settling.stroke === s ? opts.settling.f : 1;
    const pts = inkPoints(s, W, H, style.smooth, f);
    if (style.pen && pts.length >= 2) {
      const widths = penWidths(pts, baseWidth, W, H);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineWidth = widths[i - 1];
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
    } else {
      drawPath(ctx, pts, baseWidth, style.smooth > 0);
    }
  }
  if (opts.live && opts.live.length > 0) {
    drawPath(ctx, opts.live.map((p, i) => ({ x: p.x * W, y: p.y * H, t: p.t ?? i })), baseWidth, false);
  }
}
