import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { verifyAgentAuth, isAgentRateLimited } from "@/lib/agent-computers/auth";
import { AGENT_ENROLLMENT } from "@/lib/agent-computers/enrollment";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { IP_SCAN_LIMITS, parseScanPayload } from "@/lib/ip-scanner/payload";
import { ingestScan } from "@/lib/ip-scanner/ingest";
import { netsForScanner } from "@/lib/ip-scanner/vlans";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * รับผลสแกน IP จากเครื่องสแกน (Agent บนเครื่องที่ตั้งเป็น isNetworkScanner — หน้า /tools/ip-scanner)
 * 1 รอบสแกน = 1 คำขอ (rate limit 30 ครั้ง/5 นาทีใช้ร่วมกันทั้งออฟฟิศ — auth.ts)
 * รับเฉพาะเครื่องที่อนุมัติแล้วและถูกตั้งเป็นเครื่องสแกน — เครื่องอื่นที่ถือ token ได้ก็ยัดข้อมูลเครือข่ายปลอมไม่ได้
 */
export async function POST(request: NextRequest) {
  if (isAgentRateLimited(request)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }
  if (Number(request.headers.get("content-length") ?? "0") > IP_SCAN_LIMITS.maxBodyBytes) {
    return NextResponse.json({ success: false, error: "payload too large" }, { status: 413 });
  }
  // อ่านเป็นข้อความก่อนแล้ววัดซ้ำ — คำขอแบบ chunked ไม่มี content-length
  const text = await request.text();
  if (text.length > IP_SCAN_LIMITS.maxBodyBytes) {
    return NextResponse.json({ success: false, error: "payload too large" }, { status: 413 });
  }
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

  const device = await prisma.agentDevice.findUnique({ where: { deviceUid }, select: { id: true, enrollmentStatus: true, isNetworkScanner: true, scanSiteId: true, scanPrefix: true } });
  if (!device || device.enrollmentStatus !== AGENT_ENROLLMENT.approved || !device.isNetworkScanner) {
    return NextResponse.json({ success: false, error: "not the network scanner" }, { status: 403 });
  }

  // วงที่เครื่องนี้ดูแล (โรงพยาบาล 3 วง / สาขา 1 วง) — เครื่องของสาขาส่งผลของวงอื่นมาก็ถูกทิ้ง
  const nets = netsForScanner(device.scanPrefix, device.scanSiteId);
  const parsed = parseScanPayload(body, nets);
  if (!parsed.ok) return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });

  try {
    const result = await ingestScan(device.id, parsed.value, nets);
    // หน้าไม่ได้ใช้ Data Cache (คิดสถานะสดทุกครั้ง) จึงไม่มี tag ให้ล้าง — แค่เตะหน้าที่เปิดค้างให้โหลดใหม่
    // (PHASE 2: แจ้งเตือนเครื่องไม่รู้จักตัวใหม่ — ต่อจาก result.created ที่นี่ ตามรายการไฟล์ "หมวดแจ้งเตือน" ใน CLAUDE.md)
    scheduleRefresh("ip-scanner");
    return NextResponse.json({ success: true, latestVersion: AGENT_CURRENT_VERSION, issuedSecret: auth.issuedSecret, ...result });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "ingest failed" }, { status: 500 });
  }
}
