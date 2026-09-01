"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "./_session";
import { syncM365Licenses } from "@/lib/m365-sync";
import { M365_SKU_MAPPING_KEY, type SkuMapping } from "@/lib/m365-plan";
import { prisma } from "@/lib/prisma";

type ActionResult = { ok: boolean; error?: string };

/** ปุ่ม "Sync ตอนนี้" — ข้าม debounce 24 ชม. เสมอ (คนกดเองแปลว่าอยากได้เดี๋ยวนี้) */
export async function runM365SyncNow(): Promise<ActionResult & { updated?: number }> {
  await requireAdmin();
  const r = await syncM365Licenses({ force: true });
  revalidatePath("/settings/m365-sync");
  revalidatePath("/settings");
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, updated: r.updated };
}

/** บันทึก mapping ทั้งชุด (แทนที่ทั้งหมด ไม่ merge) — หน้าตั้งค่าส่งค่าที่แก้แล้วทั้งก้อนมาเสมอ */
export async function saveM365SkuMapping(mapping: SkuMapping): Promise<ActionResult> {
  try {
    await requireAdmin();
    await prisma.appSetting.upsert({
      where: { key: M365_SKU_MAPPING_KEY },
      update: { value: JSON.stringify(mapping) },
      create: { key: M365_SKU_MAPPING_KEY, value: JSON.stringify(mapping) },
    });
    revalidatePath("/settings/m365-sync");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
