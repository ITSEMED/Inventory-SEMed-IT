import "server-only";
import { readFileSync } from "fs";
import path from "path";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { resolveAccessFormFieldValue, type AccessFormCode, type OverlayRequest } from "@/lib/access-form-fields";

/**
 * พิมพ์แบบวางค่าทับไฟล์ PDF ต้นฉบับที่สแกน/อนุมัติแล้วจริงตรง ๆ (แนว Crystal Reports) — ไม่วาดฟอร์ม
 * ขึ้นใหม่แบบ react-pdf (form-document.tsx) เอกสารที่พิมพ์ออกมาจึงเหมือนต้นฉบับ 100% เพราะเป็นไฟล์
 * เดียวกันจริง ๆ ใช้เฉพาะเมื่อแอดมินอัปโหลดแม่แบบ + วางตำแหน่งช่องไว้แล้วที่ ตั้งค่า › สายอนุมัติสิทธิ์ ›
 * แบบฟอร์ม PDF — ถ้ายังไม่มีแม่แบบสำหรับ formCode นั้น คืน null ให้ผู้เรียก fallback ไปใช้ react-pdf เดิม
 */
export async function renderAccessFormOverlay(formCode: AccessFormCode, req: OverlayRequest): Promise<Uint8Array | null> {
  const template = await prisma.accessFormTemplate.findUnique({ where: { formCode }, include: { fields: true } });
  if (!template || template.fields.length === 0) return null;

  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(MEDIA_BUCKET).download(template.pdfPath);
  if (error || !data) return null;

  const pdfDoc = await PDFDocument.load(await data.arrayBuffer());
  pdfDoc.registerFontkit(fontkit);
  const fontBytes = readFileSync(path.join(process.cwd(), "public/fonts/Sarabun-Regular.ttf"));
  const font = await pdfDoc.embedFont(fontBytes, { subset: true });

  const page = pdfDoc.getPages()[0];
  const LINE_HEIGHT_RATIO = 1.35;

  for (const f of template.fields) {
    const raw = resolveAccessFormFieldValue(f.fieldKey, req);
    if (!raw) continue;
    const lines = raw.split("\n").filter((l) => l.length > 0);
    const lineHeight = f.fontSize * LINE_HEIGHT_RATIO;
    // เก็บ x/y ในตัวแก้ไขเป็นพิกัดมุมบนซ้าย (เหมือนหน้าเว็บทั่วไป) — pdf-lib วัดจากมุมล่างซ้าย แปลงตรงนี้ที่เดียว
    let lineTop = template.pageHeight - f.y;
    for (const line of lines) {
      if (lineTop - lineHeight < template.pageHeight - f.y - f.height - lineHeight) break; // เกินกรอบที่วางไว้ ตัดบรรทัดส่วนเกิน
      const textWidth = font.widthOfTextAtSize(line, f.fontSize);
      let drawX = f.x;
      if (f.align === "center") drawX = f.x + (f.width - textWidth) / 2;
      else if (f.align === "right") drawX = f.x + f.width - textWidth;
      page.drawText(line, {
        x: drawX,
        y: lineTop - f.fontSize,
        size: f.fontSize,
        font,
        color: rgb(0.05, 0.05, 0.08),
      });
      lineTop -= lineHeight;
    }
  }

  return pdfDoc.save();
}
