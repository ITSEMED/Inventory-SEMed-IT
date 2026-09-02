import "server-only";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { resolveAccessFormFieldValue, type AccessFormCode, type OverlayRequest } from "@/lib/access-form-fields";
import { drawOverlayText, embedOverlayFont } from "@/lib/pdf-overlay";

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
  const font = await embedOverlayFont(pdfDoc);
  const page = pdfDoc.getPages()[0];

  for (const f of template.fields) {
    const raw = resolveAccessFormFieldValue(f.fieldKey, req);
    drawOverlayText(page, font, template.pageHeight, raw, f);
  }

  return pdfDoc.save();
}
