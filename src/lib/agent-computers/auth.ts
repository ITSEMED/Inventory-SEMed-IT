import "server-only";
import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

/** เช็ก Authorization: Bearer &lt;AGENT_REPORT_SECRET&gt; แบบ constant-time — เดิมใช้ `!==` string compare
 *  ตรงๆ เปิดช่องทาง timing attack ทางทฤษฎี effort แก้ต่ำมากเทียบกับ endpoint ที่ secret ตัวเดียว
 *  ถูกแจกจ่ายไปทุกเครื่องในองค์กร (blast radius สูงกว่า secret อื่นที่อยู่ฝั่ง server ล้วน) */
export function verifyAgentSecret(request: NextRequest): boolean {
  const secret = process.env.AGENT_REPORT_SECRET;
  if (!secret) return false; // fail-closed
  const auth = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(auth);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false; // timingSafeEqual ต้องการความยาวเท่ากัน
  return crypto.timingSafeEqual(a, b);
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateDeviceSecret(): string {
  return crypto.randomBytes(32).toString("hex");
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * เช็ก auth ต่อเครื่อง (deviceUid) — รองรับสองแบบคู่กันชั่วคราว (grill 2569-08-25):
 * 1) token เฉพาะเครื่อง (AgentDevice.deviceSecretHash) ถ้ามีแล้ว — ตรวจแบบ hash compare
 * 2) AGENT_REPORT_SECRET กลาง (ของเดิม) — ยังรับต่อได้เผื่อไฟล์ token เฉพาะเครื่องหาย/รีเซ็ตเครื่อง
 *
 * เครื่องที่ยังไม่มี token เฉพาะเครื่อง (deviceSecretHash เป็น null) และ auth ผ่านด้วย secret กลาง
 * จะได้ token ใหม่ mint กลับไปให้ (issuedSecret) — ให้ caller ใส่ลง response แล้ว agent เก็บไว้ใช้ต่อเอง
 * ไม่ mint ตอนเครื่องยังไม่เคยมีแถวในตาราง (ติดต่อครั้งแรก) เพราะแถวยังไม่ถูกสร้าง (upsert เกิดหลัง auth
 * ใน route) — ปล่อยให้รอบถัดไป (เครื่องมีแถวแล้ว) mint แทน กัน token หลุดไปแบบไม่มีที่เก็บ
 */
export async function verifyAgentAuth(
  request: NextRequest,
  deviceUid: string
): Promise<{ ok: boolean; issuedSecret?: string }> {
  const auth = request.headers.get("authorization") ?? "";
  const match = auth.match(/^Bearer (.+)$/);
  if (!match) return { ok: false };
  const token = match[1];

  const device = await prisma.agentDevice.findUnique({
    where: { deviceUid },
    select: { deviceSecretHash: true },
  });

  if (device?.deviceSecretHash && timingSafeStringEqual(hashToken(token), device.deviceSecretHash)) {
    return { ok: true };
  }

  const sharedSecret = process.env.AGENT_REPORT_SECRET;
  if (sharedSecret && timingSafeStringEqual(token, sharedSecret)) {
    if (device && !device.deviceSecretHash) {
      const issued = generateDeviceSecret();
      await prisma.agentDevice.update({ where: { deviceUid }, data: { deviceSecretHash: hashToken(issued) } });
      return { ok: true, issuedSecret: issued };
    }
    return { ok: true };
  }

  return { ok: false };
}

function getClientIp(request: NextRequest): string {
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

// กันยิงรัว: จำกัด 30 request/5 นาที ต่อ IP — in-memory ต่ออินสแตนซ์เดียว (ไม่ครอบคลุมหลาย instance
// พร้อมกันบน serverless) แต่กันเคส secret รั่วแล้วมีคนยิงสคริปต์ลูปทดสอบ หรือ agent bug วนรายงานซ้ำได้
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX = 30;
const requestLog = new Map<string, number[]>();

export function isAgentRateLimited(request: NextRequest): boolean {
  const key = getClientIp(request);
  const now = Date.now();
  const recent = (requestLog.get(key) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  requestLog.set(key, recent);
  return recent.length > RATE_LIMIT_MAX;
}
