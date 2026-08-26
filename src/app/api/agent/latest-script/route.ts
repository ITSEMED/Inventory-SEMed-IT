import { NextRequest, NextResponse } from "next/server";
import { renderAgentScript, AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { verifyAgentAuth, isAgentRateLimited } from "@/lib/agent-computers/auth";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { getCurrentAgentSecret } from "@/lib/agent-computers/shared-secret";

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

  const { ok } = await verifyAgentAuth(request, deviceUid);
  if (!ok) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const secret = await getCurrentAgentSecret();

  const serverUrl =
    (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "") ||
    `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`;

  const script = renderAgentScript({ serverUrl, sharedSecret: secret, agentVersion: AGENT_CURRENT_VERSION });

  return new NextResponse(script, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
