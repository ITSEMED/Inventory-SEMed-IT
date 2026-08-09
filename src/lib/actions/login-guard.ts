"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";

// Server-side brute-force throttle for login.
// เก็บความพยายามที่ล้มเหลวใน audit_logs (entity="login_fail") — DB-backed จึงทำงานข้ามหลาย instance บน Vercel.
//
// ⚠️ ความปลอดภัย — เหตุผลที่ "การตรวจรหัสผ่าน" ต้องอยู่ฝั่ง server (signIn ด้านล่าง):
// เดิมหน้า login เรียก supabase.auth.signInWithPassword() เองฝั่ง client แล้วค่อยเรียก
// recordLoginFailure(email) ที่ export ไว้ — แปลว่า "ล็อกอินพลาดหรือไม่" เชื่อคำบอกของ client ล้วน ๆ
// ใครก็ตามที่รู้อีเมลพนักงานจึงยิง action นั้นตรง ๆ 8 ครั้งเพื่อ **ล็อกคนนั้นออกจากระบบ 15 นาที** ได้
// (และยัดขยะลง audit_logs ได้ไม่จำกัด) — ตอนนี้มีแต่ signIn ที่นับ failure ได้ และมันนับก็ต่อเมื่อ
// Supabase ปฏิเสธรหัสผ่านจริง ๆ เท่านั้น ปลอมจากภายนอกไม่ได้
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
async function isLocked(email: string): Promise<{ locked: boolean; retryAfterSec?: number }> {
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

/**
 * บันทึกความพยายามล็อกอินที่ล้มเหลว 1 ครั้ง
 * ❗ ห้าม export — ต้องเรียกได้จาก signIn() ในไฟล์นี้เท่านั้น (ดูคอมเมนต์หัวไฟล์)
 */
async function recordLoginFailure(email: string): Promise<void> {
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

/**
 * เข้าสู่ระบบ — ตรวจเพดานความพยายาม → ตรวจรหัสผ่านกับ Supabase → นับ failure ถ้าผิด
 * ทั้งสามขั้นอยู่ฝั่ง server ทั้งหมด client จึงโกหกไม่ได้ว่า "พลาด" หรือ "ผ่าน"
 * cookie ของ session ถูกเซ็ตผ่าน cookie adapter ของ @supabase/ssr ใน createClient()
 */
export async function signIn(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const em = email.trim().toLowerCase();
  const guard = await isLocked(em);
  if (guard.locked) {
    const mins = Math.ceil((guard.retryAfterSec ?? 900) / 60);
    return { ok: false, error: `พยายามเข้าสู่ระบบไม่สำเร็จหลายครั้งเกินไป กรุณาลองใหม่ในอีก ${mins} นาที` };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: em, password });
  if (error) {
    await recordLoginFailure(em);
    // ข้อความเดียวกันทั้งกรณีอีเมลไม่มีจริงและรหัสผิด — กัน account enumeration
    return { ok: false, error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
  }
  return { ok: true };
}
