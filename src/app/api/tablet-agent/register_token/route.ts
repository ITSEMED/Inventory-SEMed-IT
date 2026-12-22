import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAgentRateLimited } from "@/lib/agent-computers/auth";
import { verifyTabletAgent } from "@/lib/tablet/agent-auth";
import { clampText, ensureTabletDevice } from "@/lib/tablet/agent-ingest";

export const runtime = "nodejs";
export const maxDuration = 15;

const MAX_BODY_BYTES = 8 * 1024;

/**
 * แอปบนเครื่องแท็บเล็ตลงทะเบียน/อัปเดต FCM token — ไม่มี user session (proxy.ts ปล่อยผ่าน `/api/tablet-agent/`)
 * ยืนยันตัวด้วย device key (TABLET_AGENT_KEYS) ในตัว route · สัญญาเดิม: { serialNumber, fcmToken }
 * ไม่พบ serial → เพิ่มเครื่องใหม่เข้าทะเบียน (สถานะ ว่าง) เหมือนระบบเดิม
 */
export async function POST(request: NextRequest) {
  if (isAgentRateLimited(request)) return NextResponse.json({ success: false, error: "rate limited" }, { status: 429 });
  if (!verifyTabletAgent(request)) return NextResponse.json({ success: false, error: "unauthorized" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: "payload too large" }, { status: 413 });
  }
  let body: { serialNumber?: unknown; fcmToken?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid json" }, { status: 400 });
  }
  const serialNumber = clampText(body.serialNumber, 100);
  const fcmToken = clampText(body.fcmToken, 4096);
  if (!serialNumber || !fcmToken) return NextResponse.json({ success: false, error: "serialNumber and fcmToken are required" }, { status: 400 });

  try {
    const assetId = await ensureTabletDevice(serialNumber, fcmToken);
    await prisma.assetTabletDevice.update({ where: { assetId }, data: { fcmToken } });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("tablet register_token failed", e);
    return NextResponse.json({ success: false, error: "server error" }, { status: 500 });
  }
}
