/**
 * ตำแหน่งลายน้ำ เลขหน้า และหัวกระดาษ (/tools/pdf/watermark) — pure
 * คิดทุกอย่างใน "หน้าที่คนเห็น" (หลังหมุนตาม /Rotate ของหน้า, จุดเริ่มมุมล่างซ้าย หน่วย pt) แล้วค่อยแปลงเป็นพิกัด PDF
 * ไม่งั้นหน้าที่ฝังการหมุนมา (สแกนแนวนอน) ลายน้ำจะเอียงหรือกลับหัวเมื่อเทียบกับหน้าอื่น
 * ขนาดเป็นสัดส่วนความกว้างที่เห็น — ตรงกับภาพตัวอย่างในหน้าเว็บที่ใช้หน่วย cqi (nx-pdf-tools.css)
 */
export type WmPos = "diag" | "corner";
export type WmSize = "s" | "m" | "l";
export type MarkOptions = {
  text: string;
  pos: WmPos;
  size: WmSize;
  /** ความเข้ม 5–60 (%) */
  alpha: number;
  num: boolean;
  numFmt: "full" | "n";
  numPos: "bc" | "br";
  skipFirst: boolean;
  header: string;
};

export const WM_DIAG_DEG = 35;
const WM_RATIO: Record<WmPos, Record<WmSize, number>> = {
  diag: { s: 0.09, m: 0.13, l: 0.18 },
  corner: { s: 0.045, m: 0.06, l: 0.08 },
};
const NUM_RATIO = 0.036;
const HEAD_RATIO = 0.034;
/** ความสูงตัวอักษรโดยประมาณเทียบขนาดฟอนต์ (ใช้จัดกึ่งกลางแนวตั้ง) */
const X_HEIGHT = 0.35;

export const watermarkSize = (size: WmSize, pos: WmPos, viewW: number) => WM_RATIO[pos][size] * viewW;
export const headerSize = (viewW: number) => HEAD_RATIO * viewW;
export const pageNumberText = (fmt: "full" | "n", n: number, total: number) => (fmt === "full" ? `หน้า ${n}/${total}` : `${n}`);

export function viewSize(pageW: number, pageH: number, rotation: number) {
  return rotation % 180 === 0 ? { w: pageW, h: pageH } : { w: pageH, h: pageW };
}

/** จุดในหน้าที่เห็น → พิกัด PDF ของหน้านั้น (rotation = /Rotate ตามเข็มนาฬิกา 0/90/180/270) */
export function toUserSpace(vx: number, vy: number, pageW: number, pageH: number, rotation: number) {
  switch (((rotation % 360) + 360) % 360) {
    case 90: return { x: pageW - vy, y: vx };
    case 180: return { x: pageW - vx, y: pageH - vy };
    case 270: return { x: vy, y: pageH - vx };
    default: return { x: vx, y: vy };
  }
}

export type Mark = {
  kind: "watermark" | "number" | "header";
  text: string;
  /** จุดเริ่มของข้อความ (มุมล่างซ้ายของบรรทัด) ในพิกัด PDF */
  x: number;
  y: number;
  size: number;
  /** มุมของข้อความในพิกัด PDF (องศา ทวนเข็ม แบบ pdf-lib) */
  angle: number;
  width: number;
  /** ลายน้ำแบบมุม: กรอบรอบข้อความ (พิกัด PDF ของจุดเริ่ม + ขนาด) */
  box?: { x: number; y: number; w: number; h: number };
};

/**
 * ทุกอย่างที่ต้องวางบนหน้าหนึ่ง — widthOf วัดความกว้างข้อความด้วยฟอนต์จริงของชนิดนั้น
 * (ลายน้ำตัวหนา · เลขหน้า/หัวกระดาษตัวปกติ — pdf-lib font.widthOfTextAtSize) ไม่งั้นข้อความชิดขวาเยื้อง
 */
export function marksForPage(o: MarkOptions, page: { pageW: number; pageH: number; rotation: number; index: number; total: number }, widthOf: (text: string, size: number, kind: Mark["kind"]) => number): Mark[] {
  const { w: vw, h: vh } = viewSize(page.pageW, page.pageH, page.rotation);
  const rot = ((page.rotation % 360) + 360) % 360;
  const toPdf = (vx: number, vy: number) => toUserSpace(vx, vy, page.pageW, page.pageH, rot);
  const out: Mark[] = [];
  const skip = o.skipFirst && page.index === 0;

  if (o.header.trim() && !skip) {
    const size = headerSize(vw);
    const p = toPdf(vw * 0.11, vh * (1 - 0.03) - size);
    out.push({ kind: "header", text: o.header.trim(), x: p.x, y: p.y, size, angle: rot, width: widthOf(o.header.trim(), size, "header") });
  }

  if (o.text.trim()) {
    const text = o.text.trim();
    const size = watermarkSize(o.size, o.pos, vw);
    const width = widthOf(text, size, "watermark");
    if (o.pos === "diag") {
      // จุดเริ่มที่ทำให้จุดกลางของข้อความ (ทั้งแนวนอนและความสูงตัวอักษร) อยู่กลางหน้าพอดี
      const rad = (WM_DIAG_DEG * Math.PI) / 180;
      const vx = vw / 2 - Math.cos(rad) * (width / 2) + Math.sin(rad) * (size * X_HEIGHT);
      const vy = vh / 2 - Math.sin(rad) * (width / 2) - Math.cos(rad) * (size * X_HEIGHT);
      const p = toPdf(vx, vy);
      out.push({ kind: "watermark", text, x: p.x, y: p.y, size, angle: WM_DIAG_DEG + rot, width });
    } else {
      const padX = size * 0.5;
      const padY = size * 0.3;
      const boxW = width + padX * 2;
      const boxH = size * 1.1 + padY * 2;
      const bx = vw * (1 - 0.06) - boxW;
      const by = vh * (1 - 0.05) - boxH;
      const p = toPdf(bx + padX, by + padY + size * 0.25);
      const b = toPdf(bx, by);
      out.push({ kind: "watermark", text, x: p.x, y: p.y, size, angle: rot, width, box: { x: b.x, y: b.y, w: boxW, h: boxH } });
    }
  }

  if (o.num && !skip) {
    const text = pageNumberText(o.numFmt, page.index + 1, page.total);
    const size = NUM_RATIO * vw;
    const width = widthOf(text, size, "number");
    const vx = o.numPos === "bc" ? (vw - width) / 2 : vw * (1 - 0.07) - width;
    const p = toPdf(vx, vh * 0.035);
    out.push({ kind: "number", text, x: p.x, y: p.y, size, angle: rot, width });
  }
  return out;
}
