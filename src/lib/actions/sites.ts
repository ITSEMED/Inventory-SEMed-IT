"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";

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

/** เพิ่มอาคาร/คลินิกใหม่ */
export async function createSite(code: string, name: string): Promise<ActionResult> {
  try {
    await requireCap("network:write");
    if (!code.trim() || !name.trim()) return { success: false, error: "ต้องระบุรหัสและชื่อ" };
    const dup = await prisma.site.findUnique({ where: { code: code.trim() } });
    if (dup) return { success: false, error: `รหัส ${code.trim()} มีอยู่แล้ว` };
    await prisma.site.create({ data: { code: code.trim(), name: name.trim() } });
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
