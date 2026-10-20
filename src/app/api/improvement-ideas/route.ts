import { NextResponse, type NextRequest, after } from "next/server";
import { getClientIp, PUBLIC_FORM_HOURLY_CAP } from "@/lib/client-ip";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { postDiscord, departmentName, discordFields, DISCORD_CATEGORY_COLOR } from "@/lib/notify";
import { Prisma } from "@prisma/client";
import { generateTrackToken } from "@/lib/track-token-server";
import { getTicketConfig } from "@/lib/ticket-config";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

export const runtime = "nodejs";

interface ImprovementIdeaBody {
  reporterName?: string;
  reporterEmployeeId?: number;
  systemTag?: "his" | "crm" | "other";
  title?: string;
  description?: string;
  /** ขั้น 2 ของ wizard — ไม่บังคับทั้งคู่ */
  frequency?: string;
  workaround?: string;
  website?: string; // honeypot
}

/** ตัดค่าว่างให้เป็น null + จำกัดความยาวตามชนิดคอลัมน์ VarChar(200) — ฟิลด์ไม่บังคับ ไม่เข้า errors[] */
function optionalText(v: string | undefined): string | null {
  const trimmed = v?.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 200);
}

/** prefix ของวันนี้: II-YYYYMMDD- (เดินคนละสาย/คนละตารางกับ RepairRequest/DesignRequest โดยธรรมชาติ) */
function dailyPrefix(now = new Date()): string {
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `II-${dateStr}-`;
}
async function nextSeq(prefix: string): Promise<number> {
  const last = await prisma.improvementIdea.findFirst({
    where: { ideaNo: { startsWith: prefix } },
    orderBy: { ideaNo: "desc" },
    select: { ideaNo: true },
  });
  const n = last ? parseInt(last.ideaNo.slice(prefix.length), 10) : 0;
  return (Number.isFinite(n) ? n : 0) + 1;
}

const SYSTEM_TAGS = new Set(["his", "crm", "other"]);

export async function POST(request: NextRequest) {
  let body: ImprovementIdeaBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }

  // Honeypot: ทำเหมือนสำเร็จเงียบ ๆ ไม่เขียน DB จริง
  if (body.website && body.website.trim() !== "") {
    return NextResponse.json({ success: true, ideaNo: "FAKE-000" });
  }

  const ip = getClientIp(request.headers);

  try {
    // Rate limit: 5 ใบ/10 นาทีต่อ IP — ตัวนับแยกตารางของตัวเอง (improvement_ideas) เหมือน design_requests
    // เพดานรวมทุก IP ต่อชั่วโมง — ตัวนับต่อ IP ด้านล่างหลบได้ด้วยการกระจาย IP (แต่ละใบยิงแจ้งเตือนออกนอกระบบ)
    const hourTotal = await prisma.improvementIdea.count({ where: { ipAddress: { not: null }, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } });
    if (hourTotal >= PUBLIC_FORM_HOURLY_CAP) {
      return NextResponse.json({ success: false, error: "ขณะนี้มีคำร้องเข้ามาจำนวนมากผิดปกติ กรุณาลองใหม่ภายหลัง หรือติดต่อฝ่าย IT โดยตรง" }, { status: 429 });
    }
    const recentCount = await prisma.improvementIdea.count({
      where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recentCount >= 5) {
      return NextResponse.json({ success: false, error: "ส่งไอเดียบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }

    const errors: string[] = [];
    if (!body.reporterName || !body.reporterName.trim()) errors.push("กรุณากรอกชื่อผู้เสนอ");
    if (typeof body.reporterEmployeeId !== "number") errors.push("กรุณาเลือกชื่อจากทะเบียนพนักงาน");
    if (!body.systemTag || !SYSTEM_TAGS.has(body.systemTag)) errors.push("กรุณาเลือกระบบที่เกี่ยวข้อง");
    if (!body.title || !body.title.trim()) errors.push("กรุณาสรุปไอเดียของท่าน");
    else if (body.title.trim().length > 200) errors.push("สรุปไอเดียยาวเกินไป (ไม่เกิน 200 ตัวอักษร)");
    if (!body.description || !body.description.trim()) errors.push("กรุณาเล่ารายละเอียด");
    if (errors.length > 0) {
      return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });
    }

    // ยืนยันว่า reporterEmployeeId เป็นพนักงานจริงที่ยังทำงานอยู่ (T-D บังคับเลือกจากทะเบียนเท่านั้น —
    // ไม่ไว้ใจแค่ค่าที่ client ส่งมา, ดึง departmentId มาจากแถวนี้ตรง ไม่รับจาก client)
    const employee = await prisma.employee.findFirst({
      where: { id: body.reporterEmployeeId, deletedAt: null, isActive: true },
      select: { id: true, departmentId: true },
    });
    if (!employee) {
      return NextResponse.json({ success: false, error: "ไม่พบชื่อนี้ในทะเบียนพนักงาน กรุณาเลือกใหม่จากรายชื่อ" }, { status: 400 });
    }

    const data: Omit<Prisma.ImprovementIdeaCreateInput, "ideaNo" | "reporter"> = {
      reporterName: body.reporterName!.trim(),
      systemTag: body.systemTag!,
      title: body.title!.trim(),
      description: body.description!.trim(),
      frequency: optionalText(body.frequency),
      workaround: optionalText(body.workaround),
      ipAddress: ip,
      ...(employee.departmentId ? { department: { connect: { id: employee.departmentId } } } : {}),
    };

    // ออกเลขลำดับรายวัน + รหัสอ้างอิง พร้อม retry กันชนตอน race (unique constraint P2002)
    const prefix = dailyPrefix();
    let ideaNo = "";
    let trackToken = "";
    let created = false;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      const seq = await nextSeq(prefix);
      ideaNo = `${prefix}${String(seq).padStart(4, "0")}`;
      trackToken = generateTrackToken();
      try {
        await prisma.improvementIdea.create({
          data: { ...data, ideaNo, trackToken, reporter: { connect: { id: employee.id } } },
        });
        created = true;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // ชน → คำนวณใหม่
        throw e;
      }
    }
    if (!created) {
      return NextResponse.json({ success: false, error: "ออกเลขไอเดียไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
    }

    // /improvement-ideas เองยังเป็น force-dynamic ธรรมดา (ไม่ครอบ unstable_cache) แต่ยัง updateTag
    // ไว้เผื่อกระดาน Nexus (T-K) ครอบ cache ทีหลัง
    revalidateTag(PAGE_CACHE_TAGS.improvementIdeas, { expire: 0 });

    // แจ้งเตือน Discord — สวิตช์เดียวกับฟอร์มสาธารณะอื่น (/settings/service-desk) จงใจไม่ใส่ trackToken
    const cfg = await getTicketConfig();
    if (cfg.discordEnabled) {
      // ต้องผ่าน after() ไม่ใช่ fire-and-forget เฉยๆ — ดูคอมเมนต์เหตุผลใน report-issue/route.ts
      // departmentId มาจาก employee ที่ยืนยันแล้วข้างบน (ไม่ใช่ input จาก client) จึงเชื่อได้เลย
      const deptId = employee.departmentId;
      after(async () => {
        const dept = await departmentName(deptId);
        return postDiscord({
          embeds: [{
            title: `💡 ไอเดียปรับปรุงพัฒนาระบบใหม่ · ${ideaNo}`,
            description: `**${body.title}**\n${(body.description ?? "").trim()}`.trim().slice(0, 2000),
            color: DISCORD_CATEGORY_COLOR.idea,
            timestamp: new Date().toISOString(),
            fields: discordFields([
              ["ผู้เสนอ", body.reporterName],
              ["แผนก", dept],
              ["ระบบที่เกี่ยวข้อง", body.systemTag?.toUpperCase()],
              ["เจอบ่อยแค่ไหน", body.frequency],
              ["วิธีแก้ชั่วคราวตอนนี้", body.workaround],
            ]),
          }],
        }, "idea").catch(() => {});
      });
    }

    return NextResponse.json({ success: true, ideaNo, trackToken });
  } catch (e) {
    console.error("improvement-idea submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
