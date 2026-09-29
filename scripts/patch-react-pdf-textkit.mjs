// แก้บั๊กตัดบรรทัดภาษาไทยของ @react-pdf/textkit (รันอัตโนมัติทุกครั้ง npm install ผ่าน postinstall)
//
// ต้นเหตุ (2569-09-29): textkit สร้าง "จุดตัดแบบเติมยัติภังค์" (penalty) หลังทุกคำที่ตัวถัดไปไม่ใช่ ' '
// และยอมให้ตัดที่ช่องว่าง (glue) ได้ก็ต่อเมื่อ glue อยู่ติดหลังคำ (box) เท่านั้น — รอยต่อคำไทยที่
// pdf-fonts.ts คั่นด้วย ZWNBSP (U+FEFF) จึงกลายเป็น box → penalty → glue ทุกครั้ง glue ไม่เคยเป็นจุดตัด
// ที่ใช้ได้ ตัวตัดบรรทัดเลยตัดที่ penalty แล้วแทรก "-" เสมอ → ขีดปลอมในทุก PDF ("ค่าเสื่อม-ราคา",
// "ลำดั-บ", "พิทักษ์-วัฒนานนท์") — ให้ ZWNBSP นับเป็นช่องว่างแบบเดียวกับ ' ' ไม่ต้องมี penalty คั่น
//
// U+200B ด้วย: safeText() (pdf-fonts.ts) เติม ZWSP ท้ายทุกข้อความ textkit แยกมันเป็น "คำ" ของตัวเอง
// แล้วใส่จุดตัดแบบเติมขีดไว้หน้ามัน → คำที่ยาวชนขอบช่องได้ "Subscription-" + บรรทัดว่างเกินมา 1 บรรทัด
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const file = path.join(path.dirname(require.resolve("@react-pdf/textkit/package.json")), "lib", "textkit.js");
const src = readFileSync(file, "utf8");
const ORIGINAL = "const hyphenated = syllables[index + 1] !== ' ';";
const PATCHED =
  "const hyphenated = syllables[index + 1] !== ' ' && syllables[index + 1] !== '\\uFEFF' && syllables[index + 1] !== '\\u200B'; /* semed-thai-linebreak-patch v2 */";
// แพตช์รุ่นก่อนหน้า (บรรทัดเดียวกัน มีป้าย semed-thai-linebreak-patch) — อัปเป็นรุ่นล่าสุดได้โดยไม่ต้องลง node_modules ใหม่
const ANY_PATCH_LINE = /const hyphenated = syllables\[index \+ 1\] !== ' '[^\n]*semed-thai-linebreak-patch[^\n]*\*\//;

if (src.includes(PATCHED)) {
  console.log("[patch-react-pdf-textkit] already patched");
} else if (ANY_PATCH_LINE.test(src)) {
  writeFileSync(file, src.replace(ANY_PATCH_LINE, PATCHED));
  console.log("[patch-react-pdf-textkit] upgraded patch", file);
} else if (src.includes(ORIGINAL)) {
  writeFileSync(file, src.replace(ORIGINAL, PATCHED));
  console.log("[patch-react-pdf-textkit] patched", file);
} else {
  // ห้ามเงียบ — ถ้าอัปเกรด react-pdf แล้วโค้ดเปลี่ยน PDF ภาษาไทยจะกลับมามีขีดปลอมทุกใบ ต้องมาแก้สคริปต์นี้
  throw new Error(`[patch-react-pdf-textkit] ไม่พบบรรทัดที่ต้องแก้ใน ${file} — react-pdf อัปเกรดแล้ว ต้องตรวจสคริปต์นี้ใหม่`);
}
