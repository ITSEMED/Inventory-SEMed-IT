import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { verifyAgentSecret, isAgentRateLimited } from "@/lib/agent-computers/auth";

export const runtime = "nodejs";
export const maxDuration = 15;

/**
 * รับ heartbeat จาก Agent Computers (สคริปต์บนเครื่องพนักงาน) — ทุก ~20-30 นาที.
 * Fail-closed ด้วย AGENT_REPORT_SECRET เหมือน cron/notify — ไม่มี user session เกี่ยวข้อง.
 */
export async function POST(request: NextRequest) {
  if (!verifyAgentSecret(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (isAgentRateLimited(request)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  let body: { deviceUid?: string; hostname?: string; ipAddress?: string; agentVersion?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid json" }, { status: 400 });
  }

  // clamp ทุกค่าที่มาจาก agent ก่อนแตะ DB (ดู limits.ts)
  const deviceUid = clamp(body.deviceUid, L.deviceUid);
  const hostname = clamp(body.hostname, L.hostname);
  const ipAddress = clamp(body.ipAddress, L.ipAddress);
  const agentVersion = clamp(body.agentVersion, L.agentVersion);
  if (!deviceUid || !hostname) {
    return NextResponse.json({ success: false, error: "deviceUid and hostname are required" }, { status: 400 });
  }

  try {
    const device = await prisma.agentDevice.upsert({
      where: { deviceUid },
      update: { hostname, ipAddress, agentVersion, lastHeartbeatAt: new Date() },
      create: { deviceUid, hostname, ipAddress, agentVersion, lastHeartbeatAt: new Date() },
    });

    const hourBucket = new Date();
    hourBucket.setMinutes(0, 0, 0);
    await prisma.agentHeartbeatBucket.upsert({
      where: { deviceId_hourBucket: { deviceId: device.id, hourBucket } },
      update: {},
      create: { deviceId: device.id, hourBucket },
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "heartbeat failed" },
      { status: 500 }
    );
  }
}
