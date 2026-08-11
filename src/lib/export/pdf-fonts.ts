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

/**
 * ⚠️ บั๊กใน react-pdf/fontkit เอง (ยืนยันด้วยการทดสอบแยก 2569-08-11 — ไม่เกี่ยวกับ
 * registerHyphenationCallback ด้านบน, เวอร์ชัน @react-pdf/renderer, ความหนา/ความกว้างกล่อง หรือ
 * ตำแหน่งใน document เลย): เมื่อเอกสารสะสมจำนวนกลิฟไทยที่ไม่ซ้ำกันเกินเกณฑ์หนึ่งระหว่างสร้าง font subset
 * ตัวอักษรตัวสุดท้ายของ <Text> บางตัว (ไม่ใช่ทุกตัว ขึ้นกับว่ากลิฟไหนเพิ่งถูกพบใหม่ตอนนั้นพอดี) จะหายไป
 * เงียบ ๆ โดยไม่มี error ใด ๆ — เจอครั้งแรกจากผู้ใช้รายงานว่า "เหตุผล/ความจำเป็น" กลายเป็น
 * "เหตุผล/ความจำเป็" ในฟอร์ม procurement ทดสอบซ้ำแล้วพบว่าเกิดกับคำที่ไม่มีปัญหาเลยถ้า render เดี่ยว ๆ
 * แต่พังทันทีถ้ามีคำอื่นที่มีกลิฟใหม่เยอะ ๆ render ก่อนหน้าในเอกสารเดียวกัน — สรุปว่าเป็นบั๊กใน glyph
 * subsetting ของ library เอง แก้ต้นตอไม่ได้จากโค้ดเรา (ไม่ใช่ third-party ที่เราคุมได้)
 *
 * ทางแก้เชิงป้องกัน (defense-in-depth): แปะ zero-width space (U+200B) ท้ายทุกสตริงที่จะ render เป็น
 * <Text> — ถ้าบั๊กเกิดขึ้นจริง มันจะกิน ZWSP ที่มองไม่เห็นแทนตัวอักษรจริงตัวสุดท้าย ทดสอบยืนยันแล้วว่า
 * ป้องกันได้จริงในเคสที่จำลองบั๊กซ้ำได้ 100% — ใช้ฟังก์ชันนี้ห่อทุกสตริงที่ผ่านเข้า <Text> ใน
 * form-document.tsx / pdf-signature.tsx (และไฟล์ export PDF อื่นถ้าเจอปัญหาเดียวกัน)
 */
const ZERO_WIDTH_SPACE = "​";
export function safeText(s: string): string {
  return `${s}${ZERO_WIDTH_SPACE}`;
}
