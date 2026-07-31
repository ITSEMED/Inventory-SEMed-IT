/**
 * คณิตศาสตร์การจัดพื้นที่สติ๊กเกอร์ QR ประวัติ PM — ไฟล์นี้ตั้งใจไม่ import อะไรเลย
 *
 * แยกจาก pm-label-pdf.tsx เพราะไฟล์นั้น import @react-pdf/renderer ซึ่งหนักมาก
 * และถูก dynamic import ไว้ตั้งใจ (pm-label-picker.tsx เรียกตอนกดปุ่มเท่านั้น)
 * ถ้าหน้า UI import สูตรจากที่นั่นตรง ๆ ไลบรารีทั้งก้อนจะติดเข้า bundle แรกทันที
 * (รูปแบบเดียวกับ label-layout.ts ของป้าย Brother — ห้ามรวมไฟล์กัน)
 *
 * เลย์เอาต์: QR (ซ้าย, สี่เหลี่ยมจัตุรัส) + ข้อความหลายบรรทัด (ขวา)
 * ม้วนจริง 80×30mm แบ่ง 2 ดวง/แถว → ดวงละ ~40×30mm (ค่าเริ่มต้นของไฟล์นี้)
 */

export const MM_PT = 2.834645; // 1mm = 2.834645pt

export type PmLabelLayoutOpts = {
  widthMm?: number;
  heightMm?: number;
  marginMm?: number;
  qrMm?: number;
  fontPt?: number;
  gapMm?: number; // ระยะห่างระหว่าง QR กับข้อความ
};

export function pmLabelLayout(opts: PmLabelLayoutOpts) {
  const w = (opts.widthMm ?? 40) * MM_PT;
  const h = (opts.heightMm ?? 30) * MM_PT;
  const m = (opts.marginMm ?? 2) * MM_PT;
  const fontPt = opts.fontPt ?? 7;
  const gap = (opts.gapMm ?? 2) * MM_PT;

  const availH = Math.max(0, h - 2 * m);
  const availW = Math.max(0, w - 2 * m);
  // QR ต้องไม่ใหญ่กว่าพื้นที่แนวตั้งที่มี — เป็นสี่เหลี่ยมจัตุรัสเสมอ
  const qr = Math.min((opts.qrMm ?? 16) * MM_PT, availH);
  const textAreaW = Math.max(0, availW - qr - gap);

  const lineH = fontPt * 1.2 + 0.3; // ต้องตรงกับ st.line ใน pm-label-pdf.tsx
  const maxLines = Math.max(0, Math.floor(availH / lineH));

  return { w, h, m, qr, fontPt, gap, textAreaW, lineH, maxLines };
}

/** กี่บรรทัดที่จะถูกตัดทิ้ง ถ้าใส่ข้อความ n บรรทัดลงป้ายนี้ */
export function pmLabelOverflowLines(opts: PmLabelLayoutOpts, lineCount: number): number {
  return Math.max(0, lineCount - pmLabelLayout(opts).maxLines);
}
