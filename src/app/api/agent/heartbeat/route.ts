import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 15;

/**
 * รับ heartbeat จาก Agent Computers (สคริปต์บนเครื่องพนักงาน) — ทุก ~20-30 นาที.
 * Fail-closed ด้วย AGENT_REPORT_SECRET เหมือน cron/notify — ไม่มี user session เกี่ยวข้อง.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.AGENT_REPORT_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: { deviceUid?: string; hostname?: string; ipAddress?: string; agentVersion?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid json" }, { status: 400 });
  }

  const { deviceUid, hostname, ipAddress, agentVersion } = body;
  if (!deviceUid || !hostname) {
    return NextResponse.json({ success: false, error: "deviceUid and hostname are required" }, { status: 400 });
  }

  try {
    await prisma.agentDevice.upsert({
      where: { deviceUid },
      update: {
        hostname,
        ipAddress: ipAddress ?? undefined,
        agentVersion: agentVersion ?? undefined,
        lastHeartbeatAt: new Date(),
      },
      create: {
        deviceUid,
        hostname,
        ipAddress: ipAddress ?? null,
        agentVersion: agentVersion ?? null,
        lastHeartbeatAt: new Date(),
      },
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "heartbeat failed" },
      { status: 500 }
    );
  }
}
