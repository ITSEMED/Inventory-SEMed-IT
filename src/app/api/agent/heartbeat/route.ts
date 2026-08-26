import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { verifyAgentAuth, isAgentRateLimited } from "@/lib/agent-computers/auth";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";

export const runtime = "nodejs";
export const maxDuration = 15;

/** ตัดค่า % ที่มาจาก agent ให้อยู่ในช่วง 0-100 เสมอ — เผื่อ WMI อ่านค่าเพี้ยนชั่วขณะ (เช่นช่วง boot) */
function clampPercent(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : undefined;
}

/**
 * รับ heartbeat จาก Agent Computers (สคริปต์บนเครื่องพนักงาน) — ทุก ~20-30 นาที.
 * Fail-closed ด้วย token ต่อเครื่องหรือ AGENT_REPORT_SECRET กลาง (ดู verifyAgentAuth) — ไม่มี user session เกี่ยวข้อง.
 */
export async function POST(request: NextRequest) {
  if (isAgentRateLimited(request)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  let body: { deviceUid?: string; hostname?: string; ipAddress?: string; agentVersion?: string; ramUsedPercent?: number; cpuUsedPercent?: number };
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
  // ค่านี้เปลี่ยนตลอดเวลา ต่างจากสเปกเครื่อง — เก็บทับค่าล่าสุดทุก heartbeat ไม่ต้องมีประวัติ
  // เผื่อ Agent รุ่นเก่า (ก่อน 1.4.0) ที่ยังไม่ส่งค่านี้มา — undefined ก็ไม่แตะคอลัมน์เดิม (ไม่ล้างเป็น null)
  const ramUsedPercent = clampPercent(body.ramUsedPercent);
  const cpuUsedPercent = clampPercent(body.cpuUsedPercent);

  const { ok, issuedSecret } = await verifyAgentAuth(request, deviceUid);
  if (!ok) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const device = await prisma.agentDevice.upsert({
      where: { deviceUid },
      update: {
        hostname, ipAddress, agentVersion, lastHeartbeatAt: new Date(),
        ...(ramUsedPercent !== undefined ? { ramUsedPercent } : {}),
        ...(cpuUsedPercent !== undefined ? { cpuUsedPercent } : {}),
      },
      create: { deviceUid, hostname, ipAddress, agentVersion, lastHeartbeatAt: new Date(), ramUsedPercent, cpuUsedPercent },
    });

    const hourBucket = new Date();
    hourBucket.setMinutes(0, 0, 0);
    await prisma.agentHeartbeatBucket.upsert({
      where: { deviceId_hourBucket: { deviceId: device.id, hourBucket } },
      update: {},
      create: { deviceId: device.id, hourBucket },
    });

    return NextResponse.json({ success: true, latestVersion: AGENT_CURRENT_VERSION, issuedSecret });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "heartbeat failed" },
      { status: 500 }
    );
  }
}
