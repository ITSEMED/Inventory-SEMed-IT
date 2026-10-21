import { NextResponse } from "next/server";

/**
 * "ยังใช้งานอยู่" จากเบราว์เซอร์ (idle-logout.tsx) — ตัว route ไม่ทำอะไร งานจริงอยู่ที่ proxy:
 * คำขอนี้ผ่าน proxy ซึ่งตรวจ/ต่ออายุคุกกี้ idle ที่เซ็นลายเซ็นไว้ (idle-cookie.ts) และตอบ 401 แทนเมื่อหมดเวลาแล้ว
 * ไม่อยู่ใน allowlist สาธารณะของ proxy โดยตั้งใจ — ไม่ล็อกอิน = ถูก redirect ไป /login เหมือนหน้าอื่น
 */
export function POST() {
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
