"use server";

import { revalidatePath } from "next/cache";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { getSignedUrl } from "@/lib/media";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { PM_FORM_FIELDS } from "@/lib/pm-form-fields";

type ActionResult = { ok: boolean; error?: string; warning?: string };

function revalidate() {
  revalidatePath("/pm/settings");
}

const STORAGE_PATH = "pm-form-templates/pm-record.pdf";

/** อัปโหลดไฟล์ PDF แม่แบบว่างของใบบันทึกผล PM — ใบเดียวใช้ได้ทุกประเภทงาน PM (มิเรอร์
 *  uploadKpiFormTemplate ทุกประการ) */
export async function uploadPmFormTemplate(formData: FormData): Promise<ActionResult> {
  try {
    const op = await requireCap("pm:create");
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
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(STORAGE_PATH, buffer, { contentType: "application/pdf", upsert: true });
    if (error) return { ok: false, error: error.message };

    const existing = await prisma.pmFormTemplate.findFirst({ select: { id: true } });
    if (existing) {
      await prisma.pmFormTemplate.update({
        where: { id: existing.id },
        data: { pdfPath: STORAGE_PATH, pageWidth: width, pageHeight: height, updatedByEmail: op.email },
      });
    } else {
      await prisma.pmFormTemplate.create({
        data: { pdfPath: STORAGE_PATH, pageWidth: width, pageHeight: height, updatedByEmail: op.email },
      });
    }
    await logAudit({ entity: "pm_form_template", action: "update", summary: "อัปโหลดแม่แบบใบบันทึกผล PM", byEmail: op.email });
    revalidate();
    if (pageCount > 1) {
      return { ok: true, warning: `ไฟล์นี้มี ${pageCount} หน้า แต่ตัวแก้ไขวางตำแหน่งได้เฉพาะหน้าแรกเท่านั้น — หน้าที่ 2 เป็นต้นไปจะไม่ถูกใช้ตอนพิมพ์` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deletePmFormTemplate(): Promise<ActionResult> {
  try {
    const op = await requireCap("pm:delete");
    const admin = createAdminClient();
    await admin.storage.from(MEDIA_BUCKET).remove([STORAGE_PATH]).catch(() => {});
    await prisma.pmFormTemplate.deleteMany({});
    await logAudit({ entity: "pm_form_template", action: "delete", summary: "ลบแม่แบบใบบันทึกผล PM", byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type PmFieldPlacementInput = {
  fieldKey: string; x: number; y: number; width: number; height: number; fontSize: number; align: "left" | "center" | "right";
  rowCount: number; rowHeight: number;
};

/** บันทึกตำแหน่งช่องทั้งชุดในทรานแซกชันเดียว (ลบของเดิมแล้วสร้างใหม่ตามที่ส่งมา) */
export async function savePmFieldPlacements(placements: PmFieldPlacementInput[]): Promise<ActionResult> {
  try {
    const op = await requireCap("pm:update");
    const validKeys = new Set(PM_FORM_FIELDS.map((f) => f.key));
    for (const p of placements) {
      if (!validKeys.has(p.fieldKey)) return { ok: false, error: `รหัสช่อง "${p.fieldKey}" ไม่ถูกต้อง` };
      if (p.rowCount > 1 && p.rowHeight <= 0) return { ok: false, error: `ช่อง "${p.fieldKey}" ตั้งจำนวนแถวมากกว่า 1 ต้องระบุระยะห่างแถว (rowHeight) ด้วย` };
    }
    const template = await prisma.pmFormTemplate.findFirst({ select: { id: true } });
    if (!template) return { ok: false, error: "ยังไม่ได้อัปโหลดแม่แบบ" };

    await prisma.$transaction([
      prisma.pmFormFieldPlacement.deleteMany({ where: { templateId: template.id } }),
      prisma.pmFormFieldPlacement.createMany({
        data: placements.map((p) => ({ templateId: template.id, ...p })),
      }),
    ]);
    await logAudit({ entity: "pm_form_template", action: "update", summary: `บันทึกตำแหน่งช่อง (${placements.length} ช่อง)`, byEmail: op.email });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type PmFormTemplateData = {
  pdfUrl: string | null;
  pageWidth: number;
  pageHeight: number;
  fields: PmFieldPlacementInput[];
  fieldRegistry: typeof PM_FORM_FIELDS;
};

/** ข้อมูลทั้งหมดที่ตัวแก้ไขในเบราว์เซอร์ต้องใช้ — คืน null ถ้ายังไม่มีแม่แบบเลย */
export async function getPmFormTemplateData(): Promise<PmFormTemplateData | null> {
  await requireCap("pm:update");
  const template = await prisma.pmFormTemplate.findFirst({ include: { fields: true } });
  if (!template) return null;
  const pdfUrl = await getSignedUrl(template.pdfPath);
  return {
    pdfUrl,
    pageWidth: template.pageWidth,
    pageHeight: template.pageHeight,
    fields: template.fields.map((f) => ({
      fieldKey: f.fieldKey, x: f.x, y: f.y, width: f.width, height: f.height, fontSize: f.fontSize,
      align: f.align as "left" | "center" | "right", rowCount: f.rowCount, rowHeight: f.rowHeight,
    })),
    fieldRegistry: PM_FORM_FIELDS,
  };
}
