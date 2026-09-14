import "server-only";
import webpush from "web-push";
import { prisma } from "@/lib/prisma";

/**
 * ชั้นบาง ๆ ครอบไลบรารี web-push — ตั้งใจแยกจาก notify.ts (Discord/LINE/Telegram) เพราะ Web Push
 * ผูกกับ "อุปกรณ์/เบราว์เซอร์ที่สมัครรับ" ไม่ใช่ "ช่องทางกลางขององค์กร" คนละรูปแบบ config กันโดยสิ้นเชิง
 *
 * ต้องตั้ง 3 ตัวแปรแวดล้อม: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (mailto: หรือ https:)
 * ไม่ตั้ง = ฟีเจอร์นี้ปิดเงียบทั้งหมด (isPushConfigured() คืน false) — ดู CLAUDE.md § Environment Variables
 */
export function isPushConfigured(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

export function getVapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY ?? null;
}

let configured = false;
function ensureConfigured() {
  if (configured) return;
  if (!isPushConfigured()) throw new Error("Web Push ยังไม่ได้ตั้งค่า VAPID keys");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  configured = true;
}

export type WebPushPayload = { title: string; body: string; url?: string; tag?: string };

/**
 * ส่ง Web Push ไปทุกอุปกรณ์ที่อีเมลนี้เคยสมัครรับไว้ — เงียบทุกกรณี (ห้ามให้ push ที่ส่งไม่สำเร็จ
 * ทำให้ flow หลัก เช่น การบันทึกคำร้องใหม่ พังตาม) endpoint ที่ตายแล้ว (404/410) ลบทิ้งจาก DB ทันที
 * กันตารางโตค้างไม่จำกัดจากเบราว์เซอร์ที่เลิกใช้ไปแล้ว
 */
export async function sendPushToEmails(emails: string[], payload: WebPushPayload): Promise<void> {
  if (!isPushConfigured() || emails.length === 0) return;
  try {
    ensureConfigured();
  } catch {
    return;
  }
  const subs = await prisma.pushSubscription.findMany({
    where: { userEmail: { in: emails, mode: "insensitive" } },
  });
  if (subs.length === 0) return;

  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body
        );
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        }
        // error อื่น (เช่น เน็ตล่มชั่วคราว) ปล่อยผ่านเงียบ ๆ — ไม่ retry ที่นี่
      }
    })
  );
}
