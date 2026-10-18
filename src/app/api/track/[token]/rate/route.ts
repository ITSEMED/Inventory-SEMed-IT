import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { isDeclinedRequest } from "@/lib/request-declined";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

export const runtime = "nodejs";

interface RateBody {
  rating?: number;
  comment?: string;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  let body: RateBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  const rating = body.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ success: false, error: "คะแนนไม่ถูกต้อง (ต้องเป็น 1-5)" }, { status: 400 });
  }

  // รหัสไม่ครบ 8 ตัว = เป็นไปไม่ได้ที่จะมีคำร้อง ตอบ 404 โดยไม่ต้องแตะ DB
  if (normalized.length !== TRACK_TOKEN_LENGTH) {
    return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
  }

  try {
    const existing = await prisma.repairRequest.findUnique({
      where: { trackToken: normalized },
      include: { convertedTicket: true, stream: { select: { collectRating: true } } },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
    }

    // stream บางประเภทปิดการเก็บคะแนนไว้ (ตั้งค่าที่ /settings/service-desk) — เคารพค่านั้น
    if (existing.stream && !existing.stream.collectRating) {
      return NextResponse.json({ success: false, error: "คำร้องประเภทนี้ไม่เปิดให้คะแนน" }, { status: 400 });
    }

    // ใบที่ไม่รับดำเนินการไม่มีบริการให้ประเมิน — คะแนนที่ได้จะไปปนค่าเฉลี่ยความพึงพอใจของงานที่ทำจริง
    if (isDeclinedRequest(existing)) {
      return NextResponse.json({ success: false, error: "คำร้องนี้ไม่ได้รับดำเนินการ จึงไม่เปิดให้คะแนน" }, { status: 400 });
    }

    if (existing.rating != null) {
      return NextResponse.json(
        { success: false, error: "คำร้องนี้ได้รับการให้คะแนนไปแล้ว" },
        { status: 400 }
      );
    }

    const isCompleted =
      existing.status === "closed" || existing.convertedTicket?.status === "returned";

    if (!isCompleted) {
      return NextResponse.json(
        { success: false, error: "งานยังไม่เสร็จสิ้น ไม่สามารถให้คะแนนได้" },
        { status: 400 }
      );
    }

    await prisma.repairRequest.update({
      where: { id: existing.id },
      data: {
        rating,
        ratingComment: body.comment?.trim() || null,
        ratedAt: new Date(),
      },
    });
    // หน้าต่าง QR ที่เจ้าหน้าที่เปิดค้างอยู่ (request-rating-qr-dialog.tsx) เปลี่ยนเป็น "ได้รับคะแนนแล้ว" เองจากสัญญาณนี้
    // Route Handler ใช้ updateTag ไม่ได้ — revalidateTag(..., { expire: 0 }) ก่อนยิงสัญญาณเสมอ (CLAUDE.md)
    revalidateTag(PAGE_CACHE_TAGS.serviceRequests, { expire: 0 });
    scheduleRefresh("repair-requests");

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("track rate submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
