import "server-only";
import { readFileSync } from "fs";
import path from "path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

/**
 * ตัวช่วยกลางสำหรับ "พิมพ์แบบวางค่าทับไฟล์ PDF ต้นฉบับจริง" (แนว Crystal Reports) — ใช้ร่วมกันทั้ง
 * แม่แบบ FM-IT-01/09/10 (access-form-render.ts) และ FM-MR-16-1 (kpi-form-render.ts)
 *
 * ⚠️ แยกออกมาจาก access-form-render.ts เมื่อ 2569-09-02 ตามแผนเดิม — พฤติกรรมของฟอร์ม FM-IT ต้อง
 * ไม่เปลี่ยนแม้แต่พิกเซลเดียว (ของที่ใช้งานจริงอยู่แล้ว) โค้ดในไฟล์นี้จึงเป็นแค่การย้าย ไม่ใช่เขียนใหม่
 */

export type OverlayPlacement = {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  align: string; // "left" | "center" | "right"
};

const LINE_HEIGHT_RATIO = 1.35;
const TEXT_COLOR = rgb(0.05, 0.05, 0.08);

/** โหลดฟอนต์ Sarabun ตัวเดียวกับที่ทั้งระบบใช้ (ไม่มีกลีฟ checkbox/checkmark — ใช้ "X" เสมอ ห้ามใช้ ☑☒✓✗) */
export async function embedOverlayFont(pdfDoc: PDFDocument): Promise<PDFFont> {
  pdfDoc.registerFontkit(fontkit);
  const fontBytes = readFileSync(path.join(process.cwd(), "public/fonts/Sarabun-Regular.ttf"));
  return pdfDoc.embedFont(fontBytes, { subset: true });
}

/**
 * วาดข้อความทับตำแหน่งหนึ่งช่อง — ตัดบรรทัดตาม "\n" เอง ห่อบรรทัดถัดไปด้วย LINE_HEIGHT_RATIO
 * พิกัด x/y ของ placement เป็นมุมบนซ้าย (หน่วยเดียวกับตัวแก้ไขในเบราว์เซอร์) แปลงเป็นระบบของ pdf-lib
 * (มุมล่างซ้าย) ที่นี่ที่เดียว — ไม่ทำอะไรถ้า text ว่าง
 */
export function drawOverlayText(page: PDFPage, font: PDFFont, pageHeight: number, text: string, p: OverlayPlacement): void {
  if (!text) return;
  const lines = text.split("\n").filter((l) => l.length > 0);
  const lineHeight = p.fontSize * LINE_HEIGHT_RATIO;
  let lineTop = pageHeight - p.y;
  for (const line of lines) {
    if (lineTop - lineHeight < pageHeight - p.y - p.height - lineHeight) break; // เกินกรอบที่วางไว้ ตัดส่วนเกิน
    const textWidth = font.widthOfTextAtSize(line, p.fontSize);
    let drawX = p.x;
    if (p.align === "center") drawX = p.x + (p.width - textWidth) / 2;
    else if (p.align === "right") drawX = p.x + p.width - textWidth;
    page.drawText(line, { x: drawX, y: lineTop - p.fontSize, size: p.fontSize, font, color: TEXT_COLOR });
    lineTop -= lineHeight;
  }
}

/** วาดเส้นแนวตั้งเข้ม — ใช้แบ่งคอลัมน์ย่อยของ "ค่าข้อมูลที่ใช้คำนวณ" ที่ไม่มีเส้นพิมพ์ไว้บนกระดาษ
 * ใช้เฉพาะจุดนี้จุดเดียวในระบบ (ไม่ถูกฟอร์ม FM-IT เรียกใช้) — สีดำ/หนา 0.75pt ตามที่ตกลงกับผู้ใช้
 * 2569-09-02 ให้เห็นชัดเจนเหมือนเส้นคั่นคอลัมน์จริงบนกระดาษ ไม่ใช่เส้นบางจางแบบเดิม */
export function drawVerticalLine(page: PDFPage, pageHeight: number, x: number, yTop: number, height: number): void {
  const yPdf = pageHeight - yTop;
  page.drawLine({
    start: { x, y: yPdf },
    end: { x, y: yPdf - height },
    thickness: 0.75,
    color: rgb(0.1, 0.1, 0.1),
  });
}
