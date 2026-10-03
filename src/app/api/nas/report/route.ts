import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isAgentRateLimited } from "@/lib/agent-computers/auth";
import { applyNasPayload, hashNasToken } from "@/lib/nas/ingest";
import { NAS_REPORT_MAX_BYTES, parseNasReport } from "@/lib/nas/report-util";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * รับสถานะ NAS จากตัวส่งในวง LAN (scripts/nas-collector/forward.ps1) — ไม่มี session ผู้ใช้
 * ยืนยันตัวตนด้วย Bearer token ต่อ NAS (เก็บเฉพาะ sha256) · body = เนื้อไฟล์ status.json ดิบ แปลงที่ฝั่งเว็บ
 */
export async function POST(request: NextRequest) {
  if (isAgentRateLimited(request)) return NextResponse.json({ ok: false, error: "rate limited" }, { status: 429 });

  if (Number(request.headers.get("content-length") ?? "0") > NAS_REPORT_MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "payload too large" }, { status: 413 });
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > NAS_REPORT_MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "payload too large" }, { status: 413 });
  }

  const token = (request.headers.get("authorization") ?? "").match(/^Bearer (.+)$/)?.[1]?.trim();
  if (!token) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const device = await prisma.nasDevice.findUnique({
    where: { tokenHash: hashNasToken(token) },
    select: { id: true, lowSpaceThresholdGb: true, collectedAt: true },
  });
  if (!device) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const now = new Date();
  const report = parseNasReport(text, now);
  if (report.kind === "invalid") return NextResponse.json({ ok: false, error: report.error }, { status: 400 });

  if (report.kind === "collector-error") {
    await prisma.nasDevice.update({ where: { id: device.id }, data: { lastReportAt: now, lastCollectorError: report.message } });
    return NextResponse.json({ ok: true, stored: false, reason: "collector-error" });
  }

  // ไฟล์เดิม/เก่ากว่าที่มีอยู่ (สคริปต์บน NAS หยุด หรือส่งซ้ำ) — บันทึกแค่ว่าตัวส่งยังติดต่อมา ไม่เขียนสถานะทับ
  if (report.collectedAt && device.collectedAt && report.collectedAt.getTime() <= device.collectedAt.getTime()) {
    await prisma.nasDevice.update({ where: { id: device.id }, data: { lastReportAt: now, lastCollectorError: null } });
    return NextResponse.json({ ok: true, stored: false, reason: "not-newer" });
  }

  // ขั้นแรกเสมอ: เก็บ payload ดิบก่อนแปลง — แปลงพังก็ยังมีของให้ "แปลงซ้ำ" หลังแก้ตัวแปลง
  await prisma.nasDevice.update({
    where: { id: device.id },
    data: { lastReportAt: now, lastCollectorError: null, lastPayload: report.payload as Prisma.InputJsonValue },
  });

  try {
    const r = await applyNasPayload(device.id, report.payload, {
      lowSpaceThresholdGb: device.lowSpaceThresholdGb,
      collectedAt: report.collectedAt ?? now,
    });
    if (!r.ok) return NextResponse.json({ ok: true, stored: false, reason: "map-error", error: r.error });
    return NextResponse.json({ ok: true, stored: true, disks: r.value.disks.length, volumes: r.value.volumes.length });
  } catch (e) {
    console.error("nas report apply failed:", (e as Error).message);
    await prisma.nasDevice
      .update({ where: { id: device.id }, data: { lastMapError: `บันทึกสถานะไม่สำเร็จ: ${(e as Error).message}`.slice(0, 500) } })
      .catch(() => {});
    return NextResponse.json({ ok: false, error: "store failed" }, { status: 500 });
  }
}
