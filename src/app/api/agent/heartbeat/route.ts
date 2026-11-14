import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { verifyAgentAuth, isAgentRateLimited, canEnrollNewAgentDevice } from "@/lib/agent-computers/auth";
import { AGENT_ENROLLMENT } from "@/lib/agent-computers/enrollment";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { SCAN_DISPATCH_TIMEOUT_MS, netsForScanner } from "@/lib/ip-scanner/vlans";
import { monitorTargetsFor } from "@/lib/monitor/targets";
import { AGENT_HEARTBEAT_MINUTES } from "@/lib/agent-computers/thresholds.pure";

export const runtime = "nodejs";
export const maxDuration = 15;

/** ตัดค่า % ที่มาจาก agent ให้อยู่ในช่วง 0-100 เสมอ — เผื่อ WMI อ่านค่าเพี้ยนชั่วขณะ (เช่นช่วง boot) */
function clampPercent(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : undefined;
}

/**
 * รับ heartbeat จาก Agent Computers (สคริปต์บนเครื่องพนักงาน) — ทุก AGENT_HEARTBEAT_MINUTES นาที (ส่งค่านี้กลับไปให้สคริปต์ปรับงานตั้งเวลาเอง).
 * Fail-closed ด้วย token ต่อเครื่องหรือ AGENT_REPORT_SECRET กลาง (ดู verifyAgentAuth) — ไม่มี user session เกี่ยวข้อง.
 */
// heartbeat เป็น payload เล็กมาก (identity + %ตัวเลข) — 64KB เผื่อไว้กว้างๆ พอ
const MAX_BODY_BYTES = 64 * 1024;

export async function POST(request: NextRequest) {
  if (isAgentRateLimited(request)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: "payload too large" }, { status: 413 });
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

  const auth = await verifyAgentAuth(request, deviceUid);
  if (!auth.ok) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { issuedSecret } = auth;
  // เครื่องใหม่เข้าคิวรออนุมัติ (enrollment.ts) — คิวเต็ม = ไม่สร้างแถวเพิ่ม เครื่องจะลองใหม่รอบถัดไปเอง
  if (auth.enrollment === "new" && !(await canEnrollNewAgentDevice())) {
    return NextResponse.json({ error: "enrollment queue full" }, { status: 429 });
  }

  try {
    const device = await prisma.agentDevice.upsert({
      where: { deviceUid },
      update: {
        hostname, ipAddress, agentVersion, lastHeartbeatAt: new Date(),
        ...(ramUsedPercent !== undefined ? { ramUsedPercent } : {}),
        ...(cpuUsedPercent !== undefined ? { cpuUsedPercent } : {}),
      },
      create: { deviceUid, hostname, ipAddress, agentVersion, lastHeartbeatAt: new Date(), ramUsedPercent, cpuUsedPercent, enrollmentStatus: AGENT_ENROLLMENT.pending },
      select: { id: true, forceFullScanRequestedAt: true, enrollmentStatus: true, isNetworkScanner: true, scanRequestedAt: true, scanSiteId: true, scanPrefix: true },
    });
    if (device.enrollmentStatus !== AGENT_ENROLLMENT.approved) {
      // รออนุมัติ: บันทึกแค่ว่ายังติดต่อมา ไม่นับเข้ากราฟออนไลน์ และไม่สั่ง full scan (full-scan ของเครื่องที่ยังไม่อนุมัติก็เก็บแค่ข้อมูลระบุตัว)
      return NextResponse.json({ success: true, latestVersion: AGENT_CURRENT_VERSION, issuedSecret, forceFullScan: false, enrollment: device.enrollmentStatus, heartbeatMinutes: AGENT_HEARTBEAT_MINUTES });
    }

    // ถ้าแอดมินเคยกด "ขอสแกนข้อมูลล่าสุด" ไว้ (requestFullScan/requestFullScanAll) ส่งต่อให้ Agent
    // ครั้งเดียวแล้วรีเซ็ต (เหมือน issuedSecret/latestVersion) — ล้างเฉพาะตอนมี flag (นานๆ ครั้ง) ทางปกติ
    // จึงไม่ต้องอ่านแถวก่อนอีกรอบ · เทียบกับค่าที่อ่านได้ กันไปล้างคำขอใหม่ที่แอดมินกดเข้ามาระหว่างนี้
    const requestedAt = device.forceFullScanRequestedAt;
    const forceFullScan = requestedAt != null;
    if (requestedAt) {
      await prisma.agentDevice.updateMany({ where: { id: device.id, forceFullScanRequestedAt: requestedAt }, data: { forceFullScanRequestedAt: null } });
    }
    // เครื่องสแกน IP (หน้า /tools/ip-scanner): scanner = ให้สคริปต์ลง/ถอนงานตั้งเวลาสแกนเอง · scanNow = มีคนกด
    // "สแกนตอนนี้" — ส่งต่อครั้งเดียวแล้วล้างแบบเดียวกับ forceFullScan และจด scanDispatchedAt ไว้จนกว่าผลจะเข้า
    // คำขอที่ค้างเกิน 10 นาที (เครื่องดับไปตอนกด) ล้างทิ้งไม่สั่งสแกน — ไม่ให้สแกนโผล่ขึ้นมาอีกหลายชั่วโมงหลังคนกด
    // สั่งสแกนเฉพาะครั้งที่ล้างธงได้จริง (count = 1) กัน heartbeat ที่ส่งซ้ำ/ซ้อนกันสั่งสแกน 2 รอบ
    let scanNow = false;
    const scanRequestedAt = device.isNetworkScanner ? device.scanRequestedAt : null;
    if (scanRequestedAt) {
      const fresh = Date.now() - scanRequestedAt.getTime() <= SCAN_DISPATCH_TIMEOUT_MS;
      const { count } = await prisma.agentDevice.updateMany({
        where: { id: device.id, scanRequestedAt },
        data: { scanRequestedAt: null, ...(fresh ? { scanDispatchedAt: new Date() } : {}) },
      });
      scanNow = fresh && count === 1;
    }

    const hourBucket = new Date();
    hourBucket.setMinutes(0, 0, 0);
    // INSERT … ON CONFLICT DO NOTHING คำสั่งเดียว (upsert ที่ update ว่างอาจกลายเป็นอ่าน+เขียน 2 รอบ)
    // ครั้งก่อนอยู่ชั่วโมงเดียวกันแล้ว = ช่องของชั่วโมงนี้มีอยู่แล้ว ไม่ต้องยิง (ลด CPU ของ Vercel 2569-11-14 —
    // เครื่องสแกน heartbeat ทุก 5 นาที เดิมยิงคำสั่งนี้ 12 ครั้งต่อชั่วโมงเพื่อได้แถวเดียว)
    const prev = auth.lastHeartbeatAt;
    if (!prev || prev.getTime() < hourBucket.getTime()) {
      await prisma.agentHeartbeatBucket.createMany({ data: [{ deviceId: device.id, hourBucket }], skipDuplicates: true });
    }

    // scanNets = วงที่เครื่องสแกนนี้ดูแล (โรงพยาบาล 3 วง / สาขา 1 วง) — สคริปต์ Agent 1.9.0+ เก็บลงไฟล์ให้รอบสแกนตั้งเวลาอ่าน
    // (เดิมฝังรายการวงในสคริปต์ ใช้ได้แค่โรงพยาบาล) · ส่งเฉพาะ id/prefix/source ซึ่งเป็น ASCII
    const scanNets = device.isNetworkScanner
      ? netsForScanner(device.scanPrefix, device.scanSiteId).map((v) => ({ id: v.id, prefix: v.prefix, source: v.source }))
      : undefined;
    // monitorTargets = บริการที่ต้องตรวจรอบนี้ (หน้า /network/monitor) — เฉพาะเครื่องสแกนของโรงพยาบาลในเวลาตรวจ
    // สคริปต์ Agent 1.10.0+ เก็บลงไฟล์แล้วตรวจใน process แยก (-Mode monitor) ไม่ถ่วง heartbeat · รุ่นเก่าไม่รู้จักช่องนี้ก็ข้ามไปเอง
    const monitorTargets = device.isNetworkScanner ? await monitorTargetsFor(device, new Date()) : undefined;
    return NextResponse.json({ success: true, latestVersion: AGENT_CURRENT_VERSION, issuedSecret, forceFullScan, scanner: device.isNetworkScanner, scanNow, scanNets, monitorTargets, heartbeatMinutes: AGENT_HEARTBEAT_MINUTES });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "heartbeat failed" },
      { status: 500 }
    );
  }
}
