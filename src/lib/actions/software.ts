"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { parseDateInput } from "@/lib/utils";
import { LOOKUP_TAGS } from "@/lib/lookups";

type ActionResult = { ok: boolean; error?: string; id?: number };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
const MB = 1024 * 1024;

export type SoftwareInput = {
  softwareName: string;
  publisher?: string | null;
  version?: string | null;
  licenseType?: string | null;
  licenseKey?: string | null;
  totalSeats?: number | null;
  vendorName?: string | null;
  vendorContact?: string | null;
  departmentId?: number | null;
  purchaseDate?: string | null; // ISO — วันที่ซื้อครั้งแรก
  expiryDate?: string | null;   // ISO
  purchasePrice?: number | null; // ยอดรวม (fallback ถ้าไม่กรอกราคา/seat)
  pricePerSeat?: number | null;
  seatSource?: string | null;    // null=กรอกเอง | "edr" | "m365_basic" | "m365_standard"
  billingCycle?: string | null;  // null=ยังไม่ระบุ | "perpetual" | "annual" | "monthly"
  notes?: string | null;
};

function toData(input: SoftwareInput) {
  const perSeat = input.pricePerSeat ?? null;
  const seats = input.totalSeats ?? null;
  // กรอกราคา/seat → ยอดรวมคำนวณให้อัตโนมัติ; ไม่งั้นใช้ยอดรวมที่ส่งมา
  const total = perSeat != null && seats != null ? perSeat * seats : (input.purchasePrice ?? null);
  return {
    softwareName: input.softwareName.trim() || null,
    publisher: input.publisher?.trim() || null,
    version: input.version?.trim() || null,
    licenseType: input.licenseType?.trim() || null,
    licenseKey: input.licenseKey?.trim() || null,
    totalSeats: seats,
    vendorName: input.vendorName?.trim() || null,
    vendorContact: input.vendorContact?.trim() || null,
    departmentId: input.departmentId ?? null,
    purchaseDate: input.purchaseDate ? parseDateInput(input.purchaseDate) : null,
    expiryDate: input.expiryDate ? parseDateInput(input.expiryDate) : null,
    purchasePrice: total,
    pricePerSeat: perSeat,
    seatSource: input.seatSource?.trim() || null,
    billingCycle: input.billingCycle?.trim() || null,
    notes: input.notes?.trim() || null,
  };
}

export async function createSoftware(input: SoftwareInput): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    if (!input.softwareName?.trim()) return { ok: false, error: "กรุณาระบุชื่อซอฟต์แวร์" };
    const lic = await prisma.softwareLicense.create({ data: toData(input) });
    await logAudit({ action: "create", entity: "software", entityRef: lic.softwareName ?? `#${lic.id}`, summary: `เพิ่มซอฟต์แวร์ ${lic.softwareName ?? ""}` });
    revalidatePath("/software");
    updateTag(LOOKUP_TAGS.softwarePublishers);
    return { ok: true, id: lic.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateSoftware(id: number, input: SoftwareInput): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    if (!input.softwareName?.trim()) return { ok: false, error: "กรุณาระบุชื่อซอฟต์แวร์" };
    const lic = await prisma.softwareLicense.update({ where: { id }, data: toData(input) });
    await logAudit({ action: "update", entity: "software", entityRef: lic.softwareName ?? `#${lic.id}`, summary: `แก้ไขซอฟต์แวร์ ${lic.softwareName ?? ""}` });
    revalidatePath("/software");
    updateTag(LOOKUP_TAGS.softwarePublishers);
    return { ok: true, id: lic.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ยกเลิก/เปิดใช้งานลิขสิทธิ์ (ยังอยู่ในรายการ ต่างจากลบ) */
export async function setSoftwareCancelled(id: number, cancelled: boolean): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    const lic = await prisma.softwareLicense.update({
      where: { id },
      data: { cancelledAt: cancelled ? new Date() : null },
      select: { softwareName: true },
    });
    await logAudit({ action: "update", entity: "software", entityRef: lic.softwareName ?? `#${id}`, summary: `${cancelled ? "ยกเลิกการใช้งาน" : "เปิดใช้งานอีกครั้ง"} ${lic.softwareName ?? ""}` });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteSoftware(id: number): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    const lic = await prisma.softwareLicense.findUnique({ where: { id }, select: { softwareName: true } });
    // soft-delete: ซ่อน (กู้คืนได้จากถังขยะ) — คงโลโก้ไว้เผื่อกู้
    await prisma.softwareLicense.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ action: "delete", entity: "software", entityRef: lic?.softwareName ?? `#${id}`, summary: `ลบซอฟต์แวร์ ${lic?.softwareName ?? ""} (ถังขยะ)` });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** อัปโหลดโลโก้ซอฟต์แวร์ — เก็บ path ใน logoUrl */
export async function uploadSoftwareLogo(id: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/SVG)" };
    if (file.size > 2 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 2MB" };

    const ext = (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `software/${id}/logo-${Date.now()}.${ext}`;
    const admin = createAdminClient();
    const buffer = Buffer.from(await file.arrayBuffer());
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType: file.type || "image/png", upsert: true,
    });
    if (error) throw new Error(error.message);

    const prev = await prisma.softwareLicense.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl && prev.logoUrl !== path) await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    await prisma.softwareLicense.update({ where: { id }, data: { logoUrl: path } });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeSoftwareLogo(id: number): Promise<ActionResult> {
  try {
    await requireCap("software:write");
    const prev = await prisma.softwareLicense.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl) {
      const admin = createAdminClient();
      await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    }
    await prisma.softwareLicense.update({ where: { id }, data: { logoUrl: null } });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
