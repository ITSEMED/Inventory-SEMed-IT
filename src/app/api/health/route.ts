import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
// ⚠️ ห้ามลบบรรทัดนี้ — ถ้า response ถูก cache ไว้ มันจะตอบ ok ตลอดกาลแม้ DB ตายไปแล้ว
// ซึ่งแย่กว่าไม่มี health check เพราะให้ความมั่นใจปลอมกับตัวเฝ้าระวังภายนอก
export const dynamic = "force-dynamic";

/**
 * ตัวเช็คสุขภาพระบบสำหรับตัวเฝ้าระวังภายนอก (UptimeRobot ฯลฯ) — เปิดสาธารณะ
 *
 * ตรวจแค่ว่า DB ตอบไหม ไม่ตรวจ Supabase Storage เพราะ Storage ล่มไม่ได้แปลว่า
 * เว็บใช้งานไม่ได้ เอามารวมจะได้สัญญาณเตือนปลอม
 *
 * ⚠️ ห้ามใส่รายละเอียดลงใน response — ไม่มีตัวเลข ไม่มีชื่อตาราง ไม่มีชื่อ env
 * ข้อความ error ของ Postgres/Prisma มี connection string ปนมาได้ และ route นี้ใครก็เรียกได้
 * รายละเอียดจริงส่งเข้า console ให้ไปอ่านใน Vercel log แทน
 */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", db: "ok" });
  } catch (e) {
    console.error("health check: DB ต่อไม่ได้ —", e instanceof Error ? e.message : e);
    return NextResponse.json({ status: "fail", db: "fail" }, { status: 503 });
  }
}
