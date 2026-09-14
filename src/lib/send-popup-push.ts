import "server-only";
import { popupRecipientsFor } from "@/lib/notify-preference";
import { sendPushToEmails, isPushConfigured } from "@/lib/push-vapid";
import { POPUP_CATEGORY_META, type PopupCategoryKey } from "@/lib/notify-popup";

/**
 * ยิง Web Push (แจ้งเตือนนอกเว็บ มุมขวาล่างจอ) ให้ทุกคนที่เปิดหมวดนี้ไว้ — เรียกจาก route handler
 * สาธารณะ (report-issue/design-request) ภายใน after() เสมอ (ดูบทเรียนเรื่อง fire-and-forget ที่
 * Vercel freeze function ก่อน fetch เสร็จ — ดูคอมเมนต์เดียวกันในไฟล์ที่เรียกใช้)
 *
 * เงียบทั้งก้อนถ้ายังไม่ได้ตั้ง VAPID env — ไม่ query อะไรเพิ่มเลยถ้าฟีเจอร์ยังปิดอยู่
 */
export async function sendPopupPush(category: PopupCategoryKey, opts: { title: string; body: string }): Promise<void> {
  if (!isPushConfigured()) return;
  try {
    const emails = await popupRecipientsFor(category);
    if (emails.length === 0) return;
    const meta = POPUP_CATEGORY_META[category];
    await sendPushToEmails(emails, { title: opts.title, body: opts.body, url: meta.href, tag: category });
  } catch {
    // แจ้งเตือนพังต้องไม่ทำให้คำร้อง/งานที่เพิ่งบันทึกสำเร็จดูเหมือนล้มเหลว
  }
}
