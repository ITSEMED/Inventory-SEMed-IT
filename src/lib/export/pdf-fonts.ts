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
  // react-pdf ตัดบรรทัดโดยแยกที่ "คำ" ที่ hyphenation callback คืนมาเท่านั้น — ของเดิมคืนทั้งก้อน
  // ประโยคเป็น 1 คำเสมอ (`(word) => [word]`) ซึ่งพังกับภาษาไทยที่ไม่มีช่องว่างคั่นคำ: ข้อความยาว
  // กลายเป็น "คำเดียว" ตัดบรรทัดไม่ได้ ล้นออกนอกกล่อง แล้วโดน overflow:hidden ของตารางตัดทิ้งเงียบ ๆ
  // (อาการ "ข้อมูลขาด" ที่ผู้ใช้แจ้ง) — ใช้ Intl.Segmenter ตัดคำไทยจริง พร้อม fallback ตัดทีละอักษร
  // ถ้าเบราว์เซอร์ไม่รองรับ (react-pdf รันฝั่ง client เท่านั้น จึงมี Intl.Segmenter ได้เสมอในเบราว์เซอร์ปัจจุบัน)
  const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null;
  Font.registerHyphenationCallback((word) => {
    if (!segmenter) return word.split(""); // fallback: ตัดได้ทีละอักษร ดีกว่าตัดไม่ได้เลย
    return Array.from(segmenter.segment(word), (s) => s.segment);
  });
}
