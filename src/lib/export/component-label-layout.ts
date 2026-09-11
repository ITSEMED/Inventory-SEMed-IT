/**
 * คณิตศาสตร์การจัดพื้นที่ป้ายชิ้นส่วนที่ส่งซ่อม/เคลม — ไฟล์นี้ตั้งใจไม่ import อะไรเลย
 *
 * แยกจาก component-label-pdf.tsx เพราะไฟล์นั้น import @react-pdf/renderer ซึ่งหนักมาก
 * และถูก dynamic import ไว้ตั้งใจ (เรียกตอนกดปุ่มพิมพ์เท่านั้น) — รูปแบบเดียวกับ label-layout.ts
 * (ป้าย Brother) และ pm-label-layout.ts (สติกเกอร์ QR ประวัติ PM) ห้ามรวมไฟล์กัน
 *
 * เลย์เอาต์: QR (ซ้าย, สี่เหลี่ยมจัตุรัส) + ข้อความหลายบรรทัด (ขวา)
 * ม้วนจริง TSC TTP-244 Pro 80×30mm — ต่างจากสติกเกอร์ QR ประวัติ PM ตรงที่ **หนึ่งดวง = เต็มม้วน
 * ไม่แบ่ง 2 ดวง/แถว** เพราะป้ายนี้ต้องแปะติดชิ้นส่วนจริงชิ้นเดียว ไม่ได้ตัดแบ่งเป็นคู่เหมือนสติกเกอร์
 * ที่ติดของสองเครื่องพร้อมกัน
 */

export const MM_PT = 2.834645; // 1mm = 2.834645pt

export type ComponentLabelLayoutOpts = {
  widthMm?: number;
  heightMm?: number;
  marginMm?: number;
  qrMm?: number;
  fontPt?: number;
  gapMm?: number; // ระยะห่างระหว่าง QR กับข้อความ
};

export function componentLabelLayout(opts: ComponentLabelLayoutOpts) {
  const w = (opts.widthMm ?? 80) * MM_PT;
  const h = (opts.heightMm ?? 30) * MM_PT;
  const m = (opts.marginMm ?? 3) * MM_PT;
  const fontPt = opts.fontPt ?? 8;
  const gap = (opts.gapMm ?? 3) * MM_PT;

  const availH = Math.max(0, h - 2 * m);
  const availW = Math.max(0, w - 2 * m);
  // QR ต้องไม่ใหญ่กว่าพื้นที่แนวตั้งที่มี — เป็นสี่เหลี่ยมจัตุรัสเสมอ
  const qr = Math.min((opts.qrMm ?? 22) * MM_PT, availH);
  const textAreaW = Math.max(0, availW - qr - gap);

  return { w, h, m, qr, fontPt, gap, textAreaW };
}
