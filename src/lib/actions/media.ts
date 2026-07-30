"use server";

import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { requireCap } from "./_session";

type ActionResult = { ok: boolean; error?: string };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const DOC_TYPES = [...IMAGE_TYPES, "application/pdf"];
const VIDEO_TYPES = ["video/mp4"];
const MB = 1024 * 1024;

type UploadKind = "image" | "doc" | "video";

/** ตรวจชนิดไฟล์จาก magic bytes จริง (กัน client ปลอม file.type) → คืนชนิดที่ตรวจได้ หรือ null */
function sniffKind(buf: Buffer): "png" | "jpeg" | "gif" | "webp" | "pdf" | "mp4" | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return "gif";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.length >= 5 && buf.toString("ascii", 0, 5) === "%PDF-") return "pdf";
  // MP4/MOV container: bytes 4-7 spell "ftyp"
  if (buf.length >= 12 && buf.toString("ascii", 4, 8) === "ftyp") return "mp4";
  return null;
}

/** ยืนยันว่าเนื้อหาไฟล์ตรงกับชนิดที่อนุญาต — โยน error ถ้าไม่ตรง */
function assertContentAllowed(buf: Buffer, allow: UploadKind): void {
  const kind = sniffKind(buf);
  const ok = allow === "image" ? kind !== null && kind !== "pdf" && kind !== "mp4"
    : allow === "video" ? kind === "mp4"
    : kind !== null;
  if (!ok) throw new Error("ชนิดไฟล์ไม่ถูกต้อง (เนื้อหาไฟล์ไม่ตรงกับที่อนุญาต)");
}

function extFor(file: File): string {
  const fromName = file.name.includes(".") ? file.name.split(".").pop()! : "";
  if (fromName) return fromName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
  const map: Record<string, string> = {
    "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp",
    "image/gif": "gif", "application/pdf": "pdf", "video/mp4": "mp4",
  };
  return map[file.type] ?? "bin";
}

/**
 * บีบ/ย่อรูปก่อนอัปโหลด (ประหยัดพื้นที่ storage)
 * - รูปภาพ (ยกเว้น GIF) → resize ยาวสุด 1024px + แปลงเป็น WebP q80
 * - PDF / GIF → ส่งผ่านเดิม (ไม่แตะ)
 */
async function prepareUpload(file: File, allow: UploadKind): Promise<{ buffer: Buffer; contentType: string }> {
  const buffer = Buffer.from(await file.arrayBuffer());
  // ตรวจ magic bytes ก่อนเสมอ — กัน client ปลอม MIME แล้ว upload ไฟล์อันตราย
  assertContentAllowed(buffer, allow);
  const type = file.type || "application/octet-stream";
  if (!type.startsWith("image/") || type === "image/gif") {
    return { buffer, contentType: type };
  }
  try {
    const out = await sharp(buffer)
      .rotate() // เคารพ EXIF orientation ก่อน strip metadata
      .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    return { buffer: out, contentType: "image/webp" };
  } catch {
    // ถ้าบีบไม่ได้ (ไฟล์แปลก) ใช้ต้นฉบับ กันอัปโหลดล้มเหลว
    return { buffer, contentType: type };
  }
}

async function uploadObject(path: string, file: File, allow: UploadKind): Promise<void> {
  const admin = createAdminClient();
  const { buffer, contentType } = await prepareUpload(file, allow);
  const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
    contentType,
    upsert: true,
  });
  if (error) throw new Error(error.message);
}

async function removeObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const admin = createAdminClient();
  await admin.storage.from(MEDIA_BUCKET).remove(paths);
}

// ─── รูปประจำเครื่อง ───────────────────────────────────────────────────────────
export async function uploadAssetPhoto(assetId: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF)" };
    if (file.size > 5 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 5MB" };

    const asset = await prisma.asset.findUniqueOrThrow({ where: { id: assetId }, select: { imageUrl: true } });
    const path = `assets/${assetId}/primary-${Date.now()}.${extFor(file)}`;
    await uploadObject(path, file, "image");
    // remove old object after successful upload
    if (asset.imageUrl && asset.imageUrl !== path) await removeObjects([asset.imageUrl]).catch(() => {});
    await prisma.asset.update({ where: { id: assetId }, data: { imageUrl: path } });

    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeAssetPhoto(assetId: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const asset = await prisma.asset.findUniqueOrThrow({ where: { id: assetId }, select: { imageUrl: true } });
    if (asset.imageUrl) await removeObjects([asset.imageUrl]).catch(() => {});
    await prisma.asset.update({ where: { id: assetId }, data: { imageUrl: null } });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── รูปบุคคลของผู้ใช้งาน (AppUser) ───────────────────────────────────────────
export async function uploadUserPhoto(userId: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF)" };
    if (file.size > 5 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 5MB" };

    const user = await prisma.appUser.findUniqueOrThrow({ where: { id: userId }, select: { photoPath: true } });
    const path = `users/${userId}/photo-${Date.now()}.${extFor(file)}`;
    await uploadObject(path, file, "image");
    if (user.photoPath && user.photoPath !== path) await removeObjects([user.photoPath]).catch(() => {});
    await prisma.appUser.update({ where: { id: userId }, data: { photoPath: path } });
    // ซิงก์รูปไปยังพนักงานที่ผูกกัน (ใช้รูปเดียวกันทั้งสองการ์ด)
    const linkedEmp = await prisma.appUser.findUnique({ where: { id: userId }, select: { employeeId: true } });
    if (linkedEmp?.employeeId) await prisma.employee.update({ where: { id: linkedEmp.employeeId }, data: { photoPath: path } }).catch(() => {});

    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function uploadEmployeePhoto(employeeId: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF)" };
    if (file.size > 5 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 5MB" };

    const emp = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { photoPath: true } });
    const path = `employees/${employeeId}/photo-${Date.now()}.${extFor(file)}`;
    await uploadObject(path, file, "image");
    if (emp.photoPath && emp.photoPath !== path) await removeObjects([emp.photoPath]).catch(() => {});
    await prisma.employee.update({ where: { id: employeeId }, data: { photoPath: path } });
    // ซิงก์รูปไปยังผู้ใช้ที่ผูกกัน
    await prisma.appUser.updateMany({ where: { employeeId }, data: { photoPath: path } }).catch(() => {});

    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── คลิปโปรไฟล์ .mp4 (IT Performance Board) ──────────────────────────────────
export async function uploadEmployeeClip(employeeId: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("performance:write");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!VIDEO_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะไฟล์ .mp4" };
    if (file.size > 20 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 20MB" };

    const emp = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { clipPath: true } });
    const path = `employees/${employeeId}/clip-${Date.now()}.${extFor(file)}`;
    await uploadObject(path, file, "video");
    if (emp.clipPath && emp.clipPath !== path) await removeObjects([emp.clipPath]).catch(() => {});
    await prisma.employee.update({ where: { id: employeeId }, data: { clipPath: path } });

    revalidatePath("/performance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeEmployeeClip(employeeId: number): Promise<ActionResult> {
  try {
    await requireCap("performance:write");
    const emp = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { clipPath: true } });
    if (emp.clipPath) await removeObjects([emp.clipPath]).catch(() => {});
    await prisma.employee.update({ where: { id: employeeId }, data: { clipPath: null } });
    revalidatePath("/performance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeUserPhoto(userId: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const user = await prisma.appUser.findUniqueOrThrow({ where: { id: userId }, select: { photoPath: true } });
    if (user.photoPath) await removeObjects([user.photoPath]).catch(() => {});
    await prisma.appUser.update({ where: { id: userId }, data: { photoPath: null } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── ไฟล์แนบต่อ movement ───────────────────────────────────────────────────────
export async function uploadMovementAttachment(
  movementId: number,
  formData: FormData,
  kind?: string
): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };

    const { email } = await requireCap("asset:write");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `movements/${movementId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.movementAttachment.create({
      data: {
        movementId,
        filePath: path,
        fileName: file.name.slice(0, 200),
        contentType: file.type || null,
        kind: kind ?? null,
        uploadedByEmail: email,
      },
    });
    revalidatePath("/assets/item/[assetId]", "page");
    revalidatePath("/movements");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── ไฟล์แนบใบงานซ่อม/เคลม (audit) ─────────────────────────────────────────────
export async function uploadRepairAttachment(
  repairTicketId: number,
  formData: FormData,
  kind?: string
): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("asset:write");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `repairs/${repairTicketId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.repairAttachment.create({
      data: { repairTicketId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, kind: kind ?? null, uploadedByEmail: email },
    });
    revalidatePath("/repairs");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeRepairAttachment(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const att = await prisma.repairAttachment.findUniqueOrThrow({ where: { id } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.repairAttachment.delete({ where: { id } });
    revalidatePath("/repairs");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แนบรูปอะไหล่ที่เปลี่ยน/บิล ให้งานช่างเข้าหน้างาน — รองรับหลายไฟล์ (ต่างจาก signaturePath เดี่ยวเดิม) */
export async function uploadMaintenanceAttachment(
  visitId: number,
  formData: FormData,
  kind?: string
): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("repair:write");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `maintenance/${visitId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.maintenanceAttachment.create({
      data: { visitId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, kind: kind ?? null, uploadedByEmail: email },
    });
    revalidatePath("/maintenance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeMaintenanceAttachment(id: number): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    const att = await prisma.maintenanceAttachment.findUniqueOrThrow({ where: { id } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.maintenanceAttachment.delete({ where: { id } });
    revalidatePath("/maintenance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แนบไฟล์สัญญา (PDF/รูปสแกน) — หลายไฟล์ต่อสัญญา */
export async function uploadContractAttachment(contractId: number, formData: FormData): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("contract:write");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `contracts/${contractId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.contractAttachment.create({
      data: { contractId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
    });
    revalidatePath("/contracts");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeContractAttachment(id: number): Promise<ActionResult> {
  try {
    await requireCap("contract:write");
    const att = await prisma.contractAttachment.findUniqueOrThrow({ where: { id } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.contractAttachment.delete({ where: { id } });
    revalidatePath("/contracts");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แนบรูปประกอบ/PDF คู่มือต้นฉบับ ให้บทความคลังความรู้ (KEDB) */
export async function uploadKbAttachment(kbArticleId: number, formData: FormData, kind?: string): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    await requireCap("kb:write");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `kb/${kbArticleId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.kbAttachment.create({
      data: { kbArticleId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, kind: kind ?? null },
    });
    revalidatePath("/kb");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeKbAttachment(id: number): Promise<ActionResult> {
  try {
    await requireCap("kb:write");
    const att = await prisma.kbAttachment.findUniqueOrThrow({ where: { id } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.kbAttachment.delete({ where: { id } });
    revalidatePath("/kb");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeMovementAttachment(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const att = await prisma.movementAttachment.findUniqueOrThrow({ where: { id } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.movementAttachment.delete({ where: { id } });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── เอกสารแนบต่ออุปกรณ์ (ใบเสร็จ/PO/ประกัน/เอกสาร) ────────────────────────────
export async function uploadAssetAttachment(
  assetId: number,
  formData: FormData,
  kind?: string
): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `assets/${assetId}/docs/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.assetAttachment.create({
      data: {
        assetId,
        filePath: path,
        fileName: file.name.slice(0, 200),
        contentType: file.type || null,
        kind: kind ?? null,
        uploadedByEmail: email,
      },
    });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeAssetAttachment(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const att = await prisma.assetAttachment.findUniqueOrThrow({ where: { id } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.assetAttachment.delete({ where: { id } });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
