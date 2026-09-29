import { Font } from "@react-pdf/renderer";

/**
 * ลงทะเบียนฟอนต์ไทย Sarabun (vendored ที่ public/fonts) — จุดเดียวของทั้งระบบ PDF
 * เดิมโค้ดชุดนี้ก๊อปซ้ำอยู่ 4 ไฟล์ (report-document/form-document/label-pdf/pm-label-pdf)
 * เรียก registerPdfFonts() ที่หัวไฟล์ Document แต่ละไฟล์แทน — Font.register กันซ้ำเองถ้าเรียกซ้ำ family เดิม
 */
let registered = false;

const THAI_CHAR = /[\u0E00-\u0E7F]/;
/** ZWNBSP — จุดตัดบรรทัดที่มองไม่เห็นและไม่ทำให้เกิดยัติภังค์ (ดูเหตุผลเต็มใน registerPdfFonts) */
const INVISIBLE_BREAK = "\uFEFF";

export function registerPdfFonts() {
  if (registered) return;
  registered = true;
  Font.register({
    family: "Sarabun",
    fonts: [
      { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal" },
      { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold" },
      // ⚠️ variant italic ชี้ไปที่ไฟล์ตัวตรงโดยเจตนา — เราไม่มีไฟล์ Sarabun Italic และ react-pdf
      // **ไม่เอียงให้เองแบบเบราว์เซอร์** มันจะ throw ทั้งไฟล์ว่า "Could not resolve font for Sarabun,
      // fontWeight 400, fontStyle italic" แล้ว PDF ทั้งใบสร้างไม่ได้ (บั๊กจริง 2569-09-23: กราฟที่ไม่มี
      // ข้อมูลใช้สไตล์ italic กับข้อความ empty state → รายงานที่ข้อมูลว่างดาวน์โหลดไม่ได้เลย)
      // ลงทะเบียนไว้เป็นตาข่ายกันพัง: ถ้าใครเผลอใส่ italic อีก ตัวอักษรจะแค่ไม่เอียง ไม่ใช่ทั้งใบพัง
      { src: "/fonts/Sarabun-Regular.ttf", fontWeight: "normal", fontStyle: "italic" },
      { src: "/fonts/Sarabun-SemiBold.ttf", fontWeight: "bold", fontStyle: "italic" },
    ],
  });
  // react-pdf ตัดบรรทัดโดยแยกที่ "คำ" ที่ hyphenation callback คืนมาเท่านั้น — ของเดิมคืนทั้งก้อน
  // ประโยคเป็น 1 คำเสมอ (`(word) => [word]`) ซึ่งพังกับภาษาไทยที่ไม่มีช่องว่างคั่นคำ: ข้อความยาว
  // กลายเป็น "คำเดียว" ตัดบรรทัดไม่ได้ ล้นออกนอกกล่อง แล้วโดน overflow:hidden ของตารางตัดทิ้งเงียบ ๆ
  // (อาการ "ข้อมูลขาด" ที่ผู้ใช้แจ้ง) — ใช้ Intl.Segmenter ตัดคำไทยจริง พร้อม fallback ตัดทีละอักษร
  // ถ้าเบราว์เซอร์ไม่รองรับ (react-pdf รันฝั่ง client เท่านั้น จึงมี Intl.Segmenter ได้เสมอในเบราว์เซอร์ปัจจุบัน)
  //
  // ⚠️ 2569-09-05 — กับดักสำคัญที่ทำให้ต้องเขียนแบบด้านล่าง: **ทุกจุดที่ callback นี้บอกว่า "ตัดได้"
  // ถ้าบรรทัดไปจบตรงนั้นพอดี react-pdf จะแทรกอักษร `-` ลงไปเสมอ** (ยืนยันจากซอร์สของไลบรารีเอง:
  // @react-pdf/textkit → `const HYPHEN = 0x002d` แล้ว `insertGlyph(..., HYPHEN, line)`) พฤติกรรมนี้
  // ออกแบบมาสำหรับภาษาอังกฤษ แต่ผิดสำหรับไทยที่ไม่ใช้ยัติภังค์ตัดคำ ผลคือ PDF ทุกใบในระบบเคยมีขีดกลาง
  // ปลอมโผล่ทุกครั้งที่ข้อความยาวจนตัดบรรทัด เช่น "เทคโนโลยีสารสนเทศ-" และร้ายที่สุดคือตัวเลขในกราฟ
  // "65790 (12%)" กลายเป็น "65790 (-12%)" ซึ่งอ่านเป็นค่าติดลบ (ผู้ใช้แจ้งเข้ามาจริง)
  //
  // ทางแก้: (1) คำที่ไม่มีอักษรไทยไม่ต้องซอยเลย ให้ตัดที่ช่องว่างตามปกติ — ตัวเลข/อังกฤษจึงไม่มีทาง
  // โดนขีดกลางแทรกอีก (2) คำไทยยังซอยเหมือนเดิมเพื่อให้ตัดบรรทัดได้ แต่คั่นแต่ละชิ้นด้วย ZWNBSP
  // (U+FEFF) ซึ่ง `String.trim()` นับเป็นช่องว่าง (ต่างจาก ZWSP U+200B ที่ไม่นับ) — textkit จึงสร้าง
  // เป็น glue node แทน penalty node แล้วตัดบรรทัดตรงนั้นได้ "โดยไม่แทรกยัติภังค์" และเพราะกว้างศูนย์
  // จึงไม่มีช่องว่างโผล่บนกระดาษ (ทดสอบเรนเดอร์จริงเทียบ 3 แบบแล้วก่อนเลือกวิธีนี้)
  const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null;
  Font.registerHyphenationCallback((word) => {
    if (!THAI_CHAR.test(word)) return splitCodeAtHyphens(word);
    const parts = segmenter
      ? Array.from(segmenter.segment(word), (s) => s.segment)
      : Array.from(word); // fallback: ตัดได้ทีละอักษร ดีกว่าตัดไม่ได้เลย
    if (parts.length < 2) return parts;
    const withBreaks: string[] = [];
    parts.forEach((part, i) => {
      withBreaks.push(part);
      if (i < parts.length - 1) withBreaks.push(INVISIBLE_BREAK);
    });
    return withBreaks;
  });
}

/**
 * รหัสยาวที่ไม่มีช่องว่าง เช่นเลขที่เอกสาร "RQ-20260929-0001" เดิมคืนทั้งก้อนเป็นคำเดียว — ถ้ากว้างกว่า
 * คอลัมน์ตาราง react-pdf ตัดบรรทัดไม่ได้ ข้อความจึงล้นออกไปทับเซลล์ข้างๆ (บั๊กจริง 2569-09-29:
 * เลขคำร้องทับชื่อผู้แจ้งใน PDF รายงานคำร้อง) — ให้ตัดบรรทัดได้หลังขีด `-` ที่อยู่ระหว่างตัวอักษร/ตัวเลข
 * เท่านั้น คั่นด้วย ZWNBSP แบบเดียวกับคำไทย (ไม่แทรกยัติภังค์เพิ่ม ขีดเดิมยังอยู่ที่ท้ายบรรทัด)
 * ตัวเลขติดลบ "-12" / ช่วง "(-12%)" ไม่โดนแตะ เพราะหน้าขีดไม่ใช่ตัวอักษร/ตัวเลข
 */
export function splitCodeAtHyphens(word: string): string[] {
  const parts = word.split(/(?<=[A-Za-z0-9]-)(?=[A-Za-z0-9])/);
  if (parts.length < 2) return [word];
  const out: string[] = [];
  parts.forEach((p, i) => {
    out.push(p);
    if (i < parts.length - 1) out.push(INVISIBLE_BREAK);
  });
  return out;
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
