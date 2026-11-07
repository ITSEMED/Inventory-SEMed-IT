"use server";

import { cookies, headers } from "next/headers";
import { clientInfoFromHeaders, encodeClientInfo } from "@/lib/client-info.pure";
import { prisma } from "@/lib/prisma";
import { createClient } from "@/lib/supabase/server";
import { REMEMBER_COOKIE, REMEMBER_COOKIE_OPTIONS, makeRememberCookie, sessionIdFromClaims } from "@/lib/idle-cookie";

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
const MAX_FAILURES_PER_EMAIL = 8; // ครบแล้วล็อกบัญชีนี้จนกว่าจะพ้นหน้าต่างเวลา
// เดิมนับ IP รวมกับ email ในเงื่อนไข OR เดียว เพดานเดียวกัน (8) — โรงพยาบาลมีหลายสาขา พนักงาน
// จำนวนมากมักอยู่หลัง NAT/proxy เดียวกัน (IP เดียวกันออกเน็ต) คนเดียวพิมพ์รหัสผิด 8 ครั้ง (เช่น
// ลืม caps lock) จะ "ล็อกทุกคนที่อยู่หลัง IP เดียวกัน" ทั้งอาคารโดยไม่ต้องมีผู้โจมตีเลย — แยกเพดาน
// IP ให้สูงกว่ามาก (แค่กัน credential-stuffing กระจายหลาย email จาก IP เดียว ไม่ใช่ hard-block คนทั่วไป)
const MAX_FAILURES_PER_IP = 40;

/** เหตุผลเดียวกับ report-issue/procurement-request/loan-request: x-real-ip ก่อน แล้วค่อย fallback
 *  ไปตัวขวาสุดของ x-forwarded-for (ไม่ใช่ซ้ายสุดซึ่งผู้เรียกปลอมเองได้ ใช้หลบ rate-limit ได้) —
 *  เดิมจุดนี้ใช้ตัวซ้ายสุด ไม่ตรงกับ pattern ที่เหลือของระบบทั้งที่เป็นจุดที่ sensitive ที่สุด */
async function clientIp(): Promise<string> {
  try {
    const h = await headers();
    const real = h.get("x-real-ip");
    if (real) return real.trim().slice(0, 60);
    const fwd = h.get("x-forwarded-for");
    if (fwd) {
      const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1].slice(0, 60);
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** ตรวจก่อนล็อกอิน: เกินเพดานความพยายามที่ล้มเหลวหรือยัง (นับ IP กับ email แยกเพดานกัน) */
async function isLocked(email: string): Promise<{ locked: boolean; retryAfterSec?: number }> {
  try {
    const ip = await clientIp();
    const since = new Date(Date.now() - WINDOW_MS);
    const em = email.trim().toLowerCase().slice(0, 120);
    const [byIp, byEmail] = await Promise.all([
      prisma.auditLog.findMany({
        where: { entity: "login_fail", createdAt: { gte: since }, entityRef: ip },
        select: { createdAt: true }, orderBy: { createdAt: "asc" }, take: MAX_FAILURES_PER_IP,
      }),
      em
        ? prisma.auditLog.findMany({
            where: { entity: "login_fail", createdAt: { gte: since }, byEmail: em },
            select: { createdAt: true }, orderBy: { createdAt: "asc" }, take: MAX_FAILURES_PER_EMAIL,
          })
        : Promise.resolve([]),
    ]);
    const hit = byIp.length >= MAX_FAILURES_PER_IP ? byIp : byEmail.length >= MAX_FAILURES_PER_EMAIL ? byEmail : null;
    if (hit) {
      const oldest = hit[0].createdAt.getTime();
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
      // อุปกรณ์ที่ใช้ล็อกอิน (หน้า /logs) — ล้างทิ้งเมื่อเก่ากว่า 12 เดือน (storage-gc)
      data: { entity: "login_fail", entityRef: ip, action: "view", byEmail: em, summary: "เข้าสู่ระบบไม่สำเร็จ", client: encodeClientInfo(clientInfoFromHeaders(await headers())) },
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
export async function signIn(email: string, password: string, remember = false): Promise<{ ok: boolean; error?: string }> {
  const em = email.trim().toLowerCase();
  const guard = await isLocked(em);
  if (guard.locked) {
    const mins = Math.ceil((guard.retryAfterSec ?? 900) / 60);
    return { ok: false, error: `พยายามเข้าสู่ระบบไม่สำเร็จหลายครั้งเกินไป กรุณาลองใหม่ในอีก ${mins} นาที` };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: em, password });
  if (error) {
    await recordLoginFailure(em);
    // ข้อความเดียวกันทั้งกรณีอีเมลไม่มีจริงและรหัสผิด — กัน account enumeration
    return { ok: false, error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
  }

  // "จดจำฉัน": ผูกคุกกี้กับ session_id ของ token ที่เพิ่งได้จาก Supabase · ไม่เปิดสวิตช์ = ล้างของรอบก่อนทิ้ง
  const store = await cookies();
  const payload = data.session?.access_token.split(".")[1];
  const value = remember && payload
    ? await makeRememberCookie(sessionIdFromClaims(JSON.parse(Buffer.from(payload, "base64url").toString())))
    : null;
  if (value) store.set(REMEMBER_COOKIE, value, REMEMBER_COOKIE_OPTIONS);
  else store.delete(REMEMBER_COOKIE);
  return { ok: true };
}
