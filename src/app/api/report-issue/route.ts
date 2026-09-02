import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { postDiscord } from "@/lib/notify";
import { Prisma } from "@prisma/client";
import { generateTrackToken } from "@/lib/track-token-server";
import { getTicketConfig, PRIORITY_KEYS } from "@/lib/ticket-config";
import { parseDateInput } from "@/lib/utils";

export const runtime = "nodejs";

// อิงจาก ticket-config.ts แหล่งเดียว — TicketField.options ของฟิลด์ priority ถูกล็อกให้ตรงกับ
// รายการนี้เสมอ (ดู lockedTicketFieldOptions) กันค่าที่ผู้แจ้งเลือกไม่ตรงกับที่นี่แล้วโดนเด้งผิดๆ
const VALID_PRIORITIES = PRIORITY_KEYS;

interface ReportIssueBody {
  reporterName?: string;
  reporterSurname?: string;
  reporterPhone?: string;
  departmentId?: number;
  problemTypes?: string[];
  description?: string;
  incidentDate?: string;
  location?: string;
  priority?: string;
  extraData?: Record<string, unknown>;
  attachments?: string[];
  website?: string; // honeypot
}

/** ดู clientIp() ใน api/report-issue/upload/route.ts — เหตุผลเดียวกัน: x-real-ip ก่อน แล้วค่อย fallback
 *  ไปตัวขวาสุดของ x-forwarded-for (ไม่ใช่ซ้ายสุดซึ่งผู้เรียกปลอมเองได้) */
function getClientIp(request: NextRequest): string {
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

/** prefix ของวันนี้: RQ-YYYYMMDD- */
function dailyPrefix(now = new Date()): string {
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `RQ-${dateStr}-`;
}
/** เลขลำดับถัดไปของวันนี้ (อิงเลขสูงสุดที่มี กันช่องว่าง) — suffix 4 หลัก zero-pad → เรียง string = เรียงตัวเลข */
async function nextSeq(prefix: string): Promise<number> {
  const last = await prisma.repairRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true },
  });
  const n = last ? parseInt(last.requestNo.slice(prefix.length), 10) : 0;
  return (Number.isFinite(n) ? n : 0) + 1;
}

export async function POST(request: NextRequest) {
  let body: ReportIssueBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  // Honeypot: silently "succeed" without writing to DB
  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, requestNo: "FAKE-000" });
  }

  const ip = getClientIp(request);
  const cfg = await getTicketConfig();

  try {
    // Basic rate limiting: max 5 submissions per IP in the last 10 minutes
    const recentCount = await prisma.repairRequest.count({
      where: {
        ipAddress: ip,
        createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
      },
    });
    if (recentCount >= 5) {
      return NextResponse.json(
        { success: false, error: "ส่งคำร้องบ่อยเกินไป กรุณาลองใหม่ภายหลัง" },
        { status: 429 }
      );
    }

    // Server-side validation
    const errors: string[] = [];
    if (!body.reporterName || !body.reporterName.trim()) errors.push("กรุณากรอกชื่อ-นามสกุล");
    if (!body.problemTypes || body.problemTypes.length === 0) errors.push("กรุณาเลือกประเภทปัญหาอย่างน้อย 1 รายการ");
    if (!body.description || !body.description.trim()) errors.push("กรุณากรอกรายละเอียดปัญหา");
    if (!body.location || !body.location.trim()) errors.push("กรุณาระบุสถานที่ใช้งาน");
    if (!body.priority || !VALID_PRIORITIES.includes(body.priority as (typeof VALID_PRIORITIES)[number])) {
      errors.push("กรุณาเลือกความเร่งด่วน");
    }

    if (errors.length > 0) {
      return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });
    }

    // เก็บเฉพาะ path รูปที่อยู่ใน tickets/ (กันยัด path มั่ว) และไม่เกินจำนวนที่ตั้งค่าไว้
    const attachments = Array.isArray(body.attachments)
      ? body.attachments.filter((p) => typeof p === "string" && p.startsWith("tickets/")).slice(0, cfg.maxFiles)
      : [];

    const data: Omit<Prisma.RepairRequestCreateInput, "requestNo"> = {
      reporterName: body.reporterName!.trim(),
      reporterSurname: body.reporterSurname?.trim() || null,
      reporterPhone: body.reporterPhone?.trim() || null,
      problemTypes: body.problemTypes!,
      description: body.description!.trim(),
      incidentDate: parseDateInput(body.incidentDate),
      location: body.location!.trim(),
      priority: body.priority as (typeof VALID_PRIORITIES)[number],
      extraData: body.extraData && typeof body.extraData === "object" ? (body.extraData as Prisma.InputJsonValue) : undefined,
      attachments,
      ipAddress: ip,
      ...(body.departmentId ? { department: { connect: { id: body.departmentId } } } : {}),
    };

    // ออกเลขลำดับรายวัน + รหัสติดตาม พร้อม retry กันชนตอน race (unique constraint P2002)
    // NB: P2002 อาจมาจาก requestNo หรือ trackToken ก็ได้ — สุ่มใหม่ทั้งคู่ในรอบถัดไป
    const prefix = dailyPrefix();
    let requestNo = "";
    let trackToken = "";
    let created = false;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      const seq = await nextSeq(prefix);
      requestNo = `${prefix}${String(seq).padStart(4, "0")}`;
      trackToken = generateTrackToken();
      try {
        await prisma.repairRequest.create({ data: { ...data, requestNo, trackToken } });
        created = true;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // ชน → คำนวณใหม่
        throw e;
      }
    }
    if (!created) {
      return NextResponse.json({ success: false, error: "ออกเลขคำร้องไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
    }

    // แจ้งเตือน Discord (ไม่บล็อกการตอบกลับ ถ้าไม่ได้ตั้ง webhook ก็เงียบ)
    // จงใจไม่ใส่รหัสติดตาม (trackToken) หรือลิงก์ติดตามในข้อความ Discord เพราะรหัสนี้เปิดให้เห็นชื่อ/เบอร์โทร/รายละเอียด/รูปของผู้แจ้ง
    // การใส่ไว้ใน log ของแชทถาวรจะขยายวงคนที่ถือรหัสนี้โดยไม่จำเป็น — เจ้าหน้าที่ IT ให้คัดลอกลิงก์ติดตามจากปุ่มในหน้าแอดมิน (ที่ต้อง login) แทน
    if (cfg.discordEnabled) {
      const fullName = [body.reporterName, body.reporterSurname].filter(Boolean).join(" ").trim();
      postDiscord({
        content: `🎫 **คำร้องแจ้งปัญหาใหม่** ${requestNo}\n👤 ${fullName || "-"}${body.reporterPhone ? ` · ☎️ ${body.reporterPhone}` : ""}\n🏷️ ${(body.problemTypes ?? []).join(", ") || "-"} · ⚡ ${body.priority ?? "-"}\n📝 ${(body.description ?? "").slice(0, 300)}`,
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, requestNo, trackToken });
  } catch (e) {
    console.error("report-issue submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
