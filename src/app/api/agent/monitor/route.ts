import { NextRequest, NextResponse, after } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { verifyAgentAuth, isAgentRateLimited } from "@/lib/agent-computers/auth";
import { AGENT_ENROLLMENT } from "@/lib/agent-computers/enrollment";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { MONITOR_PAYLOAD_LIMITS, parseMonitorPayload } from "@/lib/monitor/payload";
import { ingestMonitorResults, sendMonitorNotices } from "@/lib/monitor/ingest";
import { isMonitorProbe } from "@/lib/monitor/targets";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * รับผลตรวจบริการจากเครื่องสแกนของโรงพยาบาล (Agent -Mode monitor — หน้า /network/monitor)
 * รับเฉพาะเครื่องที่อนุมัติแล้วและเป็นเครื่องตรวจ (isMonitorProbe) · id ที่ไม่มีอยู่จริงถูกทิ้ง
 * ไม่มี Data Cache ให้ล้าง (หน้าอ่านสด) — เตะหน้าที่เปิดค้างให้โหลดใหม่ผ่าน realtime
 */
export async function POST(request: NextRequest) {
  if (isAgentRateLimited(request)) return NextResponse.json({ error: "rate limited" }, { status: 429 });
  if (Number(request.headers.get("content-length") ?? "0") > MONITOR_PAYLOAD_LIMITS.maxBodyBytes) {
    return NextResponse.json({ success: false, error: "payload too large" }, { status: 413 });
  }
  const text = await request.text();
  if (text.length > MONITOR_PAYLOAD_LIMITS.maxBodyBytes) return NextResponse.json({ success: false, error: "payload too large" }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ success: false, error: "invalid json" }, { status: 400 });
  }

  const deviceUid = clamp(body.deviceUid as string | undefined, L.deviceUid);
  if (!deviceUid) return NextResponse.json({ success: false, error: "deviceUid is required" }, { status: 400 });
  const auth = await verifyAgentAuth(request, deviceUid);
  if (!auth.ok) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const device = await prisma.agentDevice.findUnique({ where: { deviceUid }, select: { enrollmentStatus: true, isNetworkScanner: true, scanPrefix: true } });
  if (!device || device.enrollmentStatus !== AGENT_ENROLLMENT.approved || !isMonitorProbe(device)) {
    return NextResponse.json({ success: false, error: "not the monitor probe" }, { status: 403 });
  }

  const ids = await prisma.monitorService.findMany({ select: { id: true } });
  const parsed = parseMonitorPayload(body, new Set(ids.map((r) => r.id)));
  if (!parsed.ok) return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });

  try {
    const { saved, changed, notices } = await ingestMonitorResults(parsed.value, new Date());
    // สถานะเปลี่ยน = หมวดแจ้งเตือน serviceDown/ตัวนับกระดิ่งเปลี่ยน — Route Handler ใช้ updateTag ไม่ได้ (CLAUDE.md)
    if (changed) revalidateTag("dashboard-alerts", { expire: 0 });
    if (notices.length) after(() => sendMonitorNotices(notices));
    scheduleRefresh("service-monitor");
    return NextResponse.json({ success: true, latestVersion: AGENT_CURRENT_VERSION, issuedSecret: auth.issuedSecret, saved });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "ingest failed" }, { status: 500 });
  }
}
