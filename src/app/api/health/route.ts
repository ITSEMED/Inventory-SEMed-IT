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
// ผลที่ "ok" ล่าสุดใช้ซ้ำได้ 10 วินาทีต่ออินสแตนซ์ — route นี้เปิดสาธารณะ ยิงรัวได้ไม่จำกัด เดิมทุกครั้ง SELECT 1
// ใส่ connection pool ที่มีแค่ 15 ช่อง (เคยเต็มจน production พังเป็นพัก ๆ) · ผล fail ไม่จำ ให้ตัวเฝ้าระวังเห็นทันทีที่ DB ฟื้น
const OK_REUSE_MS = 10_000;
let lastOkAt = 0;

export async function GET() {
  try {
    if (Date.now() - lastOkAt > OK_REUSE_MS) {
      await prisma.$queryRaw`SELECT 1`;
      lastOkAt = Date.now();
    }
    return NextResponse.json({ status: "ok", db: "ok" });
  } catch (e) {
    console.error("health check: DB ต่อไม่ได้ —", e instanceof Error ? e.message : e);
    return NextResponse.json({ status: "fail", db: "fail" }, { status: 503 });
  }
}
