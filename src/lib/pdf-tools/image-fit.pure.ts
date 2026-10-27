/**
 * วางรูป 1 รูปลงหน้า PDF (หน่วย pt แบบ PDF, จุดเริ่มมุมล่างซ้าย) — ไม่ยืด ไม่ตัดขอบ อยู่กลางหน้า
 *
 * size "fit" (ค่าเริ่มต้น) = หน้ากระดาษเท่ารูป + ขอบที่เลือก ไม่มีพื้นที่ว่างเกิน — รูปใหญ่ย่อลงไม่ให้เกิน A4 (ตามแนวของรูป)
 *   รูปเล็กใช้ขนาดจริงที่ 96 dpi (หน้าเล็กตามรูป ไม่ขยายจนแตก)
 * size "a4" = หน้า A4 เสมอ รูปขยาย/ย่อให้เต็มกรอบ — เดิมไม่ยอมขยายรูปเล็กเกินขนาดจริง ผลคือรูปเล็กลอยกลางหน้าขอบขาวเยอะ
 *   (ผู้ใช้แจ้ง 2569-10-27) เปลี่ยนเป็นเต็มกรอบเสมอ
 */
export const A4_PT = { w: 595.28, h: 841.89 } as const;

export type ImageOrient = "auto" | "port" | "land";
export type ImageMargin = "none" | "s" | "m";
export type ImagePageSize = "fit" | "a4";

const MARGIN_PT: Record<ImageMargin, number> = { none: 0, s: 18, m: 36 };
const PX_TO_PT = 72 / 96;

export function fitImageOnPage(input: { imgW: number; imgH: number; orient: ImageOrient; margin: ImageMargin; size?: ImagePageSize }) {
  const margin = MARGIN_PT[input.margin];
  if (input.size !== "a4") {
    // ไม่ให้เกิน A4 ตามแนวของรูปเอง (รูปนอน → A4 นอน) · แนวกระดาษที่เลือกไม่มีผล เพราะหน้าเท่ารูป
    const land = input.imgW > input.imgH;
    const maxW = (land ? A4_PT.h : A4_PT.w) - 2 * margin;
    const maxH = (land ? A4_PT.w : A4_PT.h) - 2 * margin;
    const scale = Math.min(maxW / input.imgW, maxH / input.imgH, PX_TO_PT);
    const w = input.imgW * scale;
    const h = input.imgH * scale;
    return { pageW: w + 2 * margin, pageH: h + 2 * margin, margin, w, h, x: margin, y: margin };
  }
  const landscape = input.orient === "land" || (input.orient === "auto" && input.imgW > input.imgH);
  const pageW = landscape ? A4_PT.h : A4_PT.w;
  const pageH = landscape ? A4_PT.w : A4_PT.h;
  const boxW = pageW - 2 * margin;
  const boxH = pageH - 2 * margin;
  const scale = Math.min(boxW / input.imgW, boxH / input.imgH);
  const w = input.imgW * scale;
  const h = input.imgH * scale;
  return { pageW, pageH, margin, w, h, x: (pageW - w) / 2, y: (pageH - h) / 2 };
}
