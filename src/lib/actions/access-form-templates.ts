"use server";

import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { getSignedUrl } from "@/lib/media";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { ACCESS_FORM_FIELDS, type AccessFormCode } from "@/lib/access-form-fields";

type ActionResult = { ok: boolean; error?: string; warning?: string };

function revalidate() {
  revalidatePath("/settings/access-approval");
}

function storagePath(formCode: AccessFormCode): string {
  return `access-form-templates/${formCode}.pdf`;
}

/** อัปโหลดไฟล์ PDF ต้นฉบับที่สแกน/อนุมัติแล้วจริงมาแทนที่แม่แบบเดิมของฟอร์มนี้ — ตำแหน่งช่องเดิมยังอยู่
 *  (อาจต้องปรับใหม่เองถ้าฟอร์มใหม่จัดวางต่างจากเดิม ไม่ลบ placements อัตโนมัติ) */
export async function uploadAccessFormTemplate(formCode: AccessFormCode, formData: FormData): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (file.size > 20 * 1024 * 1024) return { ok: false, error: "ไฟล์ต้องไม่เกิน 20MB" };

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length < 5 || buffer.toString("ascii", 0, 5) !== "%PDF-") return { ok: false, error: "ไฟล์ต้องเป็น PDF เท่านั้น" };

    let width: number, height: number, pageCount: number;
    try {
      const doc = await PDFDocument.load(buffer);
      const pages = doc.getPages();
      if (pages.length === 0) return { ok: false, error: "ไฟล์ PDF นี้ไม่มีหน้าเลย" };
      ({ width, height } = pages[0].getSize());
      pageCount = pages.length;
    } catch {
      return { ok: false, error: "อ่านไฟล์ PDF นี้ไม่ได้ (อาจเสียหายหรือถูกล็อกไว้)" };
    }

    const admin = createAdminClient();
    const path = storagePath(formCode);
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "application/pdf", upsert: true });
    if (error) return { ok: false, error: error.message };

    await prisma.accessFormTemplate.upsert({
      where: { formCode },
      create: { formCode, pdfPath: path, pageWidth: width, pageHeight: height, updatedByEmail: op.email },
      update: { pdfPath: path, pageWidth: width, pageHeight: height, updatedByEmail: op.email },
    });
    await logAudit({ entity: "access_form_template", action: "update", summary: `อัปโหลดแม่แบบฟอร์ม ${formCode}`, byEmail: op.email });
    revalidate();
    // ตัวแก้ไขวางช่องได้เฉพาะหน้าแรกเท่านั้น — เตือนไว้ถ้าไฟล์มีมากกว่า 1 หน้า กันแอดมินเข้าใจผิดว่าระบบ
    // จะพิมพ์ครบทุกหน้า ทั้งที่จริงหน้า 2 เป็นต้นไปจะถูกละไว้เงียบ ๆ
    if (pageCount > 1) {
      return { ok: true, warning: `ไฟล์นี้มี ${pageCount} หน้า แต่ตัวแก้ไขวางตำแหน่งได้เฉพาะหน้าแรกเท่านั้น — หน้าที่ 2 เป็นต้นไปจะไม่ถูกใช้ตอนพิมพ์` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteAccessFormTemplate(formCode: AccessFormCode): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    const admin = createAdminClient();
    await admin.storage.from(MEDIA_BUCKET).remove([storagePath(formCode)]).catch(() => {});
    await prisma.accessFormTemplate.deleteMany({ where: { formCode } });
    await logAudit({ entity: "access_form_template", action: "delete", summary: `ลบแม่แบบฟอร์ม ${formCode}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type FieldPlacementInput = {
  fieldKey: string; x: number; y: number; width: number; height: number; fontSize: number; align: "left" | "center" | "right";
};

/** บันทึกตำแหน่งช่องทั้งชุดของฟอร์มนี้ในทรานแซกชันเดียว (ลบของเดิมแล้วสร้างใหม่ตามที่ส่งมา — ง่ายกว่า diff
 *  และตัวแก้ไขส่งสถานะล่าสุดทั้งชุดมาเสมออยู่แล้ว) */
export async function saveFieldPlacements(formCode: AccessFormCode, placements: FieldPlacementInput[]): Promise<ActionResult> {
  try {
    const op = await requireCap("access:template");
    const validKeys = new Set(ACCESS_FORM_FIELDS[formCode].map((f) => f.key));
    for (const p of placements) {
      if (!validKeys.has(p.fieldKey)) return { ok: false, error: `รหัสช่อง "${p.fieldKey}" ไม่ถูกต้องสำหรับฟอร์มนี้` };
    }
    const template = await prisma.accessFormTemplate.findUnique({ where: { formCode }, select: { id: true } });
    if (!template) return { ok: false, error: "ยังไม่ได้อัปโหลดแม่แบบฟอร์มนี้" };

    await prisma.$transaction([
      prisma.accessFormFieldPlacement.deleteMany({ where: { templateId: template.id } }),
      prisma.accessFormFieldPlacement.createMany({
        data: placements.map((p) => ({ templateId: template.id, ...p })),
      }),
    ]);
    await logAudit({ entity: "access_form_template", action: "update", summary: `บันทึกตำแหน่งช่อง (${placements.length} ช่อง) — ${formCode}`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type AccessFormTemplateData = {
  formCode: AccessFormCode;
  pdfUrl: string | null;
  pageWidth: number;
  pageHeight: number;
  fields: FieldPlacementInput[];
  fieldRegistry: { key: string; label: string }[];
};

/** ข้อมูลทั้งหมดที่ตัวแก้ไขในเบราว์เซอร์ต้องใช้ — คืน null ถ้ายังไม่มีแม่แบบให้ฟอร์มนี้ */
export async function getAccessFormTemplateData(formCode: AccessFormCode): Promise<AccessFormTemplateData | null> {
  await requireCap("access:template");
  const template = await prisma.accessFormTemplate.findUnique({ where: { formCode }, include: { fields: true } });
  if (!template) return null;
  const pdfUrl = await getSignedUrl(template.pdfPath);
  return {
    formCode,
    pdfUrl,
    pageWidth: template.pageWidth,
    pageHeight: template.pageHeight,
    fields: template.fields.map((f) => ({ fieldKey: f.fieldKey, x: f.x, y: f.y, width: f.width, height: f.height, fontSize: f.fontSize, align: f.align as "left" | "center" | "right" })),
    fieldRegistry: ACCESS_FORM_FIELDS[formCode],
  };
}
