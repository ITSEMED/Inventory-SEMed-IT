"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";

type ActionResult = { ok: boolean; error?: string };

/** อ่านค่าตั้งค่าตาม key ที่ขอ → คืน Record (key→value|null) */
export async function getAppSettings(keys: string[]): Promise<Record<string, string | null>> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } } });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(keys.map((k) => [k, map[k] ?? null]));
}

/** บันทึกหลายค่า (upsert) */
export async function setAppSettings(values: Record<string, string>): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    await prisma.$transaction(
      Object.entries(values).map(([key, value]) =>
        prisma.appSetting.upsert({ where: { key }, update: { value: value.trim() || null }, create: { key, value: value.trim() || null } })
      )
    );
    revalidatePath("/report-issue");
    revalidatePath("/track", "layout");
    revalidatePath("/settings/ticket-form");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** บันทึกค่าตั้งค่าระบบ Ticket (SLA/ไฟล์/retention/discord/ป้าย) แล้ว revalidate หน้าที่ใช้ค่า */
export async function saveTicketConfig(values: Record<string, string>): Promise<ActionResult> {
  try {
    await requireCap("repair:write");
    await prisma.$transaction(
      Object.entries(values).map(([key, value]) =>
        prisma.appSetting.upsert({ where: { key }, update: { value: value.trim() || null }, create: { key, value: value.trim() || null } })
      )
    );
    revalidatePath("/settings/ticket-system");
    revalidatePath("/repairs/requests");
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
