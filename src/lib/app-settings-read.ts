import { prisma } from "@/lib/prisma";

/**
 * อ่านค่าตั้งค่าตาม key ที่ขอ → คืน Record (key→value|null)
 * ไม่คุมสิทธิ์ตรงนี้โดยตั้งใจ — ผู้เรียกคือ (1) หน้าสาธารณะที่ hardcode เฉพาะ key ข้อความ (track/report-issue)
 * (2) หน้า/lib ภายในที่มี auth ของตัวเองที่ชั้น page (3) cron ที่ไม่มี session ผู้ใช้ (ใส่ requireAuth แล้ว cron พัง)
 * เดิมอยู่ใน actions/app-settings.ts ("use server") ซึ่งทุก export เป็น endpoint ที่เบราว์เซอร์เรียกได้ —
 * ถ้าวันหนึ่งมีไฟล์ client import เข้าไป ใครก็อ่านค่าตั้งได้ทุกคีย์ จึงย้ายมาไฟล์ธรรมดาที่ import ได้เฉพาะฝั่ง server
 */
export async function getAppSettings(keys: string[]): Promise<Record<string, string | null>> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } } });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(keys.map((k) => [k, map[k] ?? null]));
}
