"use server";

import { prisma } from "@/lib/prisma";
import { requireAuth } from "./_session";
import { isKnownPushEndpoint } from "@/lib/push-endpoint";

export type PushSubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
};

/** เก็บ/อัปเดต subscription ของเบราว์เซอร์นี้ — endpoint unique ต่อเบราว์เซอร์/อุปกรณ์จริง (ค่าเดิม
 *  ถ้าสมัครซ้ำ) upsert กันชนกรณี subscribe ซ้ำจากเครื่องเดิม */
export async function subscribePush(input: PushSubscriptionInput): Promise<void> {
  const op = await requireAuth();
  if (!input.endpoint || !input.p256dh || !input.auth) throw new Error("ข้อมูล subscription ไม่ครบ");
  // endpoint คือที่ที่ server จะ POST ไปตอนส่งแจ้งเตือน — รับเฉพาะ push service ของเบราว์เซอร์จริง กันใส่ URL ภายในมาให้ยิงแทน
  if (!isKnownPushEndpoint(input.endpoint)) throw new Error("ไม่รองรับ push service นี้");
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: {
      userEmail: op.email!,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
    },
    update: {
      userEmail: op.email!, // เผื่อคนละอีเมลล็อกอินซ้อนบนเบราว์เซอร์เดิม — endpoint ตามเบราว์เซอร์ล่าสุดเสมอ
      userAgent: input.userAgent?.slice(0, 300) ?? null,
    },
  });
}

/** ยกเลิกรับ push จากเบราว์เซอร์นี้ (กดปิดสวิตช์ หรือ push subscription หมดอายุฝั่งเบราว์เซอร์เอง) */
export async function unsubscribePush(endpoint: string): Promise<void> {
  await requireAuth();
  await prisma.pushSubscription.deleteMany({ where: { endpoint } });
}

/** เบราว์เซอร์นี้เคยสมัคร push ไว้ในระบบแล้วหรือยัง — ใช้ sync สถานะสวิตช์ตอนโหลดหน้า /profile */
export async function isEndpointSubscribed(endpoint: string): Promise<boolean> {
  await requireAuth();
  if (!endpoint) return false;
  const row = await prisma.pushSubscription.findUnique({ where: { endpoint }, select: { id: true } });
  return !!row;
}
