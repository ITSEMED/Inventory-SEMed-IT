"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

type ActionResult = { success: boolean; error?: string };

/**
 * ตัวเลือกในดรอปดาวน์ "สถานที่" ตอนเพิ่ม/แก้ไขอุปกรณ์ — ปิด ไม่ให้พิมพ์อิสระอีกต่อไป
 * (ดู docs/adr/0005-branch-location-closed-list.md) กรองตามสาขา (branchId = Asset.siteId ที่เลือก)
 */
export async function listBranchLocations(branchId: number): Promise<{ id: number; label: string }[]> {
  await requireCap("network:update");
  return prisma.branchLocation.findMany({
    where: { branchId },
    select: { id: true, label: true },
    orderBy: { label: "asc" },
  });
}

export async function addBranchLocation(branchId: number, label: string): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:create");
    const trimmed = label.trim();
    if (!trimmed) return { success: false, error: "ต้องระบุชื่อสถานที่" };
    const dup = await prisma.branchLocation.findFirst({ where: { branchId, label: { equals: trimmed, mode: "insensitive" } } });
    if (dup) return { success: false, error: `มี "${trimmed}" อยู่แล้ว` };
    const created = await prisma.branchLocation.create({ data: { branchId, label: trimmed } });
    await logAudit({ entity: "branch_location", entityId: created.id, entityRef: trimmed, action: "create", byEmail: op.email, summary: `เพิ่มสถานที่ "${trimmed}" (สาขา id ${branchId})` });
    revalidateBranchLocations();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function renameBranchLocation(id: number, label: string): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    const trimmed = label.trim();
    if (!trimmed) return { success: false, error: "ต้องระบุชื่อสถานที่" };
    const row = await prisma.branchLocation.findUnique({ where: { id }, select: { branchId: true, label: true } });
    if (!row) return { success: false, error: "ไม่พบสถานที่นี้" };
    // เปลี่ยนชื่อจริง = ต้องอัปเดต Asset.location ทุกชิ้นที่อ้างชื่อเดิมด้วย ไม่งั้นชื่อหลุดไม่ตรงกับลิสต์
    const [, moved] = await prisma.$transaction([
      prisma.branchLocation.update({ where: { id }, data: { label: trimmed } }),
      prisma.asset.updateMany({ where: { siteId: row.branchId, location: row.label }, data: { location: trimmed } }),
    ]);
    await logAudit({ entity: "branch_location", entityId: id, entityRef: trimmed, action: "update", byEmail: op.email, summary: `เปลี่ยนชื่อสถานที่ "${row.label}" → "${trimmed}" (แก้ที่ตั้งของอุปกรณ์ ${moved.count} ชิ้น)` });
    revalidateBranchLocations();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

export async function deleteBranchLocation(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:delete");
    const row = await prisma.branchLocation.findUnique({ where: { id }, select: { branchId: true, label: true } });
    if (!row) return { success: false, error: "ไม่พบสถานที่นี้" };
    const used = await prisma.asset.count({ where: { siteId: row.branchId, location: row.label } });
    if (used > 0) return { success: false, error: `ลบไม่ได้ ยังมี ${used} อุปกรณ์ใช้สถานที่นี้อยู่ — ใช้ "รวม" แทน` };
    await prisma.branchLocation.delete({ where: { id } });
    await logAudit({ entity: "branch_location", entityId: id, entityRef: row.label, action: "delete", byEmail: op.email, summary: `ลบสถานที่ "${row.label}" (สาขา id ${row.branchId})` });
    revalidateBranchLocations();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/**
 * รวมสถานที่ซ้ำ/เก่า (fromLabel — อาจเป็นค่า legacy ที่ไม่เคยอยู่ในลิสต์เลยก็ได้) เข้ากับ Branch Location
 * ปลายทาง — ย้าย Asset ทุกชิ้นที่ location = fromLabel ไปเป็น toId แล้วลบ BranchLocation ต้นทาง (ถ้ามี)
 * รูปแบบเดียวกับ mergeVendors ใน src/lib/actions/vendor.ts (ดู docs/adr/0005)
 */
export async function mergeBranchLocations(input: { branchId: number; fromLabel: string; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    const to = await prisma.branchLocation.findUnique({ where: { id: input.toId }, select: { branchId: true, label: true } });
    if (!to) return { success: false, error: "ไม่พบสถานที่ปลายทาง" };
    if (to.branchId !== input.branchId) return { success: false, error: "สถานที่ปลายทางต้องอยู่สาขาเดียวกัน" };
    if (to.label === input.fromLabel) return { success: false, error: "เลือกคนละรายการ" };

    let movedCount = 0;
    await prisma.$transaction(async (tx) => {
      const moved = await tx.asset.updateMany({ where: { siteId: input.branchId, location: input.fromLabel }, data: { location: to.label } });
      movedCount = moved.count;
      // ถ้า fromLabel เคยเป็น BranchLocation จริง (ไม่ใช่แค่ legacy free-text) ลบทิ้งด้วย
      await tx.branchLocation.deleteMany({ where: { branchId: input.branchId, label: input.fromLabel } });
    });
    await logAudit({ entity: "branch_location", entityId: input.toId, entityRef: to.label, action: "update", byEmail: op.email, summary: `รวมสถานที่ "${input.fromLabel}" เข้ากับ "${to.label}" (ย้ายอุปกรณ์ ${movedCount} ชิ้น)` });
    revalidateBranchLocations();
    return { success: true };
  } catch (e) { return { success: false, error: (e as Error).message }; }
}

/** ค่า Asset.location ที่มีอยู่จริงแต่ไม่ตรงกับ BranchLocation ใดเลยในสาขานั้น — "legacy" ตาม ADR 0005 */
export async function listLegacyLocations(branchId: number): Promise<{ label: string; count: number }[]> {
  await requireCap("network:update");
  const [assets, known] = await Promise.all([
    prisma.asset.groupBy({ by: ["location"], where: { siteId: branchId, location: { not: null } }, _count: { _all: true } }),
    prisma.branchLocation.findMany({ where: { branchId }, select: { label: true } }),
  ]);
  const knownSet = new Set(known.map((k: { label: string }) => k.label));
  return assets
    .filter((a: { location: string | null }) => a.location && !knownSet.has(a.location))
    .map((a: { location: string | null; _count: { _all: number } }) => ({ label: a.location as string, count: a._count._all }))
    .sort((a: { count: number }, b: { count: number }) => b.count - a.count);
}

function revalidateBranchLocations() {
  revalidatePath("/settings/sites");
  revalidatePath("/assets", "layout");
  updateTag(PAGE_CACHE_TAGS.assets);
}
