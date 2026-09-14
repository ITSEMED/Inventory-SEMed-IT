import "server-only";
import { getAppSettings } from "@/lib/actions/app-settings";
import { POPUP_CATEGORY_KEYS, type PopupCategoryKey } from "@/lib/notify-popup";
import { DEFAULT_PUSH_TEMPLATES, type PushTemplate } from "@/lib/push-template";

/** key เดียวเก็บทั้งก้อนเป็น JSON plain (ไม่เข้ารหัส — ไม่ใช่ secret) — ตัวเดียวกับที่
 *  `src/lib/actions/push-template.ts` (หน้าตั้งค่า) อ่าน/เขียน ห้ามเปลี่ยนชื่อ key เดี่ยวๆ */
export const PUSH_TEMPLATES_SETTING_KEY = "push_templates";

export function parsePushTemplatesRaw(raw: string | null | undefined): Partial<Record<PopupCategoryKey, PushTemplate>> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** ข้อความที่มีผลจริงตอนนี้ทุกหมวด (custom ถ้าแอดมินตั้งไว้ ไม่งั้น fallback ค่าเริ่มต้น) —
 *  เรียกจาก `send-popup-push.ts` ตอนจะยิง push จริง ไม่ผ่าน requireAdmin (ไม่ใช่ผู้ใช้เรียกตรง) */
export async function getEffectivePushTemplates(): Promise<Record<PopupCategoryKey, PushTemplate>> {
  const map = await getAppSettings([PUSH_TEMPLATES_SETTING_KEY]);
  const custom = parsePushTemplatesRaw(map[PUSH_TEMPLATES_SETTING_KEY]);
  const out = {} as Record<PopupCategoryKey, PushTemplate>;
  for (const key of POPUP_CATEGORY_KEYS) {
    out[key] = custom[key] ?? DEFAULT_PUSH_TEMPLATES[key];
  }
  return out;
}
