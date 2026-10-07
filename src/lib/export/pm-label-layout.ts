/**
 * คณิตศาสตร์การจัดพื้นที่สติ๊กเกอร์ QR ประวัติ PM — ไฟล์นี้ตั้งใจไม่ import อะไรเลย
 *
 * แยกจาก pm-label-pdf.tsx เพราะไฟล์นั้น import @react-pdf/renderer ซึ่งหนักมาก
 * และถูก dynamic import ไว้ตั้งใจ (components/pm/pm-labels-nx.tsx เรียกตอนกดปุ่มเท่านั้น)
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

  return { w, h, m, qr, fontPt, gap, textAreaW };
}

/**
 * จัดชื่ออุปกรณ์ให้พอดี 2 บรรทัดเอง — react-pdf ไม่มี maxLines และpm-label-pdf.tsx ปิด hyphenation ไว้
 * (registerHyphenationCallback คืนคำเดิมทั้งก้อน) ชื่อไทยที่ไม่มีช่องว่างจึงไม่มีวันขึ้นบรรทัดใหม่เอง
 * ปล่อยไว้ = ข้อความยาวเป็นเส้นเดียวแล้วโดน overflow ตัดกลางตัวอักษร ไม่มี "…" ให้รู้ว่าโดนตัด
 *
 * นับความกว้างเป็น "หน่วยตัวอักษร" ไม่ใช่ .length เพราะสระบน/ล่างและวรรณยุกต์ไทยกว้าง 0
 * (นับตรง ๆ จะตัดชื่อไทยสั้นกว่าที่ควรเกือบครึ่ง) ค่าหน่วย/บรรทัดเทียบจากพื้นที่จริง 18mm ที่ 6.5pt
 *
 * คืนเป็น array แล้วให้ผู้เรียกเรนเดอร์บรรทัดละ <Text> — ห้ามต่อด้วย "\n" ก้อนเดียว
 * เพราะ react-pdf ยังตัดบรรทัดซ้ำตรงขีดกลาง (-) ได้เอง ชื่อแบบ AIO-ACCOUNTING-01 จะกลายเป็น 3-4 บรรทัด
 * แล้วบรรทัดท้ายโดน overflow ของ textCol กินหาย — แยก <Text> ทำให้แต่ละบรรทัดเป็นบล็อกของตัวเอง
 */
const THAI_ZERO_WIDTH = /[ัิ-ฺ็-๎]/; // สระบน/ล่าง + วรรณยุกต์ (ลอยทับตัวก่อนหน้า)
const THAI_BASE = /[฀-๿]/;
// ตั้งไว้ต่ำกว่าที่วัดได้จริงเล็กน้อยโดยตั้งใจ — ตัวพิมพ์ใหญ่ละตินกว้างกว่าค่าเฉลี่ยที่ประเมิน
// ยอมให้ชื่อยาวโดนตัดเร็วขึ้นนิดหน่อย ดีกว่าปล่อยให้ล้นแล้วโดน clip หายไปแบบไม่มีสัญญาณ
const LINE_UNITS = 11.5;
const MAX_LINES = 2;

// 1 หน่วย = ความกว้างพยัญชนะไทย 1 ตัว — ตัวพิมพ์ใหญ่ละตินใน Sarabun กว้างพอ ๆ กัน จึงนับเท่ากัน
// เหลือแค่เครื่องหมายวรรคตอน/ช่องว่างที่แคบจริงถึงนับครึ่ง · ห้ามประเมินต่ำกว่าความจริงเด็ดขาด
// เพราะถ้าบรรทัดที่เราจัดเองยังยาวเกิน react-pdf จะตัดซ้ำเองตรงขีดกลางเป็นบรรทัดที่ 3
// แล้วบรรทัดท้ายโดน overflow ของ textCol กินหายไปเงียบ ๆ (ข้อความหายโดยไม่มี "…" บอก)
const NARROW = /[\s.,:;!|'"()[\]{}/\\-]/;

function charUnits(ch: string) {
  if (THAI_ZERO_WIDTH.test(ch)) return 0;
  if (NARROW.test(ch)) return 0.4;
  return 1;
}

export function fitDeviceName(name: string | null | undefined): string[] {
  const s = (name ?? "").trim();
  if (!s) return [];

  const lines: string[] = [];
  let line = "";
  let used = 0;
  let truncated = false;

  for (const ch of s) {
    const u = charUnits(ch);
    if (u > 0 && used + u > LINE_UNITS && line) {
      if (lines.length + 1 === MAX_LINES) { truncated = true; break; }
      lines.push(line);
      line = "";
      used = 0;
    }
    line += ch;
    used += u;
  }
  lines.push(line);

  if (truncated) {
    // ถอยตัวอักษรจนกว่า "…" จะมีที่ยืนจริง — ไม่งั้นจุดไข่ปลาเองนั่นแหละที่โดน overflow ตัดครึ่ง
    let last = lines[lines.length - 1];
    let width = [...last].reduce((sum, ch) => sum + charUnits(ch), 0);
    while (last.length > 1 && width + charUnits("…") > LINE_UNITS) {
      width -= charUnits(last[last.length - 1]);
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}
