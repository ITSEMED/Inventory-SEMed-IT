"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { getAppSettings } from "@/lib/app-settings-read";
import { POPUP_CATEGORY_KEYS, POPUP_CATEGORY_META, type PopupCategoryKey } from "@/lib/notify-popup";
import { DEFAULT_PUSH_TEMPLATES, isValidPushTemplateCategory, type PushTemplate } from "@/lib/push-template";
import { PUSH_TEMPLATES_SETTING_KEY, parsePushTemplatesRaw } from "@/lib/push-template-store";

export type PushTemplateRow = { category: PopupCategoryKey; label: string; template: PushTemplate; isCustom: boolean };

/** ข้อความปัจจุบันทุกหมวด + บอกว่าอันไหนแอดมินตั้งเองไว้ — สำหรับหน้า /settings/notify-channels */
export async function getPushTemplateRows(): Promise<PushTemplateRow[]> {
  await requireAdmin();
  const map = await getAppSettings([PUSH_TEMPLATES_SETTING_KEY]);
  const custom = parsePushTemplatesRaw(map[PUSH_TEMPLATES_SETTING_KEY]);
  return POPUP_CATEGORY_KEYS.map((key) => ({
    category: key,
    label: POPUP_CATEGORY_META[key].label,
    template: custom[key] ?? DEFAULT_PUSH_TEMPLATES[key],
    isCustom: !!custom[key],
  }));
}

/** บันทึกข้อความเฉพาะหมวดหนึ่ง — อ่าน-แก้-เขียนทับทั้งก้อนเสมอ (เก็บรวมเป็น JSON เดียว ตามแพทเทิร์น
 *  เดียวกับ `notify_discord_channels`) title/body ว่าง = ปฏิเสธ (ห้ามยิง push ว่างเปล่าออกไป) */
export async function savePushTemplate(category: string, title: string, body: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireAdmin();
    if (!isValidPushTemplateCategory(category)) return { ok: false, error: "ไม่รู้จักหมวดนี้" };
    if (!title.trim() || !body.trim()) return { ok: false, error: "กรอกหัวข้อและเนื้อหาให้ครบ" };
    const map = await getAppSettings([PUSH_TEMPLATES_SETTING_KEY]);
    const custom = parsePushTemplatesRaw(map[PUSH_TEMPLATES_SETTING_KEY]);
    const next = { ...custom, [category]: { title: title.trim().slice(0, 120), body: body.trim().slice(0, 300) } };
    await prisma.appSetting.upsert({
      where: { key: PUSH_TEMPLATES_SETTING_KEY },
      update: { value: JSON.stringify(next) },
      create: { key: PUSH_TEMPLATES_SETTING_KEY, value: JSON.stringify(next) },
    });
    await logAudit({ entity: "app_setting", entityRef: `push_template:${category}`, action: "update", byEmail: op.email, summary: `แก้ข้อความแจ้งเตือนนอกเว็บของหมวด "${POPUP_CATEGORY_META[category].label}"` });
    revalidatePath("/settings/notify-channels");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** กลับไปใช้ข้อความเริ่มต้นของหมวดนั้น (ลบ override ออกจาก JSON) */
export async function resetPushTemplate(category: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireAdmin();
    if (!isValidPushTemplateCategory(category)) return { ok: false, error: "ไม่รู้จักหมวดนี้" };
    const map = await getAppSettings([PUSH_TEMPLATES_SETTING_KEY]);
    const custom = parsePushTemplatesRaw(map[PUSH_TEMPLATES_SETTING_KEY]);
    delete custom[category];
    const value = Object.keys(custom).length > 0 ? JSON.stringify(custom) : null;
    await prisma.appSetting.upsert({
      where: { key: PUSH_TEMPLATES_SETTING_KEY },
      update: { value },
      create: { key: PUSH_TEMPLATES_SETTING_KEY, value },
    });
    await logAudit({ entity: "app_setting", entityRef: `push_template:${category}`, action: "update", byEmail: op.email, summary: `คืนข้อความแจ้งเตือนนอกเว็บของหมวด "${POPUP_CATEGORY_META[category].label}" เป็นค่าเริ่มต้น` });
    revalidatePath("/settings/notify-channels");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
