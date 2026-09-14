import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { notifyReporterActivity } from "@/lib/track-reporter-activity";

export const runtime = "nodejs";

/**
 * ผู้แจ้งกดยืนยันเองจากหน้าติดตามว่า "ใช้งานได้แล้ว"
 *
 * ⚠️ **ไม่ปิดใบ** — ตั้งธง `reporterConfirmedAt` อย่างเดียว เจ้าหน้าที่ยังเป็นคนเดียวที่ปิดงานได้
 * (ดู docs/adr/0011) · ใช้ได้เฉพาะใบที่อยู่สถานะ "รอทดสอบ/ยืนยัน" ซึ่งเป็นขั้นเดียวที่คำถาม
 * "ใช้งานได้แล้วหรือยัง" มีความหมาย
 *
 * ยืนยันตัวตนด้วย track token อย่างเดียว (เหมือน endpoint ให้คะแนนที่มีอยู่ก่อนแล้ว) — กดซ้ำได้
 * ไม่พัง แต่ไม่ทับเวลาเดิม
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);
  if (normalized.length !== TRACK_TOKEN_LENGTH) {
    return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
  }

  try {
    const existing = await prisma.repairRequest.findUnique({
      where: { trackToken: normalized },
      select: { id: true, requestNo: true, status: true, deletedAt: true, reporterConfirmedAt: true, assignedToEmail: true, stream: { select: { code: true } } },
    });
    if (!existing || existing.deletedAt) {
      return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
    }
    if (existing.status !== "testing") {
      return NextResponse.json(
        { success: false, error: "ยืนยันได้เฉพาะตอนที่งานอยู่ในขั้น “รอทดสอบ/ยืนยัน”" },
        { status: 400 }
      );
    }
    if (existing.reporterConfirmedAt) {
      return NextResponse.json({ success: true, alreadyConfirmed: true });
    }

    await prisma.repairRequest.update({
      where: { id: existing.id },
      data: { reporterConfirmedAt: new Date() },
    });
    await notifyReporterActivity({
      requestId: existing.id,
      requestNo: existing.requestNo,
      kind: "confirm",
      assignedToEmail: existing.assignedToEmail,
      streamCode: existing.stream.code,
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("track confirm failed", e);
    return NextResponse.json({ success: false, error: "บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
