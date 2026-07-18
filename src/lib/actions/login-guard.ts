"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

// Server-side brute-force throttle for the (client-side) Supabase login.
// เก็บความพยายามที่ล้มเหลวใน audit_logs (entity="login_fail") — DB-backed จึงทำงานข้ามหลาย instance บน Vercel.
const WINDOW_MS = 15 * 60 * 1000; // 15 นาที
const MAX_FAILURES = 8; // ครบแล้วล็อกจนกว่าจะพ้นหน้าต่างเวลา

async function clientIp(): Promise<string> {
  try {
    const h = await headers();
    const fwd = h.get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0].trim().slice(0, 60);
    return (h.get("x-real-ip") ?? "unknown").slice(0, 60);
  } catch {
    return "unknown";
  }
}

/** ตรวจก่อนล็อกอิน: เกินเพดานความพยายามที่ล้มเหลวหรือยัง (นับตาม IP หรือ email) */
export async function checkLoginGuard(email: string): Promise<{ locked: boolean; retryAfterSec?: number }> {
  try {
    const ip = await clientIp();
    const since = new Date(Date.now() - WINDOW_MS);
    const em = email.trim().toLowerCase().slice(0, 120);
    const recent = await prisma.auditLog.findMany({
      where: {
        entity: "login_fail",
        createdAt: { gte: since },
        OR: [{ entityRef: ip }, ...(em ? [{ byEmail: em }] : [])],
      },
      select: { createdAt: true },
      orderBy: { createdAt: "asc" },
      take: MAX_FAILURES,
    });
    if (recent.length >= MAX_FAILURES) {
      const oldest = recent[0].createdAt.getTime();
      const retryAfterSec = Math.max(1, Math.ceil((oldest + WINDOW_MS - Date.now()) / 1000));
      return { locked: true, retryAfterSec };
    }
    return { locked: false };
  } catch {
    // fail-open (อย่าล็อกคนออกเพราะระบบ log มีปัญหา) — Supabase ยังมี rate-limit ของตัวเองอยู่
    return { locked: false };
  }
}

/** บันทึกความพยายามล็อกอินที่ล้มเหลว 1 ครั้ง */
export async function recordLoginFailure(email: string): Promise<void> {
  try {
    const ip = await clientIp();
    const em = email.trim().toLowerCase().slice(0, 120) || null;
    await prisma.auditLog.create({
      data: { entity: "login_fail", entityRef: ip, action: "view", byEmail: em, summary: "เข้าสู่ระบบไม่สำเร็จ" },
    });
  } catch {
    /* ignore */
  }
}
