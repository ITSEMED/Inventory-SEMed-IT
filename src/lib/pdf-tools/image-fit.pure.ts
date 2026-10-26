/**
 * วางรูป 1 รูปลงหน้า A4 (หน่วย pt แบบ PDF, จุดเริ่มมุมล่างซ้าย) — ย่อให้พอดีกรอบ ไม่ยืด ไม่ตัดขอบ อยู่กลางหน้า
 * รูปที่เล็กกว่ากรอบไม่ถูกขยาย (คิดขนาดจริงที่ 96 dpi) — ขยายรูปเล็กแล้วแตกเป็นเม็ด
 */
export const A4_PT = { w: 595.28, h: 841.89 } as const;

export type ImageOrient = "auto" | "port" | "land";
export type ImageMargin = "none" | "s" | "m";

const MARGIN_PT: Record<ImageMargin, number> = { none: 0, s: 18, m: 36 };
const PX_TO_PT = 72 / 96;

export function fitImageOnPage(input: { imgW: number; imgH: number; orient: ImageOrient; margin: ImageMargin }) {
  const landscape = input.orient === "land" || (input.orient === "auto" && input.imgW > input.imgH);
  const pageW = landscape ? A4_PT.h : A4_PT.w;
  const pageH = landscape ? A4_PT.w : A4_PT.h;
  const margin = MARGIN_PT[input.margin];
  const boxW = pageW - 2 * margin;
  const boxH = pageH - 2 * margin;
  const scale = Math.min(boxW / input.imgW, boxH / input.imgH, PX_TO_PT);
  const w = input.imgW * scale;
  const h = input.imgH * scale;
  return { pageW, pageH, margin, w, h, x: (pageW - w) / 2, y: (pageH - h) / 2 };
}
