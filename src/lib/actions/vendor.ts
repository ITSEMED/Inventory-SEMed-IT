"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { VENDOR_STATUS_LABEL, isVendorStatus, type VendorStatus } from "@/lib/vendor-status";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { compressImage } from "@/lib/image-upload";
import { normalizeVendorName } from "@/lib/vendor-name";

type ActionResult = { ok: boolean; error?: string; id?: number };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
const MB = 1024 * 1024;

/**
 * ลบไฟล์โลโก้ออกจาก storage แบบ best-effort — เรียกหลังแถวในฐานข้อมูลถูกลบ/เปลี่ยนสำเร็จแล้วเท่านั้น
 * (ลบไฟล์ก่อนแล้ว DB พัง = ร้านยังอยู่แต่รูปหายถาวร · ลบ DB ก่อนแล้วไฟล์พัง = แค่ไฟล์กำพร้าหนึ่งไฟล์)
 */
async function removeLogoFile(path: string | null | undefined) {
  if (!path) return;
  await createAdminClient().storage.from(MEDIA_BUCKET).remove([path]).catch(() => {});
}

/**
 * ทุกความสัมพันธ์ที่ชี้มาที่ Vendor — **แหล่งความจริงเดียว** ของทั้งการนับ (vendorUsage),
 * การกันลบ (deleteVendor) และการย้ายตอนรวมร้าน (mergeVendors)
 *
 * ทำไมต้องรวมไว้ที่เดียว: ของเดิมนับ/ย้ายแค่ 5 จาก 9 ความสัมพันธ์ → รวมหรือลบร้านทีไร
 * สัญญา/งาน PM/ประวัติซื้อเข้าคลัง/ประวัติเปลี่ยนหมึก ของร้านต้นทางกลายเป็นกำพร้าเงียบ ๆ
 * (FK เป็น optional → SetNull) หน้า /vendors ถึงต้องมีการ์ด "สัญญาที่ไม่ได้ผูกผู้ขาย" คอยเก็บตก
 * เพิ่มความสัมพันธ์ใหม่เมื่อไหร่ ให้เพิ่มที่ลิสต์นี้ที่เดียว แล้วทั้ง 3 ที่จะถูกต้องพร้อมกัน
 */
const VENDOR_RELATIONS = [
  { key: "assets", label: "อุปกรณ์", model: "asset" },
  { key: "repairTickets", label: "ใบซ่อม", model: "repairTicket" },
  { key: "assetComponents", label: "ชิ้นส่วน", model: "assetComponent" },
  { key: "upsBatteryReplacements", label: "แบต UPS", model: "upsBatteryReplacement" },
  { key: "printerTonerReplacements", label: "หมึกพิมพ์", model: "printerTonerReplacement" },
  { key: "budgetExpenses", label: "รายจ่าย", model: "expense" },
  { key: "stockTransactions", label: "รายการคลัง", model: "stockTransaction" },
  { key: "contracts", label: "สัญญา", model: "contract" },
  { key: "maintenanceVisits", label: "งาน PM", model: "maintenanceVisit" },
  { key: "procurementRequests", label: "คำขอจัดซื้อ", model: "procurementRequest" },
  // เพิ่ม 2569-09-23 — Vendor มี 12 back-relation แต่ลิสต์นี้เดิมมีแค่ 10 ตัว SystemIncident หลุดไป
  // ทำให้ลบ/รวมร้านที่ผูกเหตุขัดข้องอยู่ผ่านไปได้เงียบๆ (FK เป็น onDelete:SetNull) กลายเป็นกำพร้า
  { key: "systemIncidents", label: "เหตุขัดข้อง", model: "systemIncident" },
] as const;

type RelationKey = (typeof VENDOR_RELATIONS)[number]["key"];

/** delegate ของ Prisma ที่มี count/updateMany — พอสำหรับงานนับและย้าย FK แบบวนลิสต์ */
type CountableDelegate = {
  count: (args: { where: { vendorId: number } }) => Promise<number>;
  updateMany: (args: { where: { vendorId: number }; data: Record<string, unknown> }) => Promise<{ count: number }>;
};
function delegateFor(model: string): CountableDelegate {
  return (prisma as unknown as Record<string, CountableDelegate>)[model];
}

/**
 * ผู้จำหน่ายโผล่ในหลายหน้า — ต้อง revalidate ให้ครบ ไม่งั้น dropdown/รายชื่อค้างค่าเก่า
 * (ย้ายมาจาก masterdata.ts ตอนแยกไฟล์ — เพิ่ม /vendors และ /procurement)
 */
function revalidateVendors() {
  revalidatePath("/settings");
  updateTag(LOOKUP_TAGS.vendors);
  updateTag(LOOKUP_TAGS.vendorServiceTypes);
  revalidatePath("/assets", "layout"); // หน้ารายละเอียดอุปกรณ์ (BOM/UPS) ใช้รายชื่อนี้
  revalidatePath("/repairs");
  revalidatePath("/procurement");
  revalidatePath("/vendors", "layout"); // หน้ารายชื่อ/รายละเอียดผู้จำหน่าย
  updateTag(PAGE_CACHE_TAGS.vendors);
}

export async function listVendors() {
  await requireCap("masterdata:update");
  return prisma.vendor.findMany({ include: { _count: { select: { assets: true } } }, orderBy: { name: "asc" } });
}

/**
 * ร้านอื่นที่ชื่อ "เป็นร้านเดียวกัน" กับ name — เทียบด้วย normalizeVendorName (ตัดช่องว่าง/จุด/ขีด ไม่สนตัวพิมพ์)
 * เดิมเทียบแค่ `equals, mode: insensitive` ทำให้ "ABC Co." กับ "ABC Co" ผ่านทั้งคู่
 * Vendor.name ไม่ได้ตั้ง unique ใน schema (มีชื่อสะกดต่างกันนิดเดียวปนอยู่จริง) จึงต้องกันที่ชั้นนี้
 */
async function findSameNameVendor(name: string, excludeId?: number) {
  const key = normalizeVendorName(name);
  const all = await prisma.vendor.findMany({ select: { id: true, name: true } });
  return all.find((v) => v.id !== excludeId && normalizeVendorName(v.name) === key) ?? null;
}

export async function createVendor(input: {
  name: string; website?: string | null;
  serviceType?: string | null; taxId?: string | null; address?: string | null; remark?: string | null;
  /** ผู้ติดต่อหลัก — ชื่อเดิม `contact`/`phone` ยังรับอยู่ (caller เก่า) */
  contactName?: string | null; contactPhone?: string | null; contactEmail?: string | null;
  contact?: string | null; phone?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:create");
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อผู้ให้บริการ" };
    const dup = await findSameNameVendor(name);
    if (dup) return { ok: false, error: `มี “${dup.name}” อยู่แล้ว — ใช้ร้านเดิมแทนการสร้างซ้ำ` };

    const contactName = (input.contactName ?? input.contact)?.trim() || "";
    const contactPhone = (input.contactPhone ?? input.phone)?.trim() || "";
    const contactEmail = input.contactEmail?.trim() || "";
    // ความยาวตาม VendorContact ใน schema — เกินแล้ว Prisma โยน error ดิบขึ้น toast
    if (contactName.length > 100) return { ok: false, error: "ชื่อผู้ติดต่อยาวเกิน 100 ตัวอักษร" };
    if (contactPhone.length > 50) return { ok: false, error: "เบอร์โทรยาวเกิน 50 ตัวอักษร" };
    if (contactEmail.length > 150) return { ok: false, error: "อีเมลยาวเกิน 150 ตัวอักษร" };

    // ร้าน + ผู้ติดต่อหลักในธุรกรรมเดียว — เดิมสร้างแยก 2 คำสั่ง ถ้าตัวหลังพัง ร้านถูกสร้างไปแล้วแต่ตอบ
    // ok:false ผู้ใช้กดซ้ำก็เจอ "มีอยู่แล้ว"
    // Vendor.contact/phone/email เดิม @deprecated แล้ว — ไม่เขียนซ้ำอีก (VendorContact เป็นแหล่งเดียว)
    const row = await prisma.$transaction(async (tx) => {
      const v = await tx.vendor.create({
        data: {
          name,
          website: input.website?.trim() || null,
          serviceType: input.serviceType?.trim() || null,
          taxId: input.taxId?.trim() || null,
          address: input.address?.trim() || null,
          remark: input.remark?.trim() || null,
        },
      });
      // ข้อมูลติดต่อที่กรอกตอนสร้าง เก็บเป็นผู้ติดต่อหลักไปด้วย ไม่งั้นหน้าใหม่จะโชว์ว่าไม่มีผู้ติดต่อ
      if (contactName || contactPhone || contactEmail) {
        await tx.vendorContact.create({
          data: { vendorId: v.id, name: contactName || name, phone: contactPhone || null, email: contactEmail || null, isPrimary: true },
        });
      }
      return v;
    });
    await logAudit({ entity: "vendor", entityId: row.id, action: "create", byEmail: op.email, summary: `เพิ่มผู้ให้บริการ ${name}` });
    revalidateVendors();
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function renameVendor(input: {
  id: number; name: string;
  website?: string | null;
  rating?: number | null; taxId?: string | null; address?: string | null;
  serviceType?: string | null; remark?: string | null; status?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    if (!input.name.trim()) return { ok: false, error: "ต้องระบุชื่อผู้จำหน่าย" };
    if (input.rating != null && (input.rating < 1 || input.rating > 5)) return { ok: false, error: "คะแนนต้องอยู่ระหว่าง 1-5" };
    if (input.status != null && !isVendorStatus(input.status)) return { ok: false, error: "สถานะไม่ถูกต้อง" };
    const before = await prisma.vendor.findUnique({
      where: { id: input.id },
      select: { name: true, website: true, rating: true, taxId: true, address: true, serviceType: true, remark: true, status: true },
    });
    if (!before) return { ok: false, error: "ไม่พบผู้ให้บริการ" };
    // กันแก้ชื่อไปชนร้านอื่น — เช็คเฉพาะตอนชื่อเปลี่ยนจริงเท่านั้น เพราะการกดดาวให้คะแนนก็เรียกฟังก์ชันนี้
    // พร้อมชื่อเดิม (vendor-detail-view) ถ้าเช็คทุกครั้ง ร้านเก่าที่มีคู่ชื่อซ้ำอยู่แล้วจะให้คะแนนไม่ได้เลย
    if (input.name.trim() !== before.name) {
      const dup = await findSameNameVendor(input.name.trim(), input.id);
      if (dup) return { ok: false, error: `มี “${dup.name}” อยู่แล้ว — ถ้าเป็นร้านเดียวกันให้ใช้ “รวม” ที่หน้ารายชื่อแทน` };
    }
    // Vendor.contact/phone/email เดิม @deprecated แล้ว — ไม่เขียนอีก (VendorContact เป็นแหล่งเดียว)
    // signature ยังรับ input.contact/phone/email ได้อยู่ (caller เก่าที่ยังไม่อัปเดตจะไม่พัง) แค่ไม่เขียนลง DB
    await prisma.vendor.update({
      where: { id: input.id },
      data: {
        name: input.name.trim(),
        ...(input.website !== undefined ? { website: input.website?.trim() || null } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.taxId !== undefined ? { taxId: input.taxId?.trim() || null } : {}),
        ...(input.address !== undefined ? { address: input.address?.trim() || null } : {}),
        ...(input.serviceType !== undefined ? { serviceType: input.serviceType?.trim() || null } : {}),
        ...(input.remark !== undefined ? { remark: input.remark?.trim() || null } : {}),
        ...(input.status ? { status: input.status } : {}),
      },
    });
    // ประวัติการแก้ไขในหน้าร้านอ่านจาก audit log — เดิมฟังก์ชันนี้ไม่ลงเลย ช่องนั้นจึงว่างตลอด
    const diff = vendorFieldDiff(before, input);
    if (diff) await logAudit({ entity: "vendor", entityId: input.id, action: "update", byEmail: op.email, summary: diff });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

const VENDOR_FIELD_LABEL = {
  name: "ชื่อ", website: "เว็บไซต์", rating: "คะแนน", taxId: "เลขผู้เสียภาษี",
  address: "ที่อยู่", serviceType: "ประเภทบริการ", remark: "หมายเหตุ", status: "สถานะ",
} as const;
type VendorField = keyof typeof VENDOR_FIELD_LABEL;

/** สรุปฟิลด์ที่เปลี่ยนจริงเป็นข้อความไทย เช่น "คะแนน: 3→5 · ที่อยู่: แก้ไข" — ไม่เปลี่ยนเลย = null */
function vendorFieldDiff(
  before: Record<VendorField, string | number | null>,
  input: Partial<Record<VendorField, string | number | null>>,
): string | null {
  const parts: string[] = [];
  for (const key of Object.keys(VENDOR_FIELD_LABEL) as VendorField[]) {
    const raw = input[key];
    if (raw === undefined) continue;
    const next = typeof raw === "string" ? raw.trim() || null : raw;
    const prev = before[key] ?? null;
    if (prev === next) continue;
    const label = VENDOR_FIELD_LABEL[key];
    // ข้อความยาว (ที่อยู่/หมายเหตุ) ไม่ต้องใส่ค่าเต็มลง log
    if (key === "address" || key === "remark") parts.push(`${label}: แก้ไข`);
    else parts.push(`${label}: ${prev ?? "—"}→${next ?? "—"}`);
  }
  return parts.length ? parts.join(" · ") : null;
}

/** อัปโหลดโลโก้/ไอคอนร้านค้า — เก็บ path ใน logoUrl (mirror uploadSoftwareRegisterLogo) */
export async function uploadVendorLogo(id: number, formData: FormData): Promise<ActionResult> {
  try {
    await requireCap("masterdata:create");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { ok: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/SVG)" };
    if (file.size > 2 * MB) return { ok: false, error: "ไฟล์ต้องไม่เกิน 2MB" };

    const { buffer, contentType } = await compressImage(file);
    const ext = contentType === "image/webp" ? "webp" : (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `vendors/${id}/logo-${Date.now()}.${ext}`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType, upsert: true });
    if (error) throw new Error(error.message);

    const prev = await prisma.vendor.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl && prev.logoUrl !== path) await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    await prisma.vendor.update({ where: { id }, data: { logoUrl: path } });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function removeVendorLogo(id: number): Promise<ActionResult> {
  try {
    await requireCap("masterdata:update");
    const prev = await prisma.vendor.findUnique({ where: { id }, select: { logoUrl: true } });
    if (prev?.logoUrl) {
      const admin = createAdminClient();
      await admin.storage.from(MEDIA_BUCKET).remove([prev.logoUrl]).catch(() => {});
    }
    await prisma.vendor.update({ where: { id }, data: { logoUrl: null } });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function setVendorStatus(input: { id: number; status: VendorStatus }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    if (!isVendorStatus(input.status)) return { ok: false, error: "สถานะไม่ถูกต้อง" };
    const row = await prisma.vendor.update({ where: { id: input.id }, data: { status: input.status }, select: { name: true } });
    await logAudit({ entity: "vendor", entityId: input.id, action: "update", byEmail: op.email, summary: `เปลี่ยนสถานะ ${row.name} → ${VENDOR_STATUS_LABEL[input.status]}` });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** จำนวนของที่อ้างถึงผู้จำหน่ายรายนี้ครบทุกความสัมพันธ์ — ใช้ทั้งโชว์ในตารางและกันลบ */
export async function vendorUsage(id: number): Promise<{ counts: Record<RelationKey, number>; total: number }> {
  await requireCap("masterdata:update");
  const results = await Promise.all(VENDOR_RELATIONS.map((r) => delegateFor(r.model).count({ where: { vendorId: id } })));
  const counts = Object.fromEntries(VENDOR_RELATIONS.map((r, i) => [r.key, results[i]])) as Record<RelationKey, number>;
  return { counts, total: results.reduce((s, n) => s + n, 0) };
}

/** สรุปเป็นข้อความไทย เช่น "3 อุปกรณ์ · 1 สัญญา" — ใช้ในข้อความกันลบ */
function describeUsage(counts: Record<RelationKey, number>): string {
  return VENDOR_RELATIONS.filter((r) => counts[r.key] > 0).map((r) => `${counts[r.key]} ${r.label}`).join(" · ");
}

export async function deleteVendor(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    const u = await vendorUsage(id);
    // Vendor ไม่มี deletedAt (ไม่ใช่ soft-delete) การลบทั้งที่ยังมีของผูกอยู่จะทำให้ FK กลายเป็น null เงียบ ๆ
    if (u.total > 0) return { ok: false, error: `ลบไม่ได้ ยังผูกอยู่กับ ${describeUsage(u.counts)} — ใช้ “รวม” แทน` };
    const row = await prisma.vendor.delete({ where: { id }, select: { name: true, logoUrl: true } });
    // เดิมลบแค่แถว ไฟล์โลโก้ค้างใน storage ตลอดไป (Vendor ไม่ใช่ soft-delete จึงไม่มีทางกู้คืนมาใช้ไฟล์นั้นอีก)
    await removeLogoFile(row.logoUrl);
    await logAudit({ entity: "vendor", entityId: id, action: "delete", byEmail: op.email, summary: `ลบผู้จำหน่าย ${row.name}` });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * รวมผู้จำหน่ายซ้ำ — ย้าย FK **ทุกความสัมพันธ์ใน VENDOR_RELATIONS** ไปปลายทางแล้วลบต้นทาง
 * ของเดิมย้ายแค่ 5 ทาง ทำให้สัญญา/งาน PM/รายการคลัง/หมึก ของต้นทางกำพร้าทุกครั้งที่รวม
 */
export async function mergeVendors(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละราย" };
    const [from, to] = await Promise.all([
      prisma.vendor.findUnique({ where: { id: input.fromId }, select: { name: true, logoUrl: true } }),
      prisma.vendor.findUnique({ where: { id: input.toId }, select: { name: true, logoUrl: true } }),
    ]);
    if (!from) return { ok: false, error: "ไม่พบผู้จำหน่ายต้นทาง" };
    if (!to) return { ok: false, error: "ไม่พบผู้จำหน่ายปลายทาง" };

    await prisma.$transaction(async (tx) => {
      for (const rel of VENDOR_RELATIONS) {
        const delegate = (tx as unknown as Record<string, CountableDelegate>)[rel.model];
        // Expense/ProcurementRequest เก็บชื่อร้านซ้ำแบบ denormalize ต้องอัปเดตชื่อตามด้วย
        // ไม่งั้นจะโชว์ชื่อร้านเก่าที่ถูกลบไปแล้ว
        const alsoName = rel.model === "expense" || rel.model === "procurementRequest";
        await delegate.updateMany({
          where: { vendorId: input.fromId },
          data: alsoName ? { vendorId: input.toId, vendorName: to.name } : { vendorId: input.toId },
        });
      }
      // ผู้ติดต่อย้ายตามไปด้วย แต่ต้องปลดธง primary ของฝั่งที่ย้ายมา — ปลายทางมีผู้ติดต่อหลักของตัวเองอยู่แล้ว
      await tx.vendorContact.updateMany({ where: { vendorId: input.fromId }, data: { vendorId: input.toId, isPrimary: false } });
      await tx.vendor.delete({ where: { id: input.fromId } });
      // โลโก้: ปลายทางยังไม่มี = รับโลโก้ของต้นทางไปใช้แทน (ไฟล์เดิม ไม่ต้องอัปโหลดใหม่)
      if (from.logoUrl && !to.logoUrl) await tx.vendor.update({ where: { id: input.toId }, data: { logoUrl: from.logoUrl } });
      // ถ้าปลายทางไม่เคยมีผู้ติดต่อเลยมาก่อน (isPrimary=false ทุกแถวหลังย้าย) ร้านที่รวมแล้วจะ
      // เหลือผู้ติดต่อแต่ไม่มีใครเป็น "หลัก" เลย — ตาราง /vendors ที่อ่านผู้ติดต่อหลักจะกลับไปว่างเปล่า
      // (คือบั๊กเดิมที่งานนี้ตั้งใจแก้) เลื่อนแถวที่เก่าที่สุดของปลายทางขึ้นเป็นหลักให้อัตโนมัติ
      const stillNoPrimary = await tx.vendorContact.count({ where: { vendorId: input.toId, isPrimary: true } });
      if (stillNoPrimary === 0) {
        const oldest = await tx.vendorContact.findFirst({ where: { vendorId: input.toId }, orderBy: { id: "asc" } });
        if (oldest) await tx.vendorContact.update({ where: { id: oldest.id }, data: { isPrimary: true } });
      }
    });

    // ปลายทางมีโลโก้ของตัวเองอยู่แล้ว → ไฟล์ของต้นทางไม่มีใครใช้อีก ลบทิ้ง (หลัง transaction สำเร็จเท่านั้น)
    if (from.logoUrl && to.logoUrl && from.logoUrl !== to.logoUrl) await removeLogoFile(from.logoUrl);
    await logAudit({ entity: "vendor", entityId: input.toId, action: "update", byEmail: op.email, summary: `รวมผู้จำหน่าย “${from.name}” เข้ากับ “${to.name}”` });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ── ผู้ติดต่อ (VendorContact) ──

export async function addVendorContact(input: {
  vendorId: number; name: string; role?: string | null; phone?: string | null; email?: string | null; line?: string | null; isPrimary?: boolean;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:create");
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อผู้ติดต่อ" };
    const row = await prisma.$transaction(async (tx) => {
      if (input.isPrimary) await tx.vendorContact.updateMany({ where: { vendorId: input.vendorId }, data: { isPrimary: false } });
      // ร้านที่ยังไม่มีผู้ติดต่อหลักเลย (เช่นคนแรกที่เพิ่มโดยไม่ได้ติ๊ก "หลัก") ต้องได้หลักอัตโนมัติ —
      // ไม่งั้นร้านมีผู้ติดต่อแต่ไม่มีใครเป็นหลัก ขัด invariant เดียวกับที่ mergeVendors/deleteVendorContact ซ่อม
      const hasPrimary = input.isPrimary ? true : (await tx.vendorContact.count({ where: { vendorId: input.vendorId, isPrimary: true } })) > 0;
      return tx.vendorContact.create({
        data: {
          vendorId: input.vendorId, name,
          role: input.role?.trim() || null, phone: input.phone?.trim() || null,
          email: input.email?.trim() || null, line: input.line?.trim() || null,
          isPrimary: !!input.isPrimary || !hasPrimary,
        },
      });
    });
    await logAudit({ entity: "vendor", entityId: input.vendorId, action: "update", byEmail: op.email, summary: `เพิ่มผู้ติดต่อ ${name}${row.isPrimary ? " (หลัก)" : ""}` });
    revalidateVendors();
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function updateVendorContact(input: {
  id: number; name: string; role?: string | null; phone?: string | null; email?: string | null; line?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อผู้ติดต่อ" };
    const updated = await prisma.vendorContact.update({
      where: { id: input.id },
      data: {
        name,
        ...(input.role !== undefined ? { role: input.role?.trim() || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
        ...(input.email !== undefined ? { email: input.email?.trim() || null } : {}),
        ...(input.line !== undefined ? { line: input.line?.trim() || null } : {}),
      },
      select: { vendorId: true },
    });
    await logAudit({ entity: "vendor", entityId: updated.vendorId, action: "update", byEmail: op.email, summary: `แก้ไขผู้ติดต่อ ${name}` });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteVendorContact(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:delete");
    const deleted = await prisma.$transaction(async (tx) => {
      const row = await tx.vendorContact.delete({ where: { id } });
      // ลบผู้ติดต่อหลักไปแล้วต้องเลื่อนคนที่เหลือขึ้นแทนทันที — ไม่งั้นร้านนี้จะไม่มีผู้ติดต่อหลัก
      // เลยจนกว่าจะมีคนมากดตั้งเองอีกที (ตาราง /vendors จะโชว์ว่างเปล่าทั้งที่มีผู้ติดต่อคนอื่นอยู่)
      if (row.isPrimary) {
        const next = await tx.vendorContact.findFirst({ where: { vendorId: row.vendorId }, orderBy: { id: "asc" } });
        if (next) await tx.vendorContact.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
      return row;
    });
    await logAudit({ entity: "vendor", entityId: deleted.vendorId, action: "update", byEmail: op.email, summary: `ลบผู้ติดต่อ ${deleted.name}` });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ตั้งผู้ติดต่อหลัก — ปลดธงของคนอื่นในร้านเดียวกันพร้อมกันใน transaction เดียว (มีได้คนเดียว) */
export async function setPrimaryContact(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    const row = await prisma.vendorContact.findUnique({ where: { id }, select: { vendorId: true, name: true } });
    if (!row) return { ok: false, error: "ไม่พบผู้ติดต่อ" };
    await prisma.$transaction([
      prisma.vendorContact.updateMany({ where: { vendorId: row.vendorId }, data: { isPrimary: false } }),
      prisma.vendorContact.update({ where: { id }, data: { isPrimary: true } }),
    ]);
    await logAudit({ entity: "vendor", entityId: row.vendorId, action: "update", byEmail: op.email, summary: `ตั้ง ${row.name} เป็นผู้ติดต่อหลัก` });
    revalidateVendors();
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
