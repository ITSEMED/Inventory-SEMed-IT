/**
 * ขนาดตัวอักษรของ PDF รายงาน — **แหล่งความจริงที่เดียวของทั้งระบบ** (ห้ามเขียนตัวเลขซ้ำที่อื่น)
 *
 * ค่านี้คือ "ขนาดตัวอักษรของเนื้อหาในตาราง" เป็น pt จริง ๆ ไม่ใช่ตัวคูณลึกลับ — สไตล์อื่นทั้งหมด
 * (หัวเรื่อง/หัวตาราง/กราฟ/ท้ายกระดาษ) ขยายตามสัดส่วนรอบค่านี้ ดู BASE_FONT_PT ใน report-document.tsx
 *
 * ไฟล์นี้ตั้งใจไม่ import อะไรเลย เพื่อให้ทั้งฝั่ง client (hook/ปุ่มเลือกขนาด) และฝั่งที่สร้าง PDF
 * (react-pdf) ใช้ร่วมกันได้โดยไม่ลาก @react-pdf/renderer เข้า bundle ตั้งแต่ตอนโหลดหน้า
 */
export const REPORT_FONT_PT_DEFAULT = 10.5;
export const REPORT_FONT_PT_MIN = 8;
export const REPORT_FONT_PT_MAX = 16;

/** ตัวเลือกสำเร็จรูปสำหรับปุ่มเลือกขนาดในแถบเครื่องมือ (หน้า Report Builder ใช้สไลเดอร์ต่อเนื่องแทน) */
export const REPORT_FONT_PT_CHOICES: { pt: number; label: string }[] = [
  { pt: 9, label: "เล็ก" },
  { pt: REPORT_FONT_PT_DEFAULT, label: "ปกติ" },
  { pt: 12, label: "ใหญ่" },
  { pt: 14, label: "ใหญ่มาก" },
];

export function clampReportFontPt(v: number): number {
  if (!Number.isFinite(v)) return REPORT_FONT_PT_DEFAULT;
  return Math.min(REPORT_FONT_PT_MAX, Math.max(REPORT_FONT_PT_MIN, v));
}
