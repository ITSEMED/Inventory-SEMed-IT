import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { prisma } from "@/lib/prisma";
import { createAccessRequestCore } from "@/lib/access-request-create";
import { getClientIp } from "@/lib/client-ip";
import { parseSignaturePng } from "@/lib/signature-data-url";

export const runtime = "nodejs";

interface Body {
  /** "grant" | "modify" เท่านั้น — ใบยกเลิกสิทธิ์เป็นงานที่ IT เริ่มเอง ไม่ใช่ฟอร์มสาธารณะ */
  kind?: string;
  titlePrefix?: string;
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  departmentId?: number;
  nationalId?: string;
  requestedUsername?: string;
  systemOptionIds?: number[];
  otherSystemText?: string;
  reason?: string;
  /** ลายเซ็นสดที่วาดบนฟอร์ม (SignaturePad) — data URL รูป PNG ตรงจาก client เท่านั้น */
  signatureDataUrl?: string;
  website?: string; // honeypot
}

/**
 * รับคำขอสิทธิ์ใช้งานระบบจากฟอร์มสาธารณะ (/access-request) — kind="grant" (FM-IT-01) หรือ "modify"
 * (FM-IT-09) เท่านั้น ใบยกเลิกสิทธิ์เป็นงานที่ IT เริ่มเอง ไม่ใช่ฟอร์มที่พนักงานกรอกเอง มิเรอร์
 * api/procurement-request/route.ts: honeypot + rate-limit ตาม IP + core สร้างคำขออยู่คนละไฟล์
 * (access-request-create.ts) ที่ไม่ใช่ "use server" — กันไม่ให้ client เรียกข้าม honeypot/rate-limit นี้
 */
export async function POST(request: NextRequest) {
  let body: Body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  // Honeypot: เงียบ ๆ "สำเร็จ" โดยไม่เขียนอะไรลง DB
  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, requestNo: "FAKE-000" });
  }

  const ip = getClientIp(request.headers);

  try {
    const recentCount = await prisma.accessRequest.count({
      where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recentCount >= 5) {
      return NextResponse.json({ success: false, error: "ส่งคำขอบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }

    // ฟอร์มสาธารณะทำได้แค่ grant/modify — kind อื่น (revoke) ที่หลุดมาจาก client ให้ตกกลับเป็น grant เสมอ
    const kind = body.kind === "modify" ? "modify" : "grant";

    const errors: string[] = [];
    if (!body.firstName?.trim() || !body.lastName?.trim()) errors.push("กรุณาระบุชื่อ-นามสกุล");
    const systemOptionIds = Array.isArray(body.systemOptionIds) ? body.systemOptionIds.filter((n) => Number.isInteger(n)) : [];
    if (systemOptionIds.length === 0) errors.push("กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ");
    // บังคับเสมอ (เดิมไม่บังคับ) — ผู้ใช้ขอ 2569-08-26 ให้เป็นข้อมูลจำเป็นของฟอร์มนี้
    if (!body.nationalId || !/^\d{13}$/.test(body.nationalId.replace(/[^0-9]/g, ""))) errors.push("กรุณาระบุเลขบัตรประชาชนให้ครบ 13 หลัก");
    if (kind === "modify" && !body.reason?.trim()) errors.push("กรุณาระบุวัตถุประสงค์ของการแก้ไขสิทธิ์");
    // บังคับเสมอตอน kind="grant" (เดิมไม่บังคับ) — ผู้ใช้ขอ 2569-08-26
    if (kind === "grant" && !body.requestedUsername?.trim()) errors.push("กรุณาระบุชื่อผู้ใช้งานที่ต้องการ");
    if (errors.length > 0) {
      return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });
    }

    // ลายเซ็นสดของผู้ขอ — อัปโหลดก่อนสร้างใบ (ยังไม่มี id ตอนนี้ ใช้ path ชั่วคราวแบบเดียวกับ
    // api/loan-request/route.ts ที่ทำมาก่อนแล้ว) ล้มเหลวเงียบๆ ไม่ block การยื่นคำขอทั้งใบ
    let requesterSignaturePath: string | null = null;
    const buffer = parseSignaturePng(body.signatureDataUrl);
    if (buffer) {
      const { createAdminClient, MEDIA_BUCKET } = await import("@/lib/supabase/admin");
      const path = `access-requests/pending/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
      const admin = createAdminClient();
      const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/png", upsert: false });
      if (!error) requesterSignaturePath = path;
    }

    const result = await createAccessRequestCore(
      {
        kind,
        titlePrefix: body.titlePrefix?.trim() || null,
        firstName: body.firstName!.trim(),
        lastName: body.lastName!.trim(),
        jobTitle: body.jobTitle?.trim() || null,
        departmentId: Number.isInteger(body.departmentId) ? body.departmentId! : null,
        nationalId: body.nationalId?.replace(/[^0-9]/g, "") || null,
        requestedUsername: body.requestedUsername?.trim() || null,
        systemOptionIds,
        otherSystemText: body.otherSystemText?.trim() || null,
        reason: body.reason?.trim() || null,
        requesterSignaturePath,
      },
      { source: "public", createdByEmail: null, ipAddress: ip },
    );

    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    }
    // /access-requests และตัวนับกระดิ่งครอบ unstable_cache — Route Handler ใช้ revalidateTag(..., { expire: 0 }) (ใช้ updateTag ไม่ได้)
    revalidateTag(PAGE_CACHE_TAGS.accessRequests, { expire: 0 });
    // เตะกระดิ่งของเจ้าหน้าที่ให้ถามจำนวนใหม่ทันที (กระดิ่งถามตามรอบแค่ทุก 3 นาที — alert-pulse-provider.tsx)
    scheduleRefresh("alerts");
    return NextResponse.json({ success: true, requestNo: result.requestNo, trackToken: result.trackToken });
  } catch (e) {
    // route สาธารณะ — ห้ามส่งข้อความ error ดิบกลับ (ข้อความของ Prisma เผยชื่อตาราง/ฟิลด์) รายละเอียดไปอยู่ใน log ฝั่ง server
    console.error("access-request public submit failed:", (e as Error).message);
    return NextResponse.json({ success: false, error: "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
