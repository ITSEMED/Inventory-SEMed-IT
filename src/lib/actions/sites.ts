"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import type { SiteKind } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

/** เปลี่ยนชื่ออาคาร/คลินิก */
export async function renameSite(siteId: number, name: string): Promise<ActionResult> {
  try {
    await requireCap("network:write");
    if (!name.trim()) return { success: false, error: "ต้องระบุชื่อ" };
    await prisma.site.update({ where: { id: siteId }, data: { name: name.trim() } });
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
    await requireCap("network:write");
    if (!code.trim() || !name.trim()) return { success: false, error: "ต้องระบุรหัสและชื่อ" };
    const dup = await prisma.site.findUnique({ where: { code: code.trim() } });
    if (dup) return { success: false, error: `รหัส ${code.trim()} มีอยู่แล้ว` };
    // เช็คชื่อซ้ำด้วย (ไม่ใช่แค่รหัส) — เคยเกิดจริงมาแล้วว่าสร้างสาขาซ้ำเพราะไม่รู้ว่ามีอยู่แล้วภายใต้รหัสอื่น
    // (ดู [[site-management-audit]]) เทียบแบบไม่สนตัวพิมพ์+ตัดช่องว่าง กันชื่อพิมพ์ต่างเคสแล้วหลุดผ่าน
    const dupName = await prisma.site.findFirst({ where: { name: { equals: name.trim(), mode: "insensitive" } } });
    if (dupName) return { success: false, error: `มีสาขาชื่อ "${dupName.name}" (รหัส ${dupName.code}) อยู่แล้ว — ใช้สาขาเดิมแทนการสร้างใหม่` };
    await prisma.site.create({ data: { code: code.trim(), name: name.trim(), kind } });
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
    await requireCap("network:write");
    const site = await prisma.site.findUnique({ where: { id: siteId }, select: { kind: true } });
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
    revalidatePath("/settings/sites");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบอาคาร/คลินิก — บล็อกถ้ายังมีข้อมูลผูกอยู่ (กันลบแล้วอุปกรณ์/แผนก/สัญญากำพร้า) */
export async function deleteSite(siteId: number): Promise<ActionResult> {
  try {
    await requireCap("network:write");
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

    await prisma.site.delete({ where: { id: siteId } });
    revalidatePath("/network/ipam");
    revalidatePath("/sites/map");
    revalidatePath("/settings/sites");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** Update the GPS coordinates of a site (building), used to correct the seeded placeholder values. */
export async function updateSiteCoords(
  siteId: number,
  latitude: number,
  longitude: number
): Promise<ActionResult> {
  try {
    await requireCap("network:write");

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return { success: false, error: "พิกัดไม่ถูกต้อง" };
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

    revalidatePath("/sites/map");
    revalidatePath("/settings/sites");

    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
