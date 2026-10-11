"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { compressImage } from "@/lib/image-upload";
import type { SiteKind } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const MB = 1024 * 1024;
const MAX_SITE_PHOTOS = 12;

/** เปลี่ยนชื่ออาคาร/คลินิก */
export async function renameSite(siteId: number, name: string): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    if (!name.trim()) return { success: false, error: "ต้องระบุชื่อ" };
    const before = await prisma.site.findUnique({ where: { id: siteId }, select: { name: true, code: true } });
    if (!before) return { success: false, error: "ไม่พบสาขา/อาคารนี้" };
    await prisma.site.update({ where: { id: siteId }, data: { name: name.trim() } });
    await logAudit({ entity: "site", entityId: siteId, entityRef: before.code, action: "update", byEmail: op.email, summary: `เปลี่ยนชื่อสาขา/อาคาร "${before.name}" → "${name.trim()}"` });
    revalidatePath("/network/ipam");
    revalidatePath("/sites/map");
    revalidatePath("/settings/sites");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เพิ่มอาคาร/สาขาใหม่ — kind ต้องระบุชัดเจนตั้งแต่สร้าง (ดู docs/adr/0004-site-table-dual-meaning.md) */
export async function createSite(code: string, name: string, kind: SiteKind): Promise<ActionResult> {
  try {
    const op = await requireCap("network:create");
    if (!code.trim() || !name.trim()) return { success: false, error: "ต้องระบุรหัสและชื่อ" };
    const dup = await prisma.site.findUnique({ where: { code: code.trim() } });
    if (dup) return { success: false, error: `รหัส ${code.trim()} มีอยู่แล้ว` };
    // เช็คชื่อซ้ำด้วย (ไม่ใช่แค่รหัส) — เคยเกิดจริงมาแล้วว่าสร้างสาขาซ้ำเพราะไม่รู้ว่ามีอยู่แล้วภายใต้รหัสอื่น
    // (ดู [[site-management-audit]]) เทียบแบบไม่สนตัวพิมพ์+ตัดช่องว่าง กันชื่อพิมพ์ต่างเคสแล้วหลุดผ่าน
    const dupName = await prisma.site.findFirst({ where: { name: { equals: name.trim(), mode: "insensitive" } } });
    if (dupName) return { success: false, error: `มีสาขาชื่อ "${dupName.name}" (รหัส ${dupName.code}) อยู่แล้ว — ใช้สาขาเดิมแทนการสร้างใหม่` };
    const created = await prisma.site.create({ data: { code: code.trim(), name: name.trim(), kind } });
    await logAudit({ entity: "site", entityId: created.id, entityRef: created.code, action: "create", byEmail: op.email, summary: `เพิ่ม${kind === "branch" ? "สาขา" : "อาคาร"} "${created.name}"` });
    revalidatePath("/network/ipam");
    revalidatePath("/sites/map");
    revalidatePath("/settings/sites");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ kind ย้อนหลัง (เผื่อสร้างผิดตอนแรก) — ไม่ปล่อยให้เปลี่ยนถ้ามีข้อมูลผูกอยู่แล้วในความหมายเดิม
 * (Asset.siteId สำหรับ branch, FloorPlan/Rack.siteId สำหรับ building) กันสลับความหมายทั้งที่มีของจริงติดอยู่ */
export async function setSiteKind(siteId: number, kind: SiteKind): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const site = await prisma.site.findUnique({ where: { id: siteId }, select: { kind: true, code: true, name: true } });
    if (!site) return { success: false, error: "ไม่พบสาขา/อาคารนี้" };
    if (site.kind === kind) return { success: true };
    const [assets, floorPlans, racks] = await Promise.all([
      prisma.asset.count({ where: { siteId } }),
      prisma.floorPlan.count({ where: { siteId } }),
      prisma.rack.count({ where: { siteId } }),
    ]);
    if (kind === "building" && assets > 0) {
      return { success: false, error: `เปลี่ยนเป็น "อาคาร" ไม่ได้ — ยังมี ${assets} อุปกรณ์ผูกเป็นสาขานี้อยู่` };
    }
    if (kind === "branch" && (floorPlans > 0 || racks > 0)) {
      return { success: false, error: `เปลี่ยนเป็น "สาขา" ไม่ได้ — ยังมีผังชั้น/แร็คผูกเป็นอาคารนี้อยู่ (${floorPlans} ผังชั้น, ${racks} แร็ค)` };
    }
    await prisma.site.update({ where: { id: siteId }, data: { kind } });
    await logAudit({ entity: "site", entityId: siteId, entityRef: site.code, action: "update", byEmail: op.email, summary: `เปลี่ยนประเภทของ "${site.name}" เป็น${kind === "branch" ? "สาขา" : "อาคาร"}` });
    revalidatePath("/settings/sites");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบอาคาร/คลินิก — บล็อกถ้ายังมีข้อมูลผูกอยู่ (กันลบแล้วอุปกรณ์/แผนก/สัญญากำพร้า) */
export async function deleteSite(siteId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("network:delete");
    const [depts, assets, contracts, racks, stock, floors] = await Promise.all([
      prisma.department.count({ where: { siteId } }),
      prisma.asset.count({ where: { siteId } }),
      prisma.contract.count({ where: { siteId } }),
      prisma.rack.count({ where: { siteId } }),
      prisma.stockItem.count({ where: { siteId } }),
      prisma.floorPlan.count({ where: { siteId } }),
    ]);
    const blockers: string[] = [];
    if (depts) blockers.push(`${depts} แผนก`);
    if (assets) blockers.push(`${assets} อุปกรณ์`);
    if (contracts) blockers.push(`${contracts} สัญญาบริการ`);
    if (racks) blockers.push(`${racks} ตู้ Rack`);
    if (stock) blockers.push(`${stock} รายการคลัง`);
    if (floors) blockers.push(`${floors} ผังชั้น`);
    if (blockers.length > 0) {
      return { success: false, error: `ลบไม่ได้ — ยังมีข้อมูลผูกกับสาขานี้อยู่: ${blockers.join(", ")}` };
    }

    const gone = await prisma.site.delete({ where: { id: siteId } });
    await logAudit({ entity: "site", entityId: siteId, entityRef: gone.code, action: "delete", byEmail: op.email, summary: `ลบสาขา/อาคาร "${gone.name}"` });
    revalidatePath("/network/ipam");
    revalidatePath("/sites/map");
    revalidatePath("/settings/sites");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** Update the GPS coordinates of a site (building), used to correct the seeded placeholder values.
 *  ส่ง null ทั้งคู่ = ล้างพิกัด (เดิมเว้นว่างแล้วได้ "พิกัดไม่ถูกต้อง" ล้างไม่ได้เลย) */
export async function updateSiteCoords(
  siteId: number,
  latitude: number | null,
  longitude: number | null
): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const site = await prisma.site.findUnique({ where: { id: siteId }, select: { code: true, name: true } });
    if (!site) return { success: false, error: "ไม่พบสาขา/อาคารนี้" };

    if (latitude == null && longitude == null) {
      await prisma.site.update({ where: { id: siteId }, data: { latitude: null, longitude: null } });
      await logAudit({ entity: "site", entityId: siteId, entityRef: site.code, action: "update", byEmail: op.email, summary: `ล้างพิกัดของ "${site.name}"` });
      revalidatePath("/sites/map");
      revalidatePath("/settings/sites");
      return { success: true };
    }
    if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return { success: false, error: "กรอกทั้งละติจูดและลองจิจูดเป็นตัวเลข หรือเว้นว่างทั้งสองช่องเพื่อล้างพิกัด" };
    }
    if (latitude < -90 || latitude > 90) {
      return { success: false, error: "ละติจูดต้องอยู่ระหว่าง -90 ถึง 90" };
    }
    if (longitude < -180 || longitude > 180) {
      return { success: false, error: "ลองจิจูดต้องอยู่ระหว่าง -180 ถึง 180" };
    }

    await prisma.site.update({
      where: { id: siteId },
      data: { latitude, longitude },
    });
    await logAudit({ entity: "site", entityId: siteId, entityRef: site.code, action: "update", byEmail: op.email, summary: `ตั้งพิกัดของ "${site.name}" เป็น ${latitude}, ${longitude}` });

    revalidatePath("/sites/map");
    revalidatePath("/settings/sites");

    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

function revalidateSiteDetail(siteId: number) {
  revalidatePath(`/settings/sites/${siteId}`);
  revalidatePath("/settings/sites");
  revalidatePath("/sites/map");
}

/** ที่อยู่ + ข้อมูลติดต่อของสาขา/อาคาร — แสดงในหน้ารายละเอียด (/settings/sites/[id]) */
export async function updateSiteDetails(siteId: number, data: {
  address?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const row = await prisma.site.update({
      where: { id: siteId },
      data: {
        address: data.address?.trim() || null,
        contactName: data.contactName?.trim() || null,
        contactPhone: data.contactPhone?.trim() || null,
      },
    });
    await logAudit({ entity: "site", entityId: siteId, entityRef: row.code, action: "update", byEmail: op.email, summary: `แก้ที่อยู่/ผู้ติดต่อของ "${row.name}"` });
    revalidateSiteDetail(siteId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เพิ่มรูปสถานที่ (แกลเลอรี่) — บีบอัด+ลง Supabase Storage แล้วต่อท้าย path เข้า Site.photos
 * (แพตเทิร์นเดียวกับ uploadStockItemImage แต่เป็น array ไม่ใช่ path เดียว — ดู actions/stock.ts) */
export async function uploadSitePhoto(siteId: number, formData: FormData): Promise<ActionResult> {
  try {
    const op = await requireCap("network:create");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { success: false, error: "ไม่พบไฟล์" };
    if (!IMAGE_TYPES.includes(file.type)) return { success: false, error: "รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/GIF)" };
    if (file.size > 5 * MB) return { success: false, error: "ไฟล์ต้องไม่เกิน 5MB" };

    const site = await prisma.site.findUnique({ where: { id: siteId }, select: { photos: true } });
    if (!site) return { success: false, error: "ไม่พบสาขา/อาคารนี้" };
    if (site.photos.length >= MAX_SITE_PHOTOS) return { success: false, error: `เพิ่มได้สูงสุด ${MAX_SITE_PHOTOS} รูปต่อสถานที่` };

    const { buffer, contentType } = await compressImage(file);
    const ext = contentType === "image/webp" ? "webp" : (file.name.includes(".") ? file.name.split(".").pop()! : "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
    const path = `sites/${siteId}/photo-${Date.now()}.${ext}`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType, upsert: false });
    if (error) throw new Error(error.message);

    await prisma.site.update({ where: { id: siteId }, data: { photos: { push: path } } });
    await logAudit({ entity: "site", entityId: siteId, action: "update", byEmail: op.email, summary: "เพิ่มรูปสถานที่ 1 รูป" });
    revalidateSiteDetail(siteId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบรูปสถานที่ทีละรูป (จาก path เดิม) — ลบทั้งไฟล์ใน Storage และออกจาก Site.photos */
export async function removeSitePhoto(siteId: number, path: string): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const site = await prisma.site.findUnique({ where: { id: siteId }, select: { photos: true } });
    if (!site) return { success: false, error: "ไม่พบสาขา/อาคารนี้" };
    if (!site.photos.includes(path)) return { success: false, error: "ไม่พบรูปนี้แล้ว" };
    await logAudit({ entity: "site", entityId: siteId, action: "update", byEmail: op.email, summary: "ลบรูปสถานที่ 1 รูป" });

    const admin = createAdminClient();
    await admin.storage.from(MEDIA_BUCKET).remove([path]).catch(() => {});
    await prisma.site.update({ where: { id: siteId }, data: { photos: site.photos.filter((p) => p !== path) } });
    revalidateSiteDetail(siteId);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
