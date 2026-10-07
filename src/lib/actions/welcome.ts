"use server";

import { getOperatorCard, requireAuth } from "./_session";
import type { OperatorCard } from "./_session";
import { loadMyWork } from "@/lib/my-work";
import type { MyWork } from "@/lib/my-work.pure";

/**
 * การ์ดต้อนรับหลังล็อกอิน — ดึงตอนที่จะโชว์จริงเท่านั้น
 *
 * เดิม layout ของ (main) เรียก getOperatorCard() ทุกครั้งที่เปลี่ยนหน้า (~110 route)
 * = 1 Prisma query + 1 Supabase Storage call ต่อการกดเปลี่ยนหน้าหนึ่งครั้ง
 * ทั้งที่ WelcomeToast ทิ้งค่านี้ไปเกือบทุกครั้ง (มันเช็ค sessionStorage ว่าเพิ่งล็อกอินไหม
 * ซึ่งเป็นจริงครั้งเดียวต่อการล็อกอิน) — ย้ายมาให้ client เรียกหลังผ่านเช็คนั้นแล้ว
 *
 * work = งานที่รอผู้ใช้คนนี้อยู่ (2569-10-07) — ทุกตัวนับผูกกับผู้ที่ล็อกอินเอง ไม่รับอีเมลจาก client
 * ถ้าดึงงานไม่สำเร็จ การ์ดยังขึ้นได้โดยไม่มีรายการงาน (work = null) ไม่ให้การต้อนรับพังเพราะตัวนับ
 */
export async function getWelcomeCard(): Promise<{ card: OperatorCard; work: MyWork | null } | null> {
  const op = await requireAuth();
  const [card, work] = await Promise.all([
    getOperatorCard(),
    loadMyWork(op).catch((e) => {
      console.error("[welcome] loadMyWork failed", e);
      return null;
    }),
  ]);
  return card ? { card, work } : null;
}
