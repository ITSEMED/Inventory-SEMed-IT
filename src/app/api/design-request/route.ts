import { NextResponse, type NextRequest, after } from "next/server";
import { getClientIp, PUBLIC_FORM_HOURLY_CAP } from "@/lib/client-ip";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { postDiscord, departmentName, discordFields, DISCORD_CATEGORY_COLOR } from "@/lib/notify";
import { Prisma } from "@prisma/client";
import { generateTrackToken } from "@/lib/track-token-server";
import { getTicketConfig } from "@/lib/ticket-config";
import { parseDateInput } from "@/lib/utils";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { sendPopupPush } from "@/lib/send-popup-push";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { resolveDesignDefaultAssignee } from "@/lib/design/default-assignee";

export const runtime = "nodejs";

interface DesignRequestBody {
  requesterName?: string;
  requesterPhone?: string;
  departmentId?: number;
  workType?: string;
  title?: string;
  description?: string;
  sizeSpec?: string;
  quantity?: number;
  channel?: string;
  requestedDueDate?: string;
  attachments?: string[];
  website?: string; // honeypot
}

/** prefix ของวันนี้: DG-YYYYMMDD- (เดินคนละสายกับ RepairRequest.requestNo — ตาราง/ลำดับคนละชุด) */
function dailyPrefix(now = new Date()): string {
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `DG-${dateStr}-`;
}
async function nextSeq(prefix: string): Promise<number> {
  const last = await prisma.designRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true },
  });
  const n = last ? parseInt(last.requestNo.slice(prefix.length), 10) : 0;
  return (Number.isFinite(n) ? n : 0) + 1;
}

export async function POST(request: NextRequest) {
  let body: DesignRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  // Honeypot: silently "succeed" without writing to DB
  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, requestNo: "FAKE-000" });
  }

  const ip = getClientIp(request.headers);

  try {
    // Rate limit: 5 ใบ/10 นาทีต่อ IP — ตัวนับแยกตารางของตัวเอง (design_requests) จึงไม่ปนกับ
    // ตัวนับของ report-issue (repair_requests) อยู่แล้วโดยธรรมชาติ ไม่ต้องแยก stream เหมือนที่นั่น
    // เพดานรวมทุก IP ต่อชั่วโมง — ตัวนับต่อ IP ด้านล่างหลบได้ด้วยการกระจาย IP (แต่ละใบยิงแจ้งเตือนออกนอกระบบ)
    const hourTotal = await prisma.designRequest.count({ where: { ipAddress: { not: null }, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } });
    if (hourTotal >= PUBLIC_FORM_HOURLY_CAP) {
      return NextResponse.json({ success: false, error: "ขณะนี้มีคำร้องเข้ามาจำนวนมากผิดปกติ กรุณาลองใหม่ภายหลัง หรือติดต่อฝ่าย IT โดยตรง" }, { status: 429 });
    }
    const recentCount = await prisma.designRequest.count({
      where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recentCount >= 5) {
      return NextResponse.json({ success: false, error: "ส่งคำร้องบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }

    const errors: string[] = [];
    if (!body.requesterName || !body.requesterName.trim()) errors.push("กรุณากรอกชื่อ-นามสกุลผู้ขอ");
    if (!body.workType || !body.workType.trim()) errors.push("กรุณาเลือกลักษณะงาน");
    if (!body.title || !body.title.trim()) errors.push("กรุณากรอกชื่องาน");
    if (!body.description || !body.description.trim()) errors.push("กรุณากรอกรายละเอียดงาน");
    const requestedDueDate = parseDateInput(body.requestedDueDate);
    if (!requestedDueDate) errors.push("กรุณาระบุวันที่ต้องการใช้งาน");
    if (errors.length > 0) {
      return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });
    }

    // เก็บเฉพาะ path ที่อยู่ใน design/ (กันยัด path มั่ว — คนละ prefix กับ tickets/ ของ report-issue โดยตั้งใจ)
    const MAX_FILES = 5;
    const attachments = Array.isArray(body.attachments)
      ? body.attachments.filter((p) => typeof p === "string" && /^design\/\d{4}-\d{2}-\d{2}\/\d+-[a-z0-9]+\.webp$/.test(p)).slice(0, MAX_FILES)
      : [];

    const quantity = typeof body.quantity === "number" && Number.isFinite(body.quantity) && body.quantity > 0 ? Math.round(body.quantity) : null;

    // มอบหมายอัตโนมัติให้ผู้รับเรื่องเริ่มต้น (ตั้งที่ /settings/design-work-types) — แบบเดียวกับ HIS/CRM
    // ใน report-issue/route.ts · สถานะยังเป็น new: ผู้รับเรื่องยังต้องกด "รับงาน" เพื่อยืนยันวันส่งเอง
    const autoAssignee = await resolveDesignDefaultAssignee();

    const data: Omit<Prisma.DesignRequestCreateInput, "requestNo"> = {
      requesterName: body.requesterName!.trim(),
      requesterPhone: body.requesterPhone?.trim() || null,
      workType: body.workType!.trim(),
      title: body.title!.trim(),
      description: body.description!.trim(),
      sizeSpec: body.sizeSpec?.trim() || null,
      quantity,
      channel: body.channel?.trim() || null,
      requestedDueDate: requestedDueDate!,
      attachments,
      ipAddress: ip,
      ...(autoAssignee ? { assignedToEmail: autoAssignee } : {}),
      ...(body.departmentId ? { department: { connect: { id: body.departmentId } } } : {}),
    };

    // ออกเลขลำดับรายวัน + รหัสติดตาม พร้อม retry กันชนตอน race (unique constraint P2002)
    const prefix = dailyPrefix();
    let requestNo = "";
    let trackToken = "";
    let created = false;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      const seq = await nextSeq(prefix);
      requestNo = `${prefix}${String(seq).padStart(4, "0")}`;
      trackToken = generateTrackToken();
      try {
        await prisma.designRequest.create({ data: { ...data, requestNo, trackToken } });
        created = true;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // ชน → คำนวณใหม่
        throw e;
      }
    }
    if (!created) {
      return NextResponse.json({ success: false, error: "ออกเลขคำร้องไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
    }
    // /design ครอบด้วย unstable_cache — route นี้เป็น public API ไม่ผ่าน server action จึงต้อง
    // updateTag เองตรงนี้ ไม่งั้นงานใหม่จะไม่โผล่บนกระดานจนกว่า TTL 20 วิ จะหมดอายุ
    revalidateTag(PAGE_CACHE_TAGS.design, { expire: 0 });
    // เตะหน้า /design ที่เปิดค้างไว้ให้ดึงงานใหม่ขึ้นเอง ไม่ต้องกด refresh (ดู lib/realtime/topics.ts)
    scheduleRefresh("design-requests");

    // แจ้งเตือน Discord — ใช้สวิตช์ discordEnabled เดียวกับ report-issue (ตั้งไว้ที่หน้าเดียวกัน
    // /settings/service-desk) จงใจไม่ใส่ trackToken เหตุผลเดียวกับ report-issue/route.ts
    const cfg = await getTicketConfig();
    if (cfg.discordEnabled) {
      // ต้องผ่าน after() ไม่ใช่ fire-and-forget เฉยๆ — ดูคอมเมนต์เหตุผลใน report-issue/route.ts
      const deptId = body.departmentId;
      after(async () => {
        const dept = await departmentName(deptId);
        return postDiscord({
          embeds: [{
            title: `🎨 งานสั่งทำกราฟิกใหม่ · ${requestNo}`,
            description: `**${body.title}**\n${(body.description ?? "").trim()}`.trim().slice(0, 2000),
            color: DISCORD_CATEGORY_COLOR.design,
            timestamp: new Date().toISOString(),
            fields: discordFields([
              ["ผู้ขอ", body.requesterName],
              ["เบอร์โทร", body.requesterPhone],
              ["แผนก", dept],
              ["ลักษณะงาน", body.workType],
              ["ขนาด/สเปค", body.sizeSpec],
              ["จำนวน", quantity ? String(quantity) : null],
              ["ช่องทางที่ใช้", body.channel],
              ["ต้องการภายใน", body.requestedDueDate],
              ["ไฟล์แนบ", attachments.length ? `${attachments.length} รายการ` : null],
            ]),
          }],
        }, "design").catch(() => {});
      });
    }

    // ป๊อปอัปกลางจอ/Web Push — คนละสวิตช์จาก Discord โดยตั้งใจ (ดูคอมเมนต์เดียวกันใน report-issue/route.ts)
    // ส่งแค่ค่าดิบ — ข้อความจริงประกอบจากแม่แบบที่แอดมินตั้งไว้เองที่ /settings/notify-channels
    after(() => sendPopupPush("designPendingRequests", {
      requestNo,
      name: body.requesterName ?? "ไม่ระบุชื่อ",
      detail: (body.title ?? "").trim().slice(0, 120),
    }));

    return NextResponse.json({ success: true, requestNo, trackToken });
  } catch (e) {
    console.error("design-request submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
