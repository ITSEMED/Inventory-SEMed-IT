"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "./_session";

type ActionResult = { success: boolean; error?: string };

/** Update the GPS coordinates of a site (building), used to correct the seeded placeholder values. */
export async function updateSiteCoords(
  siteId: number,
  latitude: number,
  longitude: number
): Promise<ActionResult> {
  try {
    await requireStaff();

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
