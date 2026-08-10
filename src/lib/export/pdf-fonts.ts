import { Font } from "@react-pdf/renderer";

/**
 * ลงทะเบียนฟอนต์ไทย Sarabun (vendored ที่ public/fonts) — จุดเดียวของทั้งระบบ PDF
 * เดิมโค้ดชุดนี้ก๊อปซ้ำอยู่ 4 ไฟล์ (report-document/form-document/label-pdf/pm-label-pdf)
 * เรียก registerPdfFonts() ที่หัวไฟล์ Document แต่ละไฟล์แทน — Font.register กันซ้ำเองถ้าเรียกซ้ำ family เดิม
 */
let registered = false;

export function registerPdfFonts() {
  if (registered) return;
  registered = true;
  Font.register({
    family: "Sarabun",
    fonts: [
      { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
      { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
    ],
  });
  // react-pdf ตัดคำกลางคำถ้าไม่ปิด hyphenation — คืนคำเดิมทั้งก้อนแทนการแยกพยางค์แบบอังกฤษ
  Font.registerHyphenationCallback((word) => [word]);
}
