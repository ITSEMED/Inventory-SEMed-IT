import { NextRequest, NextResponse } from "next/server";
import { runStorageGc } from "@/lib/storage-gc";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * เก็บกวาดพื้นที่ + retention (Vercel Cron รายสัปดาห์ — ดู vercel.json)
 * ป้องกันด้วย CRON_SECRET (Vercel Cron ส่งเป็น Bearer ให้อัตโนมัติ)
 * ลบเฉพาะไฟล์กำพร้า + audit log เก่ากว่า 24 เดือน — ไม่แตะ ticket/request
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await runStorageGc(Date.now());
    return NextResponse.json({ success: true, ...result });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "gc failed" },
      { status: 500 }
    );
  }
}
