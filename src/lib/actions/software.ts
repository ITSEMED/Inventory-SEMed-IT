"use server";

import { revalidatePath, updateTag } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { encrypt, decrypt } from "@/lib/crypto";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { compressImage } from "@/lib/image-upload";
import { parseDateInput } from "@/lib/utils";
import { LOOKUP_TAGS } from "@/lib/lookups";

type ActionResult = { ok: boolean; error?: string; id?: number };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]; // ไม่รับ SVG — เป็นเอกสารที่มีสคริปต์ฝังได้ เปิดตรงจาก Storage แล้วรันได้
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
  /** ผูกกับอุปกรณ์เครื่องเดียว (Asset.id) — สำหรับลิขสิทธิ์แบบ per-device เช่น dongle เฉพาะเครื่อง
   *  ไม่มีผลต่อการนับ seat (ดู lib/software/seat-usage.ts) เป็นแค่บันทึกอ้างอิง */
  assignedAsset?: number | null;
  purchaseDate?: string | null; // ISO — วันที่ซื้อครั้งแรก
  expiryDate?: string | null;   // ISO
  purchasePrice?: number | null; // ยอดรวม (fallback ถ้าไม่กรอกราคา/seat)
  pricePerSeat?: number | null;
  seatSource?: string | null;    // null=กรอกเอง | "edr" | "m365_basic" | "m365_standard"
  parentLicenseId?: number | null; // แผนแม่ (ถ้าเป็นแผนย่อยของซับสคริปชันเดียวกัน) — null = เป็นแม่ตัวเอง
  billingCycle?: string | null;  // null=ยังไม่ระบุ | "perpetual" | "annual" | "monthly"
  /** ราคาที่กรอกรวม VAT แล้ว */
  priceIncludesVat?: boolean;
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
    totalSeats: seats,
    vendorName: input.vendorName?.trim() || null,
    vendorContact: input.vendorContact?.trim() || null,
    departmentId: input.departmentId ?? null,
    assignedAsset: input.assignedAsset ?? null,
    purchaseDate: input.purchaseDate ? parseDateInput(input.purchaseDate) : null,
    expiryDate: input.expiryDate ? parseDateInput(input.expiryDate) : null,
    purchasePrice: total,
    pricePerSeat: perSeat,
    seatSource: input.seatSource?.trim() || null,
    parentLicenseId: input.parentLicenseId ?? null,
    billingCycle: input.billingCycle?.trim() || null,
    priceIncludesVat: input.priceIncludesVat ?? false,
    notes: input.notes?.trim() || null,
  };
}

// CLAUDE.md ระบุ license key เป็น sensitive field ต้องเข้ารหัส — เดิมเก็บ plaintext ตรงๆ ทั้งที่
// ระบบมี pattern เข้ารหัสถูกต้องอยู่แล้ว (LicenseKey.keyEnc ในคลังคีย์) encrypt() เป็น idempotent
// จึงเปิดใช้ได้ทันทีไม่ต้อง backfill — client ส่ง licenseKey: undefined แปลว่า "ไม่แก้ไข" (ฟอร์มแก้ไข
// เว้นว่างช่องนี้ไว้เสมอ ไม่โชว์ ciphertext กลับมาให้ผู้ใช้เห็น) ต่างจาก "" ที่แปลว่าล้างค่าทิ้งจริง
function licenseKeyPatch(input: SoftwareInput): { licenseKey?: string | null } {
  if (input.licenseKey === undefined) return {};
  return { licenseKey: input.licenseKey?.trim() ? encrypt(input.licenseKey.trim()) : null };
}

/** กันวนเป็นวงหรือลึกเกิน 1 ชั้น — แผนย่อยต้องชี้ไปที่ลิขสิทธิ์ที่เป็น "แม่" อยู่แล้วเท่านั้น
 * (ไม่มีแม่ของตัวเอง) และห้ามชี้กลับมาที่ตัวเอง โมเดลนี้ตั้งใจให้ลึกแค่ชั้นเดียว (แม่-ลูก) พอ */
async function validateParentLicense(selfId: number | null, parentLicenseId: number | null | undefined): Promise<string | null> {
  if (parentLicenseId == null) return null;
  if (parentLicenseId === selfId) return "ตั้งเป็นแผนย่อยของตัวเองไม่ได้";
  const parent = await prisma.softwareLicense.findUnique({ where: { id: parentLicenseId }, select: { parentLicenseId: true, deletedAt: true } });
  if (!parent || parent.deletedAt) return "ไม่พบลิขสิทธิ์แม่ที่เลือก";
  if (parent.parentLicenseId != null) return "ลิขสิทธิ์ที่เลือกเป็นแผนย่อยอยู่แล้ว เลือกแผนแม่ของมันแทน";
  return null;
}

export async function createSoftware(input: SoftwareInput): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:create");
    if (!input.softwareName?.trim()) return { ok: false, error: "กรุณาระบุชื่อซอฟต์แวร์" };
    const parentErr = await validateParentLicense(null, input.parentLicenseId);
    if (parentErr) return { ok: false, error: parentErr };
    const dup = await prisma.softwareLicense.findFirst({
      where: {
        deletedAt: null,
        softwareName: { equals: input.softwareName.trim(), mode: "insensitive" },
        version: input.version?.trim() || null,
      },
      select: { id: true },
    });
    if (dup) return { ok: false, error: `มีซอฟต์แวร์ "${input.softwareName.trim()}"${input.version ? ` เวอร์ชัน ${input.version}` : ""} อยู่แล้ว — แก้ไขรายการเดิมแทน` };
    const lic = await prisma.softwareLicense.create({ data: { ...toData(input), ...licenseKeyPatch(input) } });
    await logAudit({ action: "create", entity: "software", entityId: lic.id, entityRef: lic.softwareName ?? `#${lic.id}`, summary: `เพิ่มซอฟต์แวร์ ${lic.softwareName ?? ""}`, byEmail: email });
    revalidatePath("/software");
    updateTag(LOOKUP_TAGS.softwarePublishers);
    return { ok: true, id: lic.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateSoftware(id: number, input: SoftwareInput): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:update");
    if (!input.softwareName?.trim()) return { ok: false, error: "กรุณาระบุชื่อซอฟต์แวร์" };
    const parentErr = await validateParentLicense(id, input.parentLicenseId);
    if (parentErr) return { ok: false, error: parentErr };
    // ถ้าตัวเองมีลูกอยู่แล้ว ห้ามตั้งตัวเองเป็นแผนย่อยของใครอีก (กันวนเป็นวง/ลึกเกิน 1 ชั้น)
    if (input.parentLicenseId != null) {
      const ownChild = await prisma.softwareLicense.findFirst({ where: { parentLicenseId: id, deletedAt: null }, select: { id: true } });
      if (ownChild) return { ok: false, error: "ลิขสิทธิ์นี้มีแผนย่อยของตัวเองอยู่แล้ว ตั้งเป็นแผนย่อยของอันอื่นไม่ได้" };
    }
    const lic = await prisma.softwareLicense.update({ where: { id }, data: { ...toData(input), ...licenseKeyPatch(input) } });
    await logAudit({ action: "update", entity: "software", entityId: lic.id, entityRef: lic.softwareName ?? `#${lic.id}`, summary: `แก้ไขซอฟต์แวร์ ${lic.softwareName ?? ""}`, byEmail: email });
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
    const { email } = await requireCap("software:update");
    const lic = await prisma.softwareLicense.update({
      where: { id },
      data: { cancelledAt: cancelled ? new Date() : null },
      select: { softwareName: true },
    });
    await logAudit({ action: "update", entity: "software", entityId: id, entityRef: lic.softwareName ?? `#${id}`, summary: `${cancelled ? "ยกเลิกการใช้งาน" : "เปิดใช้งานอีกครั้ง"} ${lic.softwareName ?? ""}`, byEmail: email });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteSoftware(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:delete");
    const lic = await prisma.softwareLicense.findUnique({ where: { id }, select: { softwareName: true } });
    // soft-delete: ซ่อน (กู้คืนได้จากถังขยะ) — คงโลโก้ไว้เผื่อกู้
    await prisma.softwareLicense.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ action: "delete", entity: "software", entityId: id, entityRef: lic?.softwareName ?? `#${id}`, summary: `ลบซอฟต์แวร์ ${lic?.softwareName ?? ""} (ถังขยะ)`, byEmail: email });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** อัปโหลดโลโก้ซอฟต์แวร์ — เก็บ path ใน logoUrl */
export async function uploadSoftwareLogo(id: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("software:create");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/SVG)" };
    if (file.size > 2 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 2MB" };

    const { buffer, contentType } = await compressImage(file);
    const ext = contentType === "image/webp" ? "webp" : (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `software/${id}/logo-${Date.now()}.${ext}`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, {
      contentType, upsert: true,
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

/** เปิดดู license key ของ SoftwareLicense (ต่างจาก LicenseKey pool) — gate ด้วย secret:reveal + audit เหมือน revealSecret ของ Asset */
export async function revealSoftwareLicenseKey(id: number): Promise<{ ok: boolean; value?: string | null; error?: string }> {
  try {
    const { email } = await requireCap("secret:reveal");
    const lic = await prisma.softwareLicense.findUnique({ where: { id }, select: { licenseKey: true, softwareName: true } });
    if (!lic) return { ok: false, error: "ไม่พบข้อมูล" };
    await logAudit({ entity: "software", entityId: id, action: "view", summary: `เปิดดู license key: ${lic.softwareName ?? ""}`, byEmail: email });
    return { ok: true, value: decrypt(lic.licenseKey) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeSoftwareLogo(id: number): Promise<ActionResult> {
  try {
    await requireCap("software:update");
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

/* ── ที่นั่งที่บันทึกมือ (LicenseManualSeat) ────────────────────────────────────
 * สำหรับ seat ที่ไม่ใช่พนักงานและไม่ใช่เครื่องคอม — เช่น mailbox ส่วนกลางของแผนกใน M365
 * (hr@ / purchase@ / xray@ ...) ซึ่งกิน license จริงแต่ไม่มีวันเป็นแถวใน Employee/Asset
 * รายการพวกนี้ถูก "บวกเพิ่ม" จากที่ seatSource นับได้ ดู lib/software/seat-usage.ts
 */

export async function addLicenseManualSeat(licenseId: number, label: string, note?: string | null): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:create");
    const clean = label.trim();
    if (!clean) return { ok: false, error: "กรุณาระบุชื่อหรืออีเมลที่ถือ seat นี้" };
    const lic = await prisma.softwareLicense.findUnique({ where: { id: licenseId }, select: { softwareName: true, deletedAt: true } });
    if (!lic || lic.deletedAt) return { ok: false, error: "ไม่พบลิขสิทธิ์" };
    // unique [licenseId, label] กันซ้ำที่ระดับ DB อยู่แล้ว — เช็คก่อนเพื่อคืนข้อความไทยแทน P2002
    const dup = await prisma.licenseManualSeat.findFirst({ where: { licenseId, label: clean }, select: { id: true } });
    if (dup) return { ok: false, error: `"${clean}" ถูกบันทึกไว้ในลิขสิทธิ์นี้แล้ว` };

    const row = await prisma.licenseManualSeat.create({ data: { licenseId, label: clean, note: note?.trim() || null } });
    await logAudit({ entity: "software", entityId: licenseId, action: "update", entityRef: lic.softwareName ?? `#${licenseId}`, summary: `เพิ่มที่นั่งที่บันทึกมือ: ${clean}`, byEmail: email });
    revalidatePath("/software");
    revalidatePath(`/software/${licenseId}`);
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/* ── แพ็กเกจเสริม (SoftwareLicenseAddon) ─────────────────────────────────────
 * ซื้อเพิ่มจากแพ็กหลัก เช่น PEAK "เพิ่มผู้ใช้งาน 10 คน" — ชนิด seats บวกที่นั่งเข้าแผนที่ผูก ใช้ร่วมกัน
 * สูตรที่นั่ง/ราคาอยู่ที่ lib/software/addons.pure.ts · ลบจริง (ไม่มีถังขยะ) audit ไว้ที่ entity software ของแผนที่ผูก
 */

export type AddonInput = {
  name: string;
  kind: string;            // "seats" | "other"
  quantity?: number | null;
  unit?: string | null;
  billingCycle: string;    // "free" | "once" | "annual" | "monthly"
  priceMode: string;       // "flat" | "unit"
  price?: number | null;
  priceIncludesVat?: boolean;
  startDate?: string | null;  // ISO
  followMainExpiry: boolean;
  expiryDate?: string | null; // ISO — ใช้เมื่อ followMainExpiry = false
  notes?: string | null;
};

/** ตรวจและแปลงเป็นข้อมูลที่บันทึก — คืนข้อความผิดพลาดภาษาไทยถ้าไม่ผ่าน (ฟอร์มเปิดปุ่มไว้เสมอ ด่านจริงอยู่ที่นี่) */
function addonData(input: AddonInput): { error: string } | { data: Omit<Prisma.SoftwareLicenseAddonUncheckedCreateInput, "licenseId"> } {
  const name = input.name?.trim();
  if (!name) return { error: "กรุณาระบุชื่อแพ็กเสริม" };
  if (input.kind !== "seats" && input.kind !== "other") return { error: "เลือกว่าแพ็กนี้เพิ่มอะไร" };
  if (!["free", "once", "annual", "monthly"].includes(input.billingCycle)) return { error: "เลือกรอบการจ่าย" };
  const qty = input.quantity ?? null;
  if (qty != null && (!Number.isInteger(qty) || qty < 1)) return { error: "จำนวนต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป" };
  if (input.kind === "seats" && qty == null) return { error: "กรุณาระบุจำนวนที่นั่งที่เพิ่ม" };
  const priceMode = input.priceMode === "unit" ? "unit" : "flat";
  const free = input.billingCycle === "free";
  const price = free ? null : input.price ?? null;
  if (!free && (price == null || !(price >= 0))) return { error: "กรุณาระบุราคา" };
  if (!free && priceMode === "unit" && qty == null) return { error: "คิดราคาต่อหน่วยต้องระบุจำนวน" };
  if (!input.followMainExpiry && !input.expiryDate) return { error: "กรุณาระบุวันหมดอายุของแพ็กเสริม" };
  return {
    data: {
      name,
      kind: input.kind,
      quantity: qty,
      unit: input.kind === "other" ? input.unit?.trim() || null : null,
      billingCycle: input.billingCycle,
      priceMode,
      price,
      priceIncludesVat: !free && (input.priceIncludesVat ?? false),
      startDate: input.startDate ? parseDateInput(input.startDate) : null,
      followMainExpiry: input.followMainExpiry,
      expiryDate: !input.followMainExpiry && input.expiryDate ? parseDateInput(input.expiryDate) : null,
      notes: input.notes?.trim() || null,
    },
  };
}

export async function createLicenseAddon(licenseId: number, input: AddonInput): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:create");
    const lic = await prisma.softwareLicense.findUnique({ where: { id: licenseId }, select: { softwareName: true, deletedAt: true, parentLicenseId: true } });
    if (!lic || lic.deletedAt) return { ok: false, error: "ไม่พบลิขสิทธิ์" };
    const r = addonData(input);
    if ("error" in r) return { ok: false, error: r.error };
    const row = await prisma.softwareLicenseAddon.create({ data: { ...r.data, licenseId } });
    await logAudit({ entity: "software", entityId: licenseId, action: "update", entityRef: lic.softwareName ?? `#${licenseId}`, summary: `เพิ่มแพ็กเกจเสริม: ${row.name}`, byEmail: email });
    revalidatePath("/software");
    revalidatePath(`/software/${lic.parentLicenseId ?? licenseId}`);
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateLicenseAddon(id: number, input: AddonInput): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:update");
    const prev = await prisma.softwareLicenseAddon.findUnique({ where: { id }, select: { licenseId: true, license: { select: { softwareName: true, parentLicenseId: true } } } });
    if (!prev) return { ok: false, error: "ไม่พบแพ็กเสริม" };
    const r = addonData(input);
    if ("error" in r) return { ok: false, error: r.error };
    const row = await prisma.softwareLicenseAddon.update({ where: { id }, data: r.data });
    await logAudit({ entity: "software", entityId: prev.licenseId, action: "update", entityRef: prev.license.softwareName ?? `#${prev.licenseId}`, summary: `แก้ไขแพ็กเกจเสริม: ${row.name}`, byEmail: email });
    revalidatePath("/software");
    revalidatePath(`/software/${prev.license.parentLicenseId ?? prev.licenseId}`);
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteLicenseAddon(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:delete");
    const row = await prisma.softwareLicenseAddon.findUnique({ where: { id }, select: { name: true, licenseId: true, license: { select: { softwareName: true, parentLicenseId: true } } } });
    if (!row) return { ok: false, error: "ไม่พบแพ็กเสริม" };
    await prisma.softwareLicenseAddon.delete({ where: { id } });
    await logAudit({ entity: "software", entityId: row.licenseId, action: "update", entityRef: row.license.softwareName ?? `#${row.licenseId}`, summary: `ลบแพ็กเกจเสริม: ${row.name}`, byEmail: email });
    revalidatePath("/software");
    revalidatePath(`/software/${row.license.parentLicenseId ?? row.licenseId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteLicenseManualSeat(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("software:delete");
    const row = await prisma.licenseManualSeat.findUnique({ where: { id }, select: { licenseId: true, label: true, license: { select: { softwareName: true } } } });
    if (!row) return { ok: false, error: "ไม่พบรายการ" };
    await prisma.licenseManualSeat.delete({ where: { id } });
    await logAudit({ entity: "software", entityId: row.licenseId, action: "update", entityRef: row.license.softwareName ?? `#${row.licenseId}`, summary: `ลบที่นั่งที่บันทึกมือ: ${row.label}`, byEmail: email });
    revalidatePath("/software");
    revalidatePath(`/software/${row.licenseId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
