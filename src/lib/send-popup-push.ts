import "server-only";
import { popupRecipientsFor } from "@/lib/notify-preference";
import { sendPushToEmails, isPushConfigured } from "@/lib/push-vapid";
import { POPUP_CATEGORY_META, type PopupCategoryKey } from "@/lib/notify-popup";
import { renderPushTemplate } from "@/lib/push-template";
import { getEffectivePushTemplates } from "@/lib/push-template-store";

/**
 * ยิง Web Push (แจ้งเตือนนอกเว็บ มุมขวาล่างจอ) ให้ทุกคนที่เปิดหมวดนี้ไว้ — เรียกจาก route handler
 * สาธารณะ (report-issue/design-request) ภายใน after() เสมอ (ดูบทเรียนเรื่อง fire-and-forget ที่
 * Vercel freeze function ก่อน fetch เสร็จ — ดูคอมเมนต์เดียวกันในไฟล์ที่เรียกใช้)
 *
 * เงียบทั้งก้อนถ้ายังไม่ได้ตั้ง VAPID env — ไม่ query อะไรเพิ่มเลยถ้าฟีเจอร์ยังปิดอยู่
 *
 * `vars` คือค่าดิบ (requestNo/name/detail) — ข้อความจริงประกอบจากแม่แบบที่แอดมินตั้งไว้ที่
 * `/settings/notify-channels` (ตั้งได้เอง ดู `src/lib/actions/push-template.ts`) ไม่ตั้งเอง = ใช้ค่า
 * เริ่มต้นใน `DEFAULT_PUSH_TEMPLATES` — ผู้เรียกห้ามประกอบ title/body เองอีก (เคยทำแบบนั้นมาก่อน
 * ตอนยังไม่มีฟีเจอร์นี้ ตอนนี้ทุก caller ต้องส่งแค่ vars ดิบเข้ามา)
 */
export async function sendPopupPush(category: PopupCategoryKey, vars: Record<string, string>): Promise<void> {
  if (!isPushConfigured()) return;
  try {
    const emails = await popupRecipientsFor(category);
    if (emails.length === 0) return;
    const meta = POPUP_CATEGORY_META[category];
    const templates = await getEffectivePushTemplates();
    const { title, body } = renderPushTemplate(templates[category], vars);
    await sendPushToEmails(emails, { title, body, url: meta.href, tag: category });
  } catch {
    // แจ้งเตือนพังต้องไม่ทำให้คำร้อง/งานที่เพิ่งบันทึกสำเร็จดูเหมือนล้มเหลว
  }
}
