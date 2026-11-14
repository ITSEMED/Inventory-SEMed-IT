import "server-only";
import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getValidAgentSecrets } from "@/lib/agent-computers/shared-secret";
import { AGENT_ENROLLMENT, MAX_PENDING_AGENT_DEVICES } from "@/lib/agent-computers/enrollment";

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
 * เช็ก auth ต่อเครื่อง (deviceUid) — สองแบบ แต่ไม่ใช่ "คู่กัน" อีกต่อไป:
 * 1) token เฉพาะเครื่อง (AgentDevice.deviceSecretHash) ถ้ามีแล้ว — ตรวจแบบ hash compare
 * 2) secret กลางที่หมุนอัตโนมัติทุก 7 วัน (ดู shared-secret.ts) — ใช้ได้เฉพาะตอนเครื่องยังไม่เคย
 *    "graduate" (deviceSecretHash เป็น null) เท่านั้น เพื่อปิดช่องโหว่: ถ้า secret กลางยังใช้แทน token
 *    เฉพาะเครื่องได้ตลอดไป ใครก็ตามที่อ่าน secret กลางออกมาจากเครื่องใดเครื่องหนึ่งที่ติดตั้งแล้ว
 *    (ไฟล์ .ps1 ใน C:\ProgramData ใครก็อ่านได้) จะปลอมเป็น deviceUid ของเครื่องอื่นได้ตลอดกาล
 *    (ดู docs การตรวจสอบ 2569-08-26) — การหมุน secret เพิ่มอีกชั้นให้ secret ที่หลุดไปมีอายุใช้งานจำกัด
 *    เอง (getValidAgentSecrets คืนทั้ง secret ล่าสุด + ที่ยังอยู่ใน grace period)
 *
 * เครื่องที่ยังไม่มี token เฉพาะเครื่อง (deviceSecretHash เป็น null) และ auth ผ่านด้วย secret กลาง
 * จะได้ token ใหม่ mint กลับไปให้ (issuedSecret) — ให้ caller ใส่ลง response แล้ว agent เก็บไว้ใช้ต่อเอง
 * ไม่ mint ตอนเครื่องยังไม่เคยมีแถวในตาราง (ติดต่อครั้งแรก) เพราะแถวยังไม่ถูกสร้าง (upsert เกิดหลัง auth
 * ใน route) — ปล่อยให้รอบถัดไป (เครื่องมีแถวแล้ว) mint แทน กัน token หลุดไปแบบไม่มีที่เก็บ
 *
 * เครื่องที่ graduate ไปแล้วแต่ token เฉพาะเครื่องหาย (รีเซ็ต/ลง Windows ใหม่) จะถูกปฏิเสธถาวรจนกว่า
 * แอดมินจะกด "รีเซ็ต token" ให้ (resetAgentDeviceSecret ใน src/lib/actions/agent-computers.ts)
 * ซึ่งจะ set deviceSecretHash กลับเป็น null ให้เครื่องนั้น graduate ใหม่รอบถัดไปได้
 */
/**
 * enrollment บอก caller ว่าเครื่องนี้อยู่ขั้นไหนของการลงทะเบียน (enrollment.ts):
 * "new" = ยังไม่มีแถว (caller ต้องเช็กเพดานคิวแล้วสร้างเป็น pending) · "pending" = รอแอดมินอนุมัติ · "approved" = ปกติ
 * เครื่องที่ถูกปฏิเสธ (rejected) ไม่ผ่านด่านนี้เลย
 */
export type AgentAuthResult =
  | { ok: false }
  | { ok: true; issuedSecret?: string; enrollment: "new" | "pending" | "approved"; /** heartbeat ครั้งก่อน (null = ไม่เคย/เครื่องใหม่) — heartbeat ใช้ข้ามการจดช่องรายชั่วโมงซ้ำ */ lastHeartbeatAt: Date | null };

export async function verifyAgentAuth(
  request: NextRequest,
  deviceUid: string
): Promise<AgentAuthResult> {
  const auth = request.headers.get("authorization") ?? "";
  const match = auth.match(/^Bearer (.+)$/);
  if (!match) return { ok: false };
  const token = match[1];

  const device = await prisma.agentDevice.findUnique({
    where: { deviceUid },
    select: { deviceSecretHash: true, enrollmentStatus: true, lastHeartbeatAt: true },
  });
  if (device?.enrollmentStatus === AGENT_ENROLLMENT.rejected) return { ok: false };
  const enrollment = !device ? "new" : device.enrollmentStatus === AGENT_ENROLLMENT.approved ? "approved" : "pending";
  const lastHeartbeatAt = device?.lastHeartbeatAt ?? null;

  if (device?.deviceSecretHash) {
    if (timingSafeStringEqual(hashToken(token), device.deviceSecretHash)) {
      return { ok: true, enrollment, lastHeartbeatAt };
    }
    // graduate แล้ว — secret กลางใช้แทนไม่ได้อีกต่อไป (กัน spoofing ข้ามเครื่อง)
    return { ok: false };
  }

  const validSharedSecrets = await getValidAgentSecrets();
  const matchedShared = validSharedSecrets.some((s) => timingSafeStringEqual(token, s));
  if (matchedShared) {
    if (device) {
      const issued = generateDeviceSecret();
      await prisma.agentDevice.update({ where: { deviceUid }, data: { deviceSecretHash: hashToken(issued) } });
      return { ok: true, issuedSecret: issued, enrollment, lastHeartbeatAt };
    }
    return { ok: true, enrollment, lastHeartbeatAt };
  }

  return { ok: false };
}

/** เครื่องใหม่ (enrollment "new") สร้างแถว pending ได้ไหม — false = คิวรออนุมัติเต็ม (ดู MAX_PENDING_AGENT_DEVICES) */
export async function canEnrollNewAgentDevice(): Promise<boolean> {
  const pending = await prisma.agentDevice.count({ where: { enrollmentStatus: AGENT_ENROLLMENT.pending } });
  return pending < MAX_PENDING_AGENT_DEVICES;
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
