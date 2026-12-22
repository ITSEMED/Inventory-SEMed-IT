import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAgentRateLimited } from "@/lib/agent-computers/auth";
import { verifyTabletAgent } from "@/lib/tablet/agent-auth";
import { clampBattery, clampText, ensureTabletDevice, formatLocation } from "@/lib/tablet/agent-ingest";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

export const runtime = "nodejs";
export const maxDuration = 15;

const MAX_BODY_BYTES = 16 * 1024;
/** คำสั่งที่ส่งไปไม่เกินเท่านี้ถือว่า check-in นี้อาจเป็นคำตอบ — ปลุกหน้าเว็บที่รอผลอยู่ */
const AWAITING_WINDOW_MS = 90_000;

/**
 * แอปบนเครื่องรายงานตัว (เวลา/ตำแหน่ง/แบต/เวอร์ชัน/ผลคำสั่งล่าสุด) — สัญญาเดิม:
 * { serialNumber, location, batteryLevel, agentVersion, description }
 *
 * ต้นทุน: เครื่องยิงถี่ จึงเขียนครั้งเดียวต่อคำขอ + อ่านเพิ่ม 1 ครั้งเพื่อดูว่ามีคนรอคำตอบอยู่ไหม
 * (ยิงสัญญาณเรียลไทม์เฉพาะตอนมีคำสั่งค้าง — ไม่ยิงทุก check-in)
 * เวลา check-in เก็บเป็น timestamptz ตามเวลาเซิร์ฟเวอร์ (เทียบกับเวลาที่สั่งได้ตรงโดยไม่ต้องแปลงเขตเวลา)
 */
export async function POST(request: NextRequest) {
  if (isAgentRateLimited(request)) return NextResponse.json({ success: false, error: "rate limited" }, { status: 429 });
  if (!verifyTabletAgent(request)) return NextResponse.json({ success: false, error: "unauthorized" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: "payload too large" }, { status: 413 });
  }
  let body: { serialNumber?: unknown; location?: unknown; batteryLevel?: unknown; agentVersion?: unknown; description?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid json" }, { status: 400 });
  }
  const serialNumber = clampText(body.serialNumber, 100);
  if (!serialNumber) return NextResponse.json({ success: false, error: "serialNumber is required" }, { status: 400 });

  const location = formatLocation(body.location);
  const batteryLevel = clampBattery(body.batteryLevel);
  const agentVersion = clampText(body.agentVersion, 50);
  const description = clampText(body.description, 2000);
  // เขียนเฉพาะค่าที่แอปส่งมา — ไม่ล้างค่าเดิมเป็น null เมื่อ check-in รอบนี้ไม่มีฟิลด์นั้น
  const data = {
    lastCheckinAt: new Date(),
    ...(location !== null ? { lastLocation: location } : {}),
    ...(batteryLevel !== null ? { batteryLevel } : {}),
    ...(agentVersion !== null ? { agentVersion } : {}),
    ...(description !== null ? { lastCommandResult: description } : {}),
  };

  try {
    let assetId: number;
    try {
      assetId = (await prisma.assetTabletDevice.update({ where: { serialNumber }, data, select: { assetId: true } })).assetId;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2025") throw e;
      // ไม่พบ serial → เพิ่มเครื่องใหม่อัตโนมัติ แล้วบันทึกรอบนี้
      assetId = await ensureTabletDevice(serialNumber);
      await prisma.assetTabletDevice.update({ where: { assetId }, data });
    }
    const waiting = await prisma.tabletCommandLog.findFirst({
      where: { assetId, status: "sent", createdAt: { gte: new Date(Date.now() - AWAITING_WINDOW_MS) } },
      select: { id: true },
    });
    if (waiting) scheduleRefresh("tablets");
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("tablet checkin failed", e);
    return NextResponse.json({ success: false, error: "server error" }, { status: 500 });
  }
}
