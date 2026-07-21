/**
 * คณิตศาสตร์การจัดพื้นที่ป้ายสติกเกอร์ — ไฟล์นี้ตั้งใจไม่ import อะไรเลย
 *
 * แยกออกมาจาก label-pdf.tsx เพราะไฟล์นั้น import @react-pdf/renderer ซึ่งหนักมาก
 * และถูก dynamic import ไว้ตั้งใจ (label-generator.tsx เรียกตอนกดปุ่มเท่านั้น)
 * ถ้าหน้า UI import สูตรจากที่นั่นตรง ๆ ไลบรารีทั้งก้อนจะติดเข้า bundle แรกทันที
 *
 * ⚠️ ทำไมต้องคำนวณเอง ไม่ปล่อยให้ flex จัด:
 * ป้าย 40×18mm หักขอบ 2mm บน-ล่างแล้วเหลือ ~39.7pt แต่ค่าเริ่มต้นคือ
 * โลโก้ 10mm (28.35pt) + บาร์โค้ด 4.5mm + ระยะห่าง (14.46pt) = 42.8pt — ล้นตั้งแต่แรก
 * พอล้น @react-pdf เข้าโหมดแบ่งหน้าที่มี `while (nextPage !== null)` ไม่มีเพดานรอบ
 * การตัด <Image> ความสูงคงที่ลงหน้าที่เล็กกว่าเนื้อหาไม่คืบหน้า → วนไม่จบ
 * และเป็น loop แบบ synchronous จึงทำให้ทั้งแท็บค้าง (withTimeout ยิงไม่ทัน)
 */

export const MM = 2.834645; // 1mm = 2.834645pt

export type LabelLayoutOpts = {
  heightMm?: number;
  marginMm?: number;
  fontPt?: number;
  logoMm?: number;
  barcodeMm?: number;
};

export const BARCODE_GAP_MM = 0.6;

export function labelLayout(opts: LabelLayoutOpts) {
  const h = (opts.heightMm ?? 18) * MM;
  const m = (opts.marginMm ?? 2) * MM;
  const fontPt = opts.fontPt ?? 6.5;
  const barcodeH = (opts.barcodeMm ?? 4.5) * MM;

  const avail = h - 2 * m;                        // พื้นที่จริงหลังหักขอบ
  const barSlot = barcodeH + BARCODE_GAP_MM * MM; // จองช่องบาร์โค้ดก่อน — ป้ายต้องสแกนได้ ตัดไม่ได้
  const topAvail = Math.max(0, avail - barSlot);  // ที่เหลือให้แถวโลโก้ + ข้อความ
  // โลโก้ยุบตามพื้นที่ได้ เป็นของตกแต่ง เสียไปแล้วมองไม่ออก
  // ต่างจากข้อความที่ถ้าย่อฟอนต์อัตโนมัติจะได้ป้ายที่อ่านไม่ออก จึงเลือกตัดแล้วเตือนแทน
  const logo = Math.min((opts.logoMm ?? 10) * MM, topAvail);
  const lineH = fontPt * 1.15 + 0.3;              // ต้องตรงกับ st.line ใน label-pdf.tsx
  const maxLines = Math.max(0, Math.floor(topAvail / lineH));

  return { h, m, fontPt, barcodeH, avail, barSlot, topAvail, logo, lineH, maxLines };
}

/** กี่บรรทัดที่จะถูกตัดทิ้ง ถ้าใส่ข้อความ n บรรทัดลงป้ายนี้ */
export function overflowLines(opts: LabelLayoutOpts, lineCount: number): number {
  return Math.max(0, lineCount - labelLayout(opts).maxLines);
}
