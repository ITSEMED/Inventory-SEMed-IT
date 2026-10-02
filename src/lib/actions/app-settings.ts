"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

type ActionResult = { ok: boolean; error?: string };

/**
 * อ่านค่าตั้งค่าตาม key ที่ขอ → คืน Record (key→value|null)
 * ไม่คุมสิทธิ์ตรงนี้โดยตั้งใจ — ฟังก์ชันนี้ไม่เคยถูก import จากไฟล์ "use client" เลย (ตรวจแล้ว)
 * จึงไม่ถูก bundle เป็น server-action endpoint ที่เรียกจากเบราว์เซอร์ได้ตรงๆ ผู้เรียกทั้งหมดคือ:
 * (1) หน้าสาธารณะที่ hardcode เฉพาะ key ข้อความ (track/report-issue) (2) หน้า/lib ภายในที่มี auth
 * ของตัวเองอยู่แล้วที่ชั้น page (3) cron (/api/cron/notify) ที่ไม่มี session ผู้ใช้เลย — ถ้าใส่ requireAuth
 * ตรงนี้จะทำให้ cron แจ้งเตือนรายวันพังทันที ต้องแก้ที่ผู้เรียกแต่ละจุดแทนถ้าจะคุมสิทธิ์เพิ่ม
 */
export async function getAppSettings(keys: string[]): Promise<Record<string, string | null>> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } } });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(keys.map((k) => [k, map[k] ?? null]));
}

/** บันทึกหลายค่า (upsert) */
export async function setAppSettings(values: Record<string, string>): Promise<ActionResult> {
  try {
    await requireCap("repair:update");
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
    await requireAdmin();
    // รับเฉพาะ key ของ ticket config — action นี้เป็น RPC ที่เรียกตรงได้ ห้ามเขียน AppSetting key อื่นผ่านทางนี้
    // (ตรวจด้วย prefix `ticket_` + วงเงินอนุมัติ เพราะนำเข้า TICKET_CONFIG_KEYS ตรง ๆ จะ import วนกับ ticket-config.ts)
    const bad = Object.keys(values).find((k) => !(k.startsWith("ticket_") || k === "repair_approval_threshold"));
    if (bad) return { ok: false, error: `ไม่รู้จักค่าตั้งค่า "${bad}"` };
    await prisma.$transaction(
      Object.entries(values).map(([key, value]) =>
        prisma.appSetting.upsert({ where: { key }, update: { value: value.trim() || null }, create: { key, value: value.trim() || null } })
      )
    );
    revalidatePath("/settings/service-desk");
    revalidatePath("/repairs/requests");
    updateTag(PAGE_CACHE_TAGS.serviceRequests); // กระดานคำร้องครอบ unstable_cache — เส้นตาย SLA เปลี่ยนต้องล้างด้วย
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
