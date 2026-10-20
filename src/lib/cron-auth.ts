import { timingSafeEqual } from "node:crypto";

/**
 * ตรวจ Bearer ของ Vercel Cron แบบ fail-closed (ไม่ตั้ง CRON_SECRET = ปฏิเสธเสมอ)
 * เทียบแบบ constant-time — เดิมแต่ละ route ใช้ `!==` ตรง ๆ ซึ่งรั่วเวลาตามตำแหน่งตัวอักษรที่ผิด
 */
export function isCronAuthorized(authHeader: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authHeader) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(authHeader);
  return expected.length === got.length && timingSafeEqual(expected, got);
}
