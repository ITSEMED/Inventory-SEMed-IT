import { todayISOInThailand } from "@/lib/utils";
import { NextResponse, type NextRequest } from "next/server";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const MB = 1024 * 1024;
const MAX_INPUT = 6 * MB; // รับไม่เกิน 6MB (จะถูกบีบให้เล็กลงมาก)

/**
 * IP ผู้เรียกจริง — ต้องอ่านให้ผู้เรียกปลอมไม่ได้ ไม่งั้น rate-limit ด้านล่างหมุน header ผ่านง่ายๆ
 * x-real-ip ที่ Vercel edge ตั้งให้เชื่อถือได้สุด (ผู้เรียกเขียนทับไม่ได้)
 * ถ้าไม่มี ค่อย fallback ไป x-forwarded-for แต่ต้องอ่าน "ตัวขวาสุด" (ค่าที่ edge เติมท้ายสุด)
 * ไม่ใช่ตัวซ้ายสุด — ตัวซ้ายสุดคือค่าที่ client ใส่มาเองปลอมได้
 */
function clientIp(req: NextRequest): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const f = req.headers.get("x-forwarded-for");
  if (f) {
    const parts = f.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

/** ตรวจ magic bytes ว่าเป็นรูปจริง (กัน client ปลอมชนิดไฟล์) */
function isImage(buf: Buffer): boolean {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // jpeg
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // png
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return true; // webp
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return true; // gif
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    // stream แค่ใช้แยกตัวนับ rate-limit (§F ในแผน) — HIS/CRM ที่ถูกยิงถล่มต้องไม่บล็อกการอัปโหลดของ IT
    // ไม่ validate ว่า stream มีจริง/active เพราะฟอร์มยังไม่ได้สร้าง RepairRequest ตอนนี้ (แค่พักไฟล์ไว้)
    const streamTag = (String(form.get("streamCode") ?? "it_support")).slice(0, 20);
    // rate-limit: กันสแปมอัปโหลด (นับ request ล่าสุด 10 นาทีต่อ IP+stream ผ่าน audit_logs)
    const ip = clientIp(request);
    const entityRef = `${ip}:${streamTag}`.slice(0, 60);
    const recent = await prisma.auditLog.count({
      where: { entity: "ticket_upload", entityRef, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recent >= 15) return NextResponse.json({ error: "อัปโหลดบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });

    const file = form.get("file") as File | null;
    if (!file || file.size === 0) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 400 });
    if (file.size > MAX_INPUT) return NextResponse.json({ error: "รูปต้องไม่เกิน 6MB" }, { status: 400 });

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isImage(buffer)) return NextResponse.json({ error: "รองรับเฉพาะไฟล์รูปภาพ" }, { status: 400 });

    // บีบแรง: ย่อยาวสุด 1200px + webp q70 → กัน storage/ฐานข้อมูลบวม
    let out: Buffer;
    try {
      out = await sharp(buffer).rotate().resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).webp({ quality: 70 }).toBuffer();
    } catch {
      return NextResponse.json({ error: "ไฟล์รูปไม่ถูกต้อง" }, { status: 400 });
    }

    const rand = Math.random().toString(36).slice(2, 10);
    const path = `tickets/${todayISOInThailand()}/${Date.now()}-${rand}.webp`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, out, { contentType: "image/webp", upsert: false });
    if (error) return NextResponse.json({ error: "อัปโหลดไม่สำเร็จ" }, { status: 500 });

    // ตัวนับ rate-limit อิงแถวนี้ — ถ้าเขียนไม่สำเร็จแล้วเงียบ cap ด้านบนจะไม่ทำงานอีกเลย (นับเป็น 0 ตลอด)
    // จึงต้อง log ไว้อย่างน้อยให้เห็นใน server log แม้จะไม่บล็อกการตอบกลับผู้ใช้
    await prisma.auditLog.create({ data: { entity: "ticket_upload", entityRef, action: "create", summary: "อัปโหลดรูปแนบ ticket" } })
      .catch((e) => console.error("ticket_upload audit log failed (rate-limit counter degraded):", (e as Error).message));
    return NextResponse.json({ path, sizeKB: Math.round(out.length / 1024) });
  } catch {
    return NextResponse.json({ error: "เกิดข้อผิดพลาด" }, { status: 500 });
  }
}
