"use server";

import sharp from "sharp";
import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { requireCap, requireAuth } from "./_session";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { logAudit } from "./audit";
import { CLIP_ACCENT_RE } from "@/lib/performance/clip-tone";

type ActionResult = { ok: boolean; error?: string };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const DOC_TYPES = [...IMAGE_TYPES, "application/pdf"];
const MB = 1024 * 1024;
/** รูป 9:16 ที่สูง 1024px กว้างแค่ 576px ไม่พอกับแผงข้างบนจอความละเอียดสูง */
const PROFILE_PHOTO_MAX_DIM = 1600;

type UploadKind = "image" | "doc";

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
 * - รูปภาพ (ยกเว้น GIF) → resize ยาวสุด maxDim (ค่าเริ่มต้น 1024px) + แปลงเป็น WebP q80 (q88 เมื่อ maxDim > 1024)
 * - PDF / GIF → ส่งผ่านเดิม (ไม่แตะ)
 */
async function prepareUpload(file: File, allow: UploadKind, maxDim = 1024): Promise<{ buffer: Buffer; contentType: string }> {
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
      .resize(maxDim, maxDim, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: maxDim > 1024 ? 88 : 80 })
      .toBuffer();
    return { buffer: out, contentType: "image/webp" };
  } catch {
    // ถ้าบีบไม่ได้ (ไฟล์แปลก) ใช้ต้นฉบับ กันอัปโหลดล้มเหลว
    return { buffer, contentType: type };
  }
}

async function uploadObject(path: string, file: File, allow: UploadKind, maxDim = 1024): Promise<void> {
  const admin = createAdminClient();
  const { buffer, contentType } = await prepareUpload(file, allow, maxDim);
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
    const { email } = await requireCap("asset:create");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF)" };
    if (file.size > 5 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 5MB" };

    const asset = await prisma.asset.findUniqueOrThrow({ where: { id: assetId }, select: { imageUrl: true, assetId: true } });
    const path = `assets/${assetId}/primary-${Date.now()}.${extFor(file)}`;
    await uploadObject(path, file, "image");
    // remove old object after successful upload
    if (asset.imageUrl && asset.imageUrl !== path) await removeObjects([asset.imageUrl]).catch(() => {});
    await prisma.asset.update({ where: { id: assetId }, data: { imageUrl: path } });
    await logAudit({ entity: "asset", entityId: assetId, entityRef: asset.assetId, action: "update", byEmail: email, summary: asset.imageUrl ? "เปลี่ยนรูปประจำเครื่อง" : "เพิ่มรูปประจำเครื่อง" });

    revalidatePath("/assets/item/[assetId]", "page");
    // ตารางอุปกรณ์แสดงรูปย่อ และครอบ unstable_cache — ต้องล้างแท็กคู่กัน
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeAssetPhoto(assetId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const asset = await prisma.asset.findUniqueOrThrow({ where: { id: assetId }, select: { imageUrl: true, assetId: true } });
    if (asset.imageUrl) await removeObjects([asset.imageUrl]).catch(() => {});
    await prisma.asset.update({ where: { id: assetId }, data: { imageUrl: null } });
    if (asset.imageUrl) await logAudit({ entity: "asset", entityId: assetId, entityRef: asset.assetId, action: "update", byEmail: email, summary: "ลบรูปประจำเครื่อง" });
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── รูปบุคคลของผู้ใช้งาน (AppUser) ───────────────────────────────────────────
async function saveUserPhoto(where: { id: number } | { email: string }, formData: FormData, byEmail: string | null): Promise<ActionResult> {
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
  if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF)" };
  if (file.size > 5 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 5MB" };

  const user = await prisma.appUser.findUniqueOrThrow({ where, select: { id: true, photoPath: true, email: true, employeeId: true } });
  const path = `users/${user.id}/photo-${Date.now()}.${extFor(file)}`;
  await uploadObject(path, file, "image", PROFILE_PHOTO_MAX_DIM);
  if (user.photoPath && user.photoPath !== path) await removeObjects([user.photoPath]).catch(() => {});
  await prisma.appUser.update({ where: { id: user.id }, data: { photoPath: path } });
  // ซิงก์รูปไปยังพนักงานที่ผูกกัน (ใช้รูปเดียวกันทั้งสองการ์ด)
  if (user.employeeId) await prisma.employee.update({ where: { id: user.employeeId }, data: { photoPath: path } }).catch(() => {});
  await logAudit({ entity: "user", entityId: user.id, entityRef: user.email, action: "update", byEmail, summary: user.photoPath ? "เปลี่ยนรูปผู้ใช้งาน" : "เพิ่มรูปผู้ใช้งาน" });

  revalidatePhotoPages();
  return { ok: true };
}

async function clearUserPhoto(where: { id: number } | { email: string }, byEmail: string | null): Promise<ActionResult> {
  const user = await prisma.appUser.findUniqueOrThrow({ where, select: { id: true, photoPath: true, email: true } });
  if (user.photoPath) await removeObjects([user.photoPath]).catch(() => {});
  await prisma.appUser.update({ where: { id: user.id }, data: { photoPath: null } });
  // พนักงานที่ผูกกันใช้ไฟล์เดียวกัน — ไม่ล้างจะชี้ไฟล์ที่ลบไปแล้ว รูปแตกทุกหน้าที่อ่านจาก Employee
  if (user.photoPath) await prisma.employee.updateMany({ where: { photoPath: user.photoPath }, data: { photoPath: null } }).catch(() => {});
  if (user.photoPath) await logAudit({ entity: "user", entityId: user.id, entityRef: user.email, action: "update", byEmail, summary: "ลบรูปผู้ใช้งาน" });
  revalidatePhotoPages();
  return { ok: true };
}

function revalidatePhotoPages() {
  revalidatePath("/settings");
  revalidatePath("/profile");
  revalidatePath("/performance");
}

export async function uploadUserPhoto(userId: number, formData: FormData): Promise<ActionResult> {
  try {
    // รูปของบัญชีผู้ใช้ (รวมแอดมิน) — เดิมใช้สิทธิ์ asset:* ใครแก้อุปกรณ์ได้ก็เปลี่ยน/ลบรูปของบัญชีอื่นได้
    const { email } = await requireCap("users:manage");
    return await saveUserPhoto({ id: userId }, formData, email);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เจ้าของบัญชีเปลี่ยนรูปตัวเอง (/profile) — ระบุบัญชีจาก session เท่านั้น ไม่รับ id จาก client */
export async function uploadMyPhoto(formData: FormData): Promise<ActionResult> {
  try {
    const { email } = await requireAuth();
    if (!email) return { ok: false, error: "ไม่พบบัญชีผู้ใช้" };
    return await saveUserPhoto({ email }, formData, email);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function uploadEmployeePhoto(employeeId: number, formData: FormData): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:create");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF)" };
    if (file.size > 5 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 5MB" };

    const emp = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { photoPath: true, fullName: true } });
    const path = `employees/${employeeId}/photo-${Date.now()}.${extFor(file)}`;
    await uploadObject(path, file, "image", PROFILE_PHOTO_MAX_DIM);
    if (emp.photoPath && emp.photoPath !== path) await removeObjects([emp.photoPath]).catch(() => {});
    await prisma.employee.update({ where: { id: employeeId }, data: { photoPath: path } });
    // ซิงก์รูปไปยังผู้ใช้ที่ผูกกัน
    await prisma.appUser.updateMany({ where: { employeeId }, data: { photoPath: path } }).catch(() => {});
    await logAudit({ entity: "employee", entityId: employeeId, entityRef: emp.fullName, action: "update", byEmail: email, summary: emp.photoPath ? "เปลี่ยนรูปพนักงาน" : "เพิ่มรูปพนักงาน" });

    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── คลิปโปรไฟล์ .mp4 (IT Performance Board) ──────────────────────────────────
// อัปโหลดตรงจาก browser → Supabase Storage (ไม่ผ่าน server action เป็น multipart body) เพราะ Vercel
// จำกัดขนาด request body ของ Serverless Function ไว้แค่ ~4.5MB แบบ hard limit (ปรับด้วย next.config
// ไม่ได้) ซึ่งคลิปโปรไฟล์ยอมให้ถึง 50MB — เดิม proxy ผ่าน server action แล้วไฟล์เกิน 4.5MB จะโดน Vercel
// ตัดก่อนถึง Next.js เลย ผลคือ client เห็น error "unexpected response" ที่เข้าใจยากมาก
// ไฟล์นี้จึงออก "ตั๋วอัปโหลด" (signed upload URL) ให้ client เอาไปยิงตรงหา Supabase แทน
export async function createClipUploadTicket(
  employeeId: number
): Promise<
  | { ok: true; bucket: string; path: string; token: string; posterPath: string; posterToken: string }
  | { ok: false; error: string }
> {
  try {
    await requireCap("performance:create");
    const admin = createAdminClient();
    const ts = Date.now();
    const path = `employees/${employeeId}/clip-${ts}.mp4`;
    const posterPath = `employees/${employeeId}/clip-poster-${ts}.jpg`;
    const [clipTicket, posterTicket] = await Promise.all([
      admin.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path),
      admin.storage.from(MEDIA_BUCKET).createSignedUploadUrl(posterPath),
    ]);
    if (clipTicket.error || !clipTicket.data) return { ok: false, error: clipTicket.error?.message ?? "สร้างลิงก์อัปโหลดไม่สำเร็จ" };
    if (posterTicket.error || !posterTicket.data) return { ok: false, error: posterTicket.error?.message ?? "สร้างลิงก์อัปโหลดภาพตัวอย่างไม่สำเร็จ" };
    return {
      ok: true, bucket: MEDIA_BUCKET,
      path: clipTicket.data.path, token: clipTicket.data.token,
      posterPath: posterTicket.data.path, posterToken: posterTicket.data.token,
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เรียกหลัง client อัปโหลดไฟล์ตรงไปที่ signed URL สำเร็จแล้ว — ผูก path เข้ากับพนักงาน + ลบคลิป/poster เก่า
 *  posterPath ไม่บังคับ — เผื่อ browser จับภาพเฟรมแรกไม่สำเร็จ (เช่นไม่รองรับ) ก็ยังบันทึกคลิปได้ปกติ แค่ไม่มีภาพตัวอย่าง */
export async function confirmEmployeeClip(employeeId: number, path: string, posterPath?: string | null, accent?: string | null): Promise<ActionResult> {
  try {
    const { email } = await requireCap("performance:update");
    if (!path.startsWith(`employees/${employeeId}/clip-`) || path.includes("..") || path.includes("\\")) return { ok: false, error: "path ไม่ถูกต้อง" };
    if (posterPath && !posterPath.startsWith(`employees/${employeeId}/clip-poster-`)) return { ok: false, error: "poster path ไม่ถูกต้อง" };

    const emp = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { clipPath: true, clipPosterPath: true, fullName: true } });
    const stale = [emp.clipPath && emp.clipPath !== path ? emp.clipPath : null, emp.clipPosterPath && emp.clipPosterPath !== posterPath ? emp.clipPosterPath : null]
      .filter((p): p is string => !!p);
    if (stale.length) await removeObjects(stale).catch(() => {});
    // สีประจำตัวคำนวณฝั่ง browser (clip-tone.ts) — รับเฉพาะ #rrggbb ค่าอื่นทิ้งเป็น null (ใช้สีสำรอง)
    const clipAccent = accent && CLIP_ACCENT_RE.test(accent) ? accent : null;
    await prisma.employee.update({ where: { id: employeeId }, data: { clipPath: path, clipPosterPath: posterPath ?? null, clipAccent } });
    await logAudit({ entity: "employee", entityId: employeeId, entityRef: emp.fullName, action: "update", byEmail: email, summary: emp.clipPath ? "เปลี่ยนคลิปโปรไฟล์" : "เพิ่มคลิปโปรไฟล์" });

    revalidatePath("/performance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeEmployeeClip(employeeId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("performance:update");
    const emp = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { clipPath: true, clipPosterPath: true, fullName: true } });
    const stale = [emp.clipPath, emp.clipPosterPath].filter((p): p is string => !!p);
    if (stale.length) await removeObjects(stale).catch(() => {});
    await prisma.employee.update({ where: { id: employeeId }, data: { clipPath: null, clipPosterPath: null, clipAccent: null } });
    if (emp.clipPath) await logAudit({ entity: "employee", entityId: employeeId, entityRef: emp.fullName, action: "update", byEmail: email, summary: "ลบคลิปโปรไฟล์" });
    revalidatePath("/performance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeUserPhoto(userId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("users:manage");
    return await clearUserPhoto({ id: userId }, email);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeMyPhoto(): Promise<ActionResult> {
  try {
    const { email } = await requireAuth();
    if (!email) return { ok: false, error: "ไม่พบบัญชีผู้ใช้" };
    return await clearUserPhoto({ email }, email);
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

    const { email } = await requireCap("asset:create");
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
    const mv = await prisma.assetMovement.findUnique({ where: { id: movementId }, select: { asset: { select: { assetId: true } } } });
    await logAudit({ entity: "asset_movement", entityId: movementId, entityRef: mv?.asset.assetId, action: "update", byEmail: email, summary: `แนบไฟล์: ${file.name.slice(0, 120)}` });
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
    const { email } = await requireCap("asset:create");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `repairs/${repairTicketId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.repairAttachment.create({
      data: { repairTicketId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, kind: kind ?? null, uploadedByEmail: email },
    });
    const ticket = await prisma.repairTicket.findUnique({ where: { id: repairTicketId }, select: { ticketNo: true } });
    await logAudit({ entity: "repair", entityId: repairTicketId, entityRef: ticket?.ticketNo, action: "update", byEmail: email, summary: `แนบไฟล์: ${file.name.slice(0, 120)}` });
    revalidatePath("/repairs");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeRepairAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const att = await prisma.repairAttachment.findUniqueOrThrow({ where: { id }, include: { ticket: { select: { ticketNo: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.repairAttachment.delete({ where: { id } });
    await logAudit({ entity: "repair", entityId: att.repairTicketId, entityRef: att.ticket.ticketNo, action: "update", byEmail: email, summary: `ลบไฟล์แนบ: ${att.fileName ?? ""}`.trim() });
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
    const { email } = await requireCap("repair:create");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `maintenance/${visitId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.maintenanceAttachment.create({
      data: { visitId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, kind: kind ?? null, uploadedByEmail: email },
    });
    const visit = await prisma.maintenanceVisit.findUnique({ where: { id: visitId }, select: { visitNo: true } });
    await logAudit({ entity: "maintenance_visit", entityId: visitId, entityRef: visit?.visitNo, action: "update", byEmail: email, summary: `แนบไฟล์: ${file.name.slice(0, 120)}` });
    revalidatePath("/maintenance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeMaintenanceAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("repair:update");
    const att = await prisma.maintenanceAttachment.findUniqueOrThrow({ where: { id }, include: { visit: { select: { visitNo: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.maintenanceAttachment.delete({ where: { id } });
    await logAudit({ entity: "maintenance_visit", entityId: att.visitId, entityRef: att.visit.visitNo, action: "update", byEmail: email, summary: `ลบไฟล์แนบ: ${att.fileName ?? ""}`.trim() });
    revalidatePath("/maintenance");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แนบรูปสภาพเครื่องตอนส่งมอบ/รับคืน — แยก phase เพื่อเทียบก่อน/หลังได้ */
export async function uploadLoanAttachment(
  loanId: number,
  formData: FormData,
  phase: "handover" | "returned"
): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("asset:create");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `loans/${loanId}/${phase}-${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.assetLoanAttachment.create({
      data: { loanId, phase, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
    });
    const loan = await prisma.assetLoan.findUnique({ where: { id: loanId }, select: { loanNo: true } });
    await logAudit({ entity: "loan", entityId: loanId, entityRef: loan?.loanNo, action: "update", byEmail: email, summary: `แนบไฟล์ (${phase === "handover" ? "ส่งมอบ" : "รับคืน"}): ${file.name.slice(0, 120)}` });
    revalidatePath("/loans");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeLoanAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const att = await prisma.assetLoanAttachment.findUniqueOrThrow({ where: { id }, include: { loan: { select: { loanNo: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.assetLoanAttachment.delete({ where: { id } });
    await logAudit({ entity: "loan", entityId: att.loanId, entityRef: att.loan.loanNo, action: "update", byEmail: email, summary: `ลบไฟล์แนบ: ${att.fileName ?? ""}`.trim() });
    revalidatePath("/loans");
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
    const { email } = await requireCap("contract:create");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `contracts/${contractId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.contractAttachment.create({
      data: { contractId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
    });
    const contract = await prisma.contract.findUnique({ where: { id: contractId }, select: { contractNo: true } });
    await logAudit({ entity: "contract", entityId: contractId, entityRef: contract?.contractNo, action: "update", byEmail: email, summary: `แนบไฟล์: ${file.name.slice(0, 120)}` });
    // /contracts + /contracts/[contractNo] เป็น unstable_cache (60s) ตั้งแต่ 2569-09-23 —
    // revalidatePath อย่างเดียวไม่ล้าง Data Cache ให้ ต้อง updateTag คู่กันเสมอ ไม่งั้นหน้ารายการยัง
    // เห็นจำนวนไฟล์แนบเดิมค้างอยู่จนกว่าจะครบ 60 วิ
    revalidatePath("/vendors");
    revalidatePath("/contracts", "layout");
    updateTag(PAGE_CACHE_TAGS.contracts);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แนบหลักฐานให้มาตรการ CAPA (RCA) — รูป/PDF ≤10MB เหมือนไฟล์แนบสัญญา · path `rca/{เรื่อง}/{มาตรการ}/...` */
export async function uploadCapaAttachment(capaActionId: number, formData: FormData): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("rca:create");
    const action = await prisma.capaAction.findUnique({ where: { id: capaActionId }, select: { rcaCaseId: true, rcaCase: { select: { caseNo: true, status: true, deletedAt: true } } } });
    if (!action || action.rcaCase.deletedAt) return { ok: false, error: "ไม่พบมาตรการนี้" };
    if (action.rcaCase.status === "closed" || action.rcaCase.status === "cancelled") return { ok: false, error: "เรื่องนี้ปิดหรือยกเลิกแล้ว แนบไฟล์เพิ่มไม่ได้" };
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `rca/${action.rcaCaseId}/${capaActionId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.capaAttachment.create({
      data: { capaActionId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
    });
    await logAudit({ entity: "rca_case", entityId: action.rcaCaseId, entityRef: action.rcaCase.caseNo, action: "update", byEmail: email, summary: `แนบหลักฐานมาตรการ: ${file.name.slice(0, 120)}` });
    revalidatePath(`/rca/${action.rcaCase.caseNo}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeCapaAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("rca:update");
    const att = await prisma.capaAttachment.findUniqueOrThrow({ where: { id }, include: { action: { select: { rcaCaseId: true, rcaCase: { select: { caseNo: true, status: true } } } } } });
    if (att.action.rcaCase.status === "closed" || att.action.rcaCase.status === "cancelled") return { ok: false, error: "เรื่องนี้ปิดหรือยกเลิกแล้ว ลบไฟล์ไม่ได้" };
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.capaAttachment.delete({ where: { id } });
    await logAudit({ entity: "rca_case", entityId: att.action.rcaCaseId, entityRef: att.action.rcaCase.caseNo, action: "update", byEmail: email, summary: `ลบหลักฐานมาตรการ: ${att.fileName ?? ""}`.trim() });
    revalidatePath(`/rca/${att.action.rcaCase.caseNo}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * แนบไฟล์ใบเสนอราคา (เครื่องมือเปรียบเทียบราคา) — รูป/PDF ≤10MB · path `price-compare/{ใบ}/{ใบเสนอราคา}/...`
 * รูปย่อสูงสุด 2400px (ไม่ใช่ 1024px แบบไฟล์แนบทั่วไป — ใบเสนอราคาที่ถ่ายรูปต้องอ่านตัวเลขออกเมื่อซูม) PDF ผ่านตรง
 * ล็อกเมื่อเลือกผู้ชนะแล้ว: ตรวจแบบ compare-and-set ใน transaction เดียวกับที่สร้างแถว (ไม่ชนกับ selectPriceWinner)
 */
export async function uploadPriceQuoteAttachment(quoteId: number, formData: FormData): Promise<ActionResult> {
  try {
    const { email } = await requireCap("pricecompare:update");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const quote = await prisma.priceQuote.findUnique({
      where: { id: quoteId },
      select: { comparisonId: true, vendorName: true, comparison: { select: { compareNo: true, deletedAt: true, selectedQuoteId: true } } },
    });
    if (!quote || quote.comparison.deletedAt) return { ok: false, error: "ไม่พบใบเสนอราคานี้" };
    if (quote.comparison.selectedQuoteId != null) return { ok: false, error: "เลือกผู้ชนะแล้ว — ยกเลิกการเลือกก่อนจึงแนบไฟล์ได้" };
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `price-compare/${quote.comparisonId}/${quoteId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc", 2400);
    try {
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.priceComparison.updateMany({
          where: { id: quote.comparisonId, deletedAt: null, selectedQuoteId: null },
          data: { updatedAt: new Date() },
        });
        if (claimed.count === 0) throw new Error("เลือกผู้ชนะแล้ว — ยกเลิกการเลือกก่อนจึงแนบไฟล์ได้");
        await tx.priceQuoteAttachment.create({
          data: { quoteId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
        });
      });
    } catch (e) {
      await removeObjects([path]).catch(() => {}); // ล็อกไม่ผ่าน/บันทึกแถวไม่สำเร็จ → ไม่ทิ้งไฟล์กำพร้าใน storage
      throw e;
    }
    await logAudit({ entity: "price_quote", entityId: quoteId, entityRef: quote.comparison.compareNo, action: "update", byEmail: email, summary: `แนบไฟล์ใบเสนอราคา ${quote.vendorName}: ${file.name.slice(0, 120)}` });
    revalidatePath("/tools/price-compare");
    revalidatePath(`/tools/price-compare/${quote.comparison.compareNo}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removePriceQuoteAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("pricecompare:update");
    const att = await prisma.priceQuoteAttachment.findUnique({
      where: { id },
      select: { filePath: true, fileName: true, quoteId: true, quote: { select: { vendorName: true, comparisonId: true, comparison: { select: { compareNo: true } } } } },
    });
    if (!att) return { ok: false, error: "ไม่พบไฟล์แนบนี้" };
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.priceComparison.updateMany({
        where: { id: att.quote.comparisonId, deletedAt: null, selectedQuoteId: null },
        data: { updatedAt: new Date() },
      });
      if (claimed.count === 0) throw new Error("เลือกผู้ชนะแล้ว — ยกเลิกการเลือกก่อนจึงลบไฟล์ได้");
      await tx.priceQuoteAttachment.delete({ where: { id } });
    });
    await removeObjects([att.filePath]).catch(() => {}); // หลัง DB สำเร็จ — best-effort
    await logAudit({ entity: "price_quote", entityId: att.quoteId, entityRef: att.quote.comparison.compareNo, action: "update", byEmail: email, summary: `ลบไฟล์แนบใบเสนอราคา ${att.quote.vendorName}: ${att.fileName ?? ""}`.trim() });
    revalidatePath("/tools/price-compare");
    revalidatePath(`/tools/price-compare/${att.quote.comparison.compareNo}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeContractAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("contract:update");
    const att = await prisma.contractAttachment.findUniqueOrThrow({ where: { id }, include: { contract: { select: { contractNo: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.contractAttachment.delete({ where: { id } });
    await logAudit({ entity: "contract", entityId: att.contractId, entityRef: att.contract.contractNo, action: "update", byEmail: email, summary: `ลบไฟล์แนบ: ${att.fileName ?? ""}`.trim() });
    revalidatePath("/vendors");
    revalidatePath("/contracts", "layout");
    updateTag(PAGE_CACHE_TAGS.contracts);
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
    const { email } = await requireCap("kb:create");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `kb/${kbArticleId}/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.kbAttachment.create({
      data: { kbArticleId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, kind: kind ?? null },
    });
    const article = await prisma.kbArticle.findUnique({ where: { id: kbArticleId }, select: { articleCode: true } });
    await logAudit({ entity: "kb_article", entityId: kbArticleId, entityRef: article?.articleCode, action: "update", byEmail: email, summary: `แนบไฟล์: ${file.name.slice(0, 120)}` });
    revalidatePath("/kb");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeKbAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("kb:update");
    const att = await prisma.kbAttachment.findUniqueOrThrow({ where: { id }, include: { article: { select: { articleCode: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.kbAttachment.delete({ where: { id } });
    await logAudit({ entity: "kb_article", entityId: att.kbArticleId, entityRef: att.article.articleCode, action: "update", byEmail: email, summary: `ลบไฟล์แนบ: ${att.fileName ?? ""}`.trim() });
    revalidatePath("/kb");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeMovementAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const att = await prisma.movementAttachment.findUniqueOrThrow({ where: { id }, include: { movement: { select: { asset: { select: { assetId: true } } } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.movementAttachment.delete({ where: { id } });
    await logAudit({ entity: "asset_movement", entityId: att.movementId, entityRef: att.movement.asset.assetId, action: "update", byEmail: email, summary: `ลบไฟล์แนบ: ${att.fileName ?? ""}`.trim() });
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
    const { email } = await requireCap("asset:create");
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
    const owner = await prisma.asset.findUnique({ where: { id: assetId }, select: { assetId: true } });
    await logAudit({ entity: "asset", entityId: assetId, entityRef: owner?.assetId, action: "update", byEmail: email, summary: `แนบเอกสาร ${file.name.slice(0, 120)}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeAssetAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const att = await prisma.assetAttachment.findUniqueOrThrow({ where: { id }, include: { asset: { select: { assetId: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.assetAttachment.delete({ where: { id } });
    await logAudit({ entity: "asset", entityId: att.assetId, entityRef: att.asset.assetId, action: "update", byEmail: email, summary: `ลบเอกสารแนบ ${(att.fileName ?? "ไฟล์ไม่มีชื่อ").slice(0, 120)}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── ลายเซ็นประจำตัว (โปรไฟล์) ─────────────────────────────────────────────────
// ต่างจาก uploadUserPhoto: แก้ "ของตัวเอง" เท่านั้น (requireAuth ธรรมดา ไม่ใช่ asset:write ซึ่งเป็น
// สิทธิ์แก้ "คนอื่น" ในหน้า /settings) และเป็นภาพที่ถูกดึงไปแปะเอกสารอนุมัติซ้ำได้หลายใบ — ไม่ผ่าน
// sharp/resize เหมือนรูปโปรไฟล์ เพราะ SignaturePad ส่ง PNG ขนาดคงที่มาให้แล้ว (ดู pdf-signature.tsx)
export async function saveMySignature(dataUrl: string): Promise<ActionResult> {
  try {
    const op = await requireAuth();
    if (!op.email) return { ok: false, error: "ไม่พบผู้ใช้งาน" };
    if (!dataUrl?.startsWith("data:image/png;base64,")) return { ok: false, error: "รูปแบบลายเซ็นไม่ถูกต้อง" };
    const user = await prisma.appUser.findUnique({ where: { email: op.email }, select: { id: true, signaturePath: true } });
    if (!user) return { ok: false, error: "ไม่พบบัญชีผู้ใช้งาน" };

    const buffer = Buffer.from(dataUrl.split(",")[1], "base64");
    const path = `users/${user.id}/signature-${Date.now()}.png`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
    if (error) return { ok: false, error: error.message };
    if (user.signaturePath) await removeObjects([user.signaturePath]).catch(() => {});

    await prisma.appUser.update({ where: { id: user.id }, data: { signaturePath: path } });
    await logAudit({ entity: "user", entityId: user.id, entityRef: op.email, action: "update", byEmail: op.email, summary: user.signaturePath ? "เปลี่ยนลายเซ็นประจำตัว" : "ตั้งลายเซ็นประจำตัว" });
    revalidatePath("/profile");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteMySignature(): Promise<ActionResult> {
  try {
    const op = await requireAuth();
    if (!op.email) return { ok: false, error: "ไม่พบผู้ใช้งาน" };
    const user = await prisma.appUser.findUnique({ where: { email: op.email }, select: { id: true, signaturePath: true } });
    if (!user) return { ok: false, error: "ไม่พบบัญชีผู้ใช้งาน" };
    if (user.signaturePath) await removeObjects([user.signaturePath]).catch(() => {});
    await prisma.appUser.update({ where: { id: user.id }, data: { signaturePath: null, showSignatureImage: false } });
    if (user.signaturePath) await logAudit({ entity: "user", entityId: user.id, entityRef: op.email, action: "update", byEmail: op.email, summary: "ลบลายเซ็นประจำตัว" });
    revalidatePath("/profile");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เปิด/ปิดการโชว์ภาพลายเซ็นบนเอกสารที่อนุมัติ — ปิดโดย default แม้ตั้งลายเซ็นไว้แล้ว
 *  (บล็อก "อนุมัติอิเล็กทรอนิกส์" ชื่อ/ตำแหน่ง/เวลา/QR ยังโชว์เสมอไม่ว่าค่านี้จะเป็นอะไร) */
export async function setShowSignatureImage(show: boolean): Promise<ActionResult> {
  try {
    const op = await requireAuth();
    if (!op.email) return { ok: false, error: "ไม่พบผู้ใช้งาน" };
    await prisma.appUser.update({ where: { email: op.email }, data: { showSignatureImage: show } });
    await logAudit({ entity: "user", entityRef: op.email, action: "update", byEmail: op.email, summary: show ? "เปิดการแสดงภาพลายเซ็นบนเอกสาร" : "ปิดการแสดงภาพลายเซ็นบนเอกสาร" });
    revalidatePath("/profile");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── ไฟล์แนบต่อรายการทะเบียนซอฟต์แวร์ (สแกนเอกสารอนุมัติเดิมที่ยังไม่มีในระบบ e-approval) ──────
export async function uploadSoftwareRegisterAttachment(entryId: number, formData: FormData): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("software:create");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `software-register/${entryId}/attachments/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.softwareRegisterAttachment.create({
      data: { entryId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
    });
    const entry = await prisma.softwareRegisterEntry.findUnique({ where: { id: entryId }, select: { registrationNo: true } });
    await logAudit({ entity: "software_register_entry", entityId: entryId, entityRef: entry?.registrationNo, action: "update", byEmail: email, summary: `แนบไฟล์: ${file.name.slice(0, 120)}` });
    revalidatePath("/software/register");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeSoftwareRegisterAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:update");
    const att = await prisma.softwareRegisterAttachment.findUniqueOrThrow({ where: { id }, include: { entry: { select: { registrationNo: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.softwareRegisterAttachment.delete({ where: { id } });
    await logAudit({ entity: "software_register_entry", entityId: att.entryId, entityRef: att.entry.registrationNo, action: "update", byEmail: email, summary: `ลบไฟล์แนบ: ${att.fileName ?? ""}`.trim() });
    revalidatePath("/software/register");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── ไฟล์แนบโครงการงบประมาณ (mirror ไฟล์แนบทะเบียนซอฟต์แวร์ด้านบนเป๊ะ) ──────────────
export async function uploadBudgetProjectAttachment(projectId: number, formData: FormData): Promise<ActionResult> {
  try {
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!DOC_TYPES.includes(file.type)) return { ok: false, error: "รองรับรูปภาพหรือ PDF เท่านั้น" };
    if (file.size > 10 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 10MB" };
    const { email } = await requireCap("budget:create");
    // ตรวจโครงการก่อนอัปโหลด — เดิมแนบไฟล์เข้าโครงการที่อยู่ในถังขยะได้ (และอัปโหลดไฟล์ไปก่อนแล้วค่อยหา)
    const project = await prisma.budgetProject.findUnique({ where: { id: projectId, deletedAt: null }, select: { name: true } });
    if (!project) return { ok: false, error: "ไม่พบโครงการ" };
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `budget-projects/${projectId}/attachments/${Date.now()}-${safeName}`;
    await uploadObject(path, file, "doc");
    await prisma.budgetProjectAttachment.create({
      data: { projectId, filePath: path, fileName: file.name.slice(0, 200), contentType: file.type || null, uploadedByEmail: email },
    });
    await logAudit({ entity: "budget_project", entityId: projectId, action: "update", byEmail: email, summary: `แนบไฟล์ในโครงการ "${project?.name ?? projectId}": ${file.name.slice(0, 120)}` });
    revalidatePath("/budget/projects");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeBudgetProjectAttachment(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("budget:update");
    const att = await prisma.budgetProjectAttachment.findUniqueOrThrow({ where: { id }, include: { project: { select: { name: true } } } });
    await removeObjects([att.filePath]).catch(() => {});
    await prisma.budgetProjectAttachment.delete({ where: { id } });
    await logAudit({ entity: "budget_project", entityId: att.projectId, action: "update", byEmail: email, summary: `ลบไฟล์แนบในโครงการ "${att.project.name}": ${att.fileName ?? ""}`.trim() });
    revalidatePath("/budget/projects");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
