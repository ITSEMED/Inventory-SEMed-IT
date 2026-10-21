import { NextResponse, after, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { notifyReporterActivity } from "@/lib/track-reporter-activity";

export const runtime = "nodejs";

const MAX_BODY = 1000;
/** ข้อความของผู้แจ้งต่อ 1 คำร้อง ใน 10 นาที — endpoint นี้ยืนยันตัวตนด้วย token อย่างเดียว ต้องมีเพดาน */
const MAX_PER_WINDOW = 5;
const WINDOW_MS = 10 * 60 * 1000;

/**
 * ผู้แจ้งพิมพ์ตอบกลับจากหน้าติดตาม — บันทึกเป็น `RepairComment` (`internal=false`, `authorEmail=null`)
 *
 * ⚠️ **ไม่แตะสถานะคำร้องเลย** ตั้งใจ: คนที่ "ยังไม่หาย" ต้องมีทางบอกทีมโดยไม่ต้องไปยุ่งกับขั้นของงาน
 * ซึ่งเป็นของเจ้าหน้าที่ (ดู docs/adr/0011) · `authorEmail=null` คือเครื่องหมายว่าเป็นข้อความของผู้แจ้ง
 * ไม่ใช่ของเจ้าหน้าที่ — ปุ่มลบในหน้าแอดมินเทียบ `authorEmail === currentEmail` อยู่แล้วจึงลบไม่ได้
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);
  if (normalized.length !== TRACK_TOKEN_LENGTH) {
    return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
  }

  let body: { body?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }
  const text = (body.body ?? "").trim();
  if (!text) {
    return NextResponse.json({ success: false, error: "กรุณาพิมพ์ข้อความ" }, { status: 400 });
  }
  if (text.length > MAX_BODY) {
    return NextResponse.json({ success: false, error: `ข้อความยาวเกิน ${MAX_BODY} ตัวอักษร` }, { status: 400 });
  }

  try {
    const existing = await prisma.repairRequest.findUnique({
      where: { trackToken: normalized },
      select: { id: true, requestNo: true, deletedAt: true, assignedToEmail: true, stream: { select: { code: true } } },
    });
    if (!existing || existing.deletedAt) {
      return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
    }

    const recent = await prisma.repairComment.count({
      where: {
        repairRequestId: existing.id,
        authorEmail: null,
        createdAt: { gte: new Date(Date.now() - WINDOW_MS) },
      },
    });
    if (recent >= MAX_PER_WINDOW) {
      return NextResponse.json(
        { success: false, error: "ส่งข้อความบ่อยเกินไป กรุณาลองใหม่ภายหลัง" },
        { status: 429 }
      );
    }

    await prisma.repairComment.create({
      data: { repairRequestId: existing.id, body: text, authorEmail: null, internal: false },
    });
    // Route Handler ใช้ updateTag ไม่ได้ — revalidateTag(..., { expire: 0 }) ก่อนยิงสัญญาณเสมอ (CLAUDE.md)
    // ป้าย "ผู้แจ้งยืนยัน/ตอบกลับ" บนกระดานและหมวดกระดิ่งอ่านจากแคชของคำร้อง + แคชแจ้งเตือน
    revalidateTag(PAGE_CACHE_TAGS.serviceRequests, { expire: 0 });
    revalidateTag("dashboard-alerts", { expire: 0 });
    scheduleRefresh("repair-requests");
    // Discord ยิงหลังส่ง response (ไม่ให้ผู้แจ้งรอ) — ต้องห่อ after() ไม่งั้น Vercel ตัดทิ้ง
    after(() => notifyReporterActivity({
      requestId: existing.id,
      requestNo: existing.requestNo,
      kind: "reply",
      assignedToEmail: existing.assignedToEmail,
      body: text,
      streamCode: existing.stream.code,
    }));

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("track comment failed", e);
    return NextResponse.json({ success: false, error: "ส่งข้อความไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
