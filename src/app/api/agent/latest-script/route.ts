import { NextRequest, NextResponse } from "next/server";
import { renderAgentScript, AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { verifyAgentAuth, isAgentRateLimited } from "@/lib/agent-computers/auth";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { getCurrentAgentSecret } from "@/lib/agent-computers/shared-secret";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * ให้ agent ที่ติดตั้งแล้วดึงสคริปต์เวอร์ชันล่าสุดไปทับไฟล์ตัวเอง (self-update) — เรียกจาก
 * Invoke-SelfUpdate ใน agent-script-template.ts เมื่อ heartbeat/full-scan ตอบกลับมาว่ามีเวอร์ชันใหม่กว่า
 *
 * ฝัง secret กลางล่าสุด (ตัวที่หมุนอยู่ตอนนี้ — ดู shared-secret.ts) ทุกครั้ง เหมือนตอนดาวน์โหลดครั้งแรก —
 * เครื่องที่ graduate ไปใช้ token เฉพาะเครื่องแล้วจะไม่ใช้ค่านี้อยู่ดี (Get-EffectiveSecret ในสคริปต์
 * เลือกไฟล์ device-secret.txt ก่อนเสมอ) จึง "ปลอดภัย" ที่จะฝัง secret กลางซ้ำได้โดยไม่กระทบเครื่องที่ graduate แล้ว
 */
export async function GET(request: NextRequest) {
  if (isAgentRateLimited(request)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  const deviceUid = clamp(request.nextUrl.searchParams.get("deviceUid"), L.deviceUid);
  if (!deviceUid) {
    return NextResponse.json({ error: "deviceUid is required" }, { status: 400 });
  }

  // อ่านก่อน verify — verifyAgentAuth อาจ graduate เครื่องที่มาด้วย secret กลางในคำขอนี้เอง (ต้องยังได้ secret กลางกลับไป)
  const device = await prisma.agentDevice.findUnique({ where: { deviceUid }, select: { deviceSecretHash: true } });
  const { ok } = await verifyAgentAuth(request, deviceUid);
  if (!ok) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // เครื่องที่ graduate แล้ว (มี token เฉพาะเครื่อง) ไม่ใช้ secret กลางอีกเลย — เดิมฝัง secret กลางล่าสุดให้ทุกครั้ง
  // ทำให้ใครก็ได้ที่อ่านไฟล์ token บนเครื่องใดเครื่องหนึ่งได้ (ผู้ใช้ทั่วไปอ่าน C:\ProgramData ได้) ขอ secret ตัวใหม่ได้ตลอด
  // การหมุน secret ทุก 7 วันจึงไม่มีผล · เครื่องที่ยังใช้ secret กลางอยู่ยังได้ตัวใหม่ตามเดิม (ต้องใช้ตอนหมุน)
  const secret = device?.deviceSecretHash ? "" : await getCurrentAgentSecret();

  const serverUrl =
    (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "") ||
    `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`;

  const script = renderAgentScript({ serverUrl, sharedSecret: secret, agentVersion: AGENT_CURRENT_VERSION });

  return new NextResponse(script, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
