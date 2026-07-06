import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

interface RateBody {
  rating?: number;
  comment?: string;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ requestNo: string }> }
) {
  const { requestNo } = await params;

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

  try {
    const existing = await prisma.repairRequest.findUnique({
      where: { requestNo },
      include: { convertedTicket: true },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: "ไม่พบคำร้องนี้" }, { status: 404 });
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
      where: { requestNo },
      data: {
        rating,
        ratingComment: body.comment?.trim() || null,
        ratedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("track rate submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
