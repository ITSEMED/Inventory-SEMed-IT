import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runStorageGc } from "@/lib/storage-gc";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * เก็บกวาดพื้นที่ + retention — ลบเฉพาะไฟล์กำพร้า + audit log เก่ากว่า 24 เดือน ไม่แตะ ticket/request
 *
 * ⚠️ endpoint นี้ **ไม่ได้ถูก Vercel Cron เรียกเลย** — ไม่มีอยู่ใน vercel.json โดยตั้งใจ (Vercel Hobby
 * จำกัด cron ไว้แค่ 2 งาน backup กับ notify เต็มโควตาไปแล้ว) งานนี้ถูก piggyback ไปรันจริงทุกวันอาทิตย์
 * ใน `src/app/api/cron/backup/route.ts` แทน (เรียก runStorageGc() ตรงจากในนั้น ไม่ผ่าน HTTP endpoint นี้)
 * ไฟล์นี้เก็บไว้เผื่อเรียกเองด้วยมือ (มี CRON_SECRET กันอยู่) อย่าเพิ่มเข้า vercel.json เป็นงานที่ 3
 * เด็ดขาด — จะเกินโควตาและ deploy ล้มเหลว
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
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
