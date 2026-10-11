"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { PM_AUTO_CHECK_CONFIG_KEY, parsePmAutoCheckConfig, type PmAutoCheckConfig } from "@/lib/pm-auto-check";

type ActionResult = { success: boolean; error?: string };

export async function getPmAutoCheckConfig(): Promise<PmAutoCheckConfig> {
  await requireAdmin();
  const row = await prisma.appSetting.findUnique({ where: { key: PM_AUTO_CHECK_CONFIG_KEY } });
  return parsePmAutoCheckConfig(row?.value ?? null);
}

/** บันทึกเกณฑ์ auto-check ทั้งชุด (แทนที่ทั้งหมด ไม่ merge) — หน้า settings ส่งค่าที่แก้ไขแล้วทั้งก้อนมาเสมอ */
export async function savePmAutoCheckConfig(config: PmAutoCheckConfig): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    await prisma.appSetting.upsert({
      where: { key: PM_AUTO_CHECK_CONFIG_KEY },
      update: { value: JSON.stringify(config) },
      create: { key: PM_AUTO_CHECK_CONFIG_KEY, value: JSON.stringify(config) },
    });
    await logAudit({ entity: "app_setting", entityRef: PM_AUTO_CHECK_CONFIG_KEY, action: "update", byEmail: op.email, summary: `ตั้งเกณฑ์ auto-check งาน PM: ${JSON.stringify(config)}` });
    revalidatePath("/settings/pm-auto-check");
    revalidatePath("/pm");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
