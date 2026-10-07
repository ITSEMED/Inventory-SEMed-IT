import { todayISOInThailand } from "@/lib/utils";
import { NextResponse, type NextRequest } from "next/server";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const MB = 1024 * 1024;
const MAX_INPUT = 6 * MB; // รับไม่เกิน 6MB (จะถูกบีบให้เล็กลงมาก)

/** ดู clientIp() ใน api/report-issue/upload/route.ts — เหตุผลเดียวกันทุกจุด */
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
    // ตัวนับ rate-limit ของโมดูลกราฟิกแยกจาก report-issue โดยสิ้นเชิง (entity คนละชื่อ) — ยิงถล่มฝั่งไหน
    // ไม่กระทบอีกฝั่ง
    const ip = clientIp(request);
    const entityRef = ip.slice(0, 60);
    const recent = await prisma.auditLog.count({
      where: { entity: "design_upload", entityRef, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recent >= 15) return NextResponse.json({ error: "อัปโหลดบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });

    const file = form.get("file") as File | null;
    if (!file || file.size === 0) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 400 });
    if (file.size > MAX_INPUT) return NextResponse.json({ error: "รูปต้องไม่เกิน 6MB" }, { status: 400 });

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isImage(buffer)) return NextResponse.json({ error: "รองรับเฉพาะไฟล์รูปภาพ" }, { status: 400 });

    // บีบแรง: ย่อยาวสุด 1600px + webp q75 — ใหญ่กว่า report-issue เล็กน้อยเพราะรูปอ้างอิงงานกราฟิก
    // (โลโก้/ภาพต้นฉบับ) มักต้องการรายละเอียดมากกว่าภาพถ่ายจุดที่เสีย
    let out: Buffer;
    try {
      out = await sharp(buffer).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
    } catch {
      return NextResponse.json({ error: "ไฟล์รูปไม่ถูกต้อง" }, { status: 400 });
    }

    // prefix design/ แยกจาก tickets/ ของ report-issue โดยตั้งใจ (ตามแผน — งานกราฟิกเป็นคนละหมวดข้อมูล)
    const rand = Math.random().toString(36).slice(2, 10);
    const path = `design/${todayISOInThailand()}/${Date.now()}-${rand}.webp`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, out, { contentType: "image/webp", upsert: false });
    if (error) return NextResponse.json({ error: "อัปโหลดไม่สำเร็จ" }, { status: 500 });

    await prisma.auditLog.create({ data: { entity: "design_upload", entityRef, action: "create", summary: "อัปโหลดรูปแนบงานกราฟิก" } })
      .catch((e) => console.error("design_upload audit log failed (rate-limit counter degraded):", (e as Error).message));
    return NextResponse.json({ path, sizeKB: Math.round(out.length / 1024) });
  } catch {
    return NextResponse.json({ error: "เกิดข้อผิดพลาด" }, { status: 500 });
  }
}
