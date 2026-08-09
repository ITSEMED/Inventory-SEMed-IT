"use server";

import { getOperatorCard, requireAuth } from "./_session";
import type { OperatorCard } from "./_session";

/**
 * การ์ดต้อนรับหลังล็อกอิน — ดึงตอนที่จะโชว์จริงเท่านั้น
 *
 * เดิม layout ของ (main) เรียก getOperatorCard() ทุกครั้งที่เปลี่ยนหน้า (~110 route)
 * = 1 Prisma query + 1 Supabase Storage call ต่อการกดเปลี่ยนหน้าหนึ่งครั้ง
 * ทั้งที่ WelcomeToast ทิ้งค่านี้ไปเกือบทุกครั้ง (มันเช็ค sessionStorage ว่าเพิ่งล็อกอินไหม
 * ซึ่งเป็นจริงครั้งเดียวต่อการล็อกอิน) — ย้ายมาให้ client เรียกหลังผ่านเช็คนั้นแล้ว
 */
export async function getWelcomeCard(): Promise<OperatorCard | null> {
  await requireAuth();
  return getOperatorCard();
}
