import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";

export const runtime = "nodejs";

interface RateBody {
  rating?: number;
  comment?: string;
}

/**
 * ให้คะแนนงานกราฟิกที่ส่งมอบแล้ว — mirror ของ /api/track/[token]/rate สำหรับ RepairRequest
 * เดิม DesignRequest.rating/ratingComment/ratedAt เก็บมาตั้งแต่ต้น (ก๊อป schema มาจาก RepairRequest)
 * แต่ไม่เคยมี endpoint ให้กรอกเลย — แยก route ต่างหาก (ไม่รวมกับของ RepairRequest) เพราะ endpoint เดิม
 * ไม่รู้ว่า token เป็นของ kind ไหน (ไม่มี kind ในพารามิเตอร์ URL) ส่วนอันนี้เรียกจาก /track-design เท่านั้น
 * จึงรู้ชัดว่าเป็น DesignRequest เสมอ — ดู B กลุ่ม C ใน vectorized-marinating-thimble.md
 */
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

  // รหัสไม่ครบ 8 ตัว = เป็นไปไม่ได้ที่จะมีงาน ตอบ 404 โดยไม่ต้องแตะ DB
  if (normalized.length !== TRACK_TOKEN_LENGTH) {
    return NextResponse.json({ success: false, error: "ไม่พบงานนี้" }, { status: 404 });
  }

  try {
    const existing = await prisma.designRequest.findUnique({
      where: { trackToken: normalized },
      select: { id: true, status: true, rating: true, deletedAt: true },
    });

    if (!existing || existing.deletedAt) {
      return NextResponse.json({ success: false, error: "ไม่พบงานนี้" }, { status: 404 });
    }

    if (existing.rating != null) {
      return NextResponse.json(
        { success: false, error: "งานนี้ได้รับการให้คะแนนไปแล้ว" },
        { status: 400 }
      );
    }

    if (existing.status !== "delivered") {
      return NextResponse.json(
        { success: false, error: "งานยังไม่เสร็จสิ้น ไม่สามารถให้คะแนนได้" },
        { status: 400 }
      );
    }

    await prisma.designRequest.update({
      where: { id: existing.id },
      data: {
        rating,
        ratingComment: body.comment?.trim() || null,
        ratedAt: new Date(),
      },
    });
    // คะแนนโผล่ในกระดาน/หน้ารายละเอียดงานกราฟิกที่ครอบ unstable_cache — Route Handler ใช้ revalidateTag(..., { expire: 0 })
    revalidateTag(PAGE_CACHE_TAGS.design, { expire: 0 });
    scheduleRefresh("design-requests");

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("track-design rate submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
