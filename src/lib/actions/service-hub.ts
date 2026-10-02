"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import {
  PUBLIC_SERVICE_HUB_OVERRIDES_KEY,
  normalizeServiceHubOverrides,
  type ServiceHubOverrideMap,
} from "@/lib/public-service-overrides";

type ActionResult = { ok: boolean; error?: string };

/** บันทึกข้อความ (ชื่อ/คำอธิบาย) ของการ์ดบนหน้า /service ทั้งชุดในคราวเดียว — เก็บเป็น JSON เดียวใน
 *  AppSetting (แพทเทิร์นเดียวกับ saveDesignWorkTypes) คีย์ที่ไม่ส่งมาหรือทั้งสองช่องว่าง = ไม่มี
 *  override เลย (กลับไปใช้ค่าเริ่มต้นใน public-services.ts) */
export async function saveServiceHubOverrides(input: ServiceHubOverrideMap): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    const clean = normalizeServiceHubOverrides(input);
    const value = JSON.stringify(clean);
    await prisma.appSetting.upsert({
      where: { key: PUBLIC_SERVICE_HUB_OVERRIDES_KEY },
      update: { value },
      create: { key: PUBLIC_SERVICE_HUB_OVERRIDES_KEY, value },
    });
    const changed = Object.keys(clean);
    await logAudit({
      entity: "app_setting",
      entityRef: PUBLIC_SERVICE_HUB_OVERRIDES_KEY,
      action: "update",
      summary: changed.length > 0
        ? `แก้ข้อความการ์ดหน้า /service (${changed.join(", ")})`
        : "ล้าง override ข้อความการ์ดหน้า /service ทั้งหมด (กลับไปใช้ค่าเริ่มต้น)",
      byEmail: op.email,
    });
    revalidatePath("/service");
    revalidatePath("/settings/service-hub");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
