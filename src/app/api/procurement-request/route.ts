import { NextResponse, type NextRequest, after } from "next/server";
import { getClientIp, PUBLIC_FORM_HOURLY_CAP } from "@/lib/client-ip";
import { prisma } from "@/lib/prisma";
import { postDiscord, departmentName, discordFields, DISCORD_CATEGORY_COLOR } from "@/lib/notify";
import { Prisma } from "@prisma/client";
import { generateTrackToken } from "@/lib/track-token-server";
import { parseDateInput } from "@/lib/utils";
import { revalidateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

export const runtime = "nodejs";

const VALID_PRIORITIES = ["low", "medium", "high"] as const;

const VALID_KINDS = ["new", "replace_broken", "replace_lost"] as const;
const KIND_LABEL: Record<string, string> = { new: "เบิกใหม่", replace_broken: "ทดแทนของเสีย", replace_lost: "ทดแทนของหาย" };
const PRIORITY_LABEL: Record<string, string> = { low: "ต่ำ", medium: "ปานกลาง", high: "สูง" };

interface Body {
  reporterName?: string;
  requesterEmployeeId?: number;
  departmentId?: number;
  items?: { itemDescription?: string; stockItemId?: number | null; quantity?: number; requestKind?: string }[];
  neededByDate?: string;
  reason?: string;
  priority?: string;
  reporterPhone?: string;
  website?: string; // honeypot
}

/** prefix ของวันนี้: PR-YYYYMMDD- */
function dailyPrefix(now = new Date()): string {
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `PR-${dateStr}-`;
}
async function nextSeq(prefix: string): Promise<number> {
  const last = await prisma.procurementRequest.findFirst({
    where: { requestNo: { startsWith: prefix } },
    orderBy: { requestNo: "desc" },
    select: { requestNo: true },
  });
  const n = last ? parseInt(last.requestNo.slice(prefix.length), 10) : 0;
  return (Number.isFinite(n) ? n : 0) + 1;
}

export async function POST(request: NextRequest) {
  let body: Body;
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
    // Rate limit: max 5 submissions per IP in the last 10 minutes
    // เพดานรวมทุก IP ต่อชั่วโมง — ตัวนับต่อ IP ด้านล่างหลบได้ด้วยการกระจาย IP (แต่ละใบยิงแจ้งเตือนออกนอกระบบ)
    const hourTotal = await prisma.procurementRequest.count({ where: { ipAddress: { not: null }, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } });
    if (hourTotal >= PUBLIC_FORM_HOURLY_CAP) {
      return NextResponse.json({ success: false, error: "ขณะนี้มีคำร้องเข้ามาจำนวนมากผิดปกติ กรุณาลองใหม่ภายหลัง หรือติดต่อฝ่าย IT โดยตรง" }, { status: 429 });
    }
    const recentCount = await prisma.procurementRequest.count({
      where: { ipAddress: ip, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recentCount >= 5) {
      return NextResponse.json({ success: false, error: "ส่งคำร้องบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }

    // Validation
    const errors: string[] = [];
    if (!body.reporterName || !body.reporterName.trim()) errors.push("กรุณาเลือกชื่อผู้ขอ");
    if (!body.departmentId) errors.push("กรุณาเลือกแผนก");
    if (body.priority && !VALID_PRIORITIES.includes(body.priority as (typeof VALID_PRIORITIES)[number])) {
      errors.push("ความเร่งด่วนไม่ถูกต้อง");
    }

    // รายการ (หลายชิ้นต่อใบ)
    const items = (body.items ?? []).map((i) => ({
      itemDescription: (i.itemDescription ?? "").trim(),
      stockItemId: i.stockItemId ?? null,
      // เพดาน 999 — ตรงกับ validateItems ฝั่งฟอร์ม · เกินแล้วตอบ error ชัด ๆ (เดิมตัดเหลือ 999 เงียบ ๆ
      // ผู้ขอไม่รู้ตัวว่าจำนวนที่ส่งไปไม่ตรงกับที่กรอก)
      quantity: i.quantity && i.quantity > 0 ? Math.floor(i.quantity) : 1,
      requestKind: i.requestKind && VALID_KINDS.includes(i.requestKind as (typeof VALID_KINDS)[number]) ? i.requestKind : "new",
    }));
    if (items.length === 0) errors.push("กรุณาระบุอุปกรณ์ที่ต้องการ");
    if (items.length > 10) errors.push("ขอได้ไม่เกิน 10 รายการต่อ 1 คำขอ");
    if (items.some((i) => !i.itemDescription)) errors.push("กรุณาระบุอุปกรณ์ให้ครบทุกรายการ");
    if (items.some((i) => i.quantity > 999)) errors.push("จำนวนต้องไม่เกิน 999 ชิ้นต่อรายการ");
    const phone = body.reporterPhone?.trim() || null;
    if (phone && (phone.length > 30 || !/^[0-9+\-\s()#]+$/.test(phone))) errors.push("เบอร์ติดต่อไม่ถูกต้อง");

    if (errors.length > 0) {
      return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });
    }

    const priority = (body.priority && VALID_PRIORITIES.includes(body.priority as (typeof VALID_PRIORITIES)[number])
      ? body.priority
      : "medium") as (typeof VALID_PRIORITIES)[number];
    // วันที่ต้องการ: รับเฉพาะรูปแบบวันที่ถูกต้อง (แปลง พ.ศ. → ค.ศ. และกันปีเพี้ยนด้วย parseDateInput)
    const neededBy = parseDateInput(body.neededByDate);

    const data: Omit<Prisma.ProcurementRequestCreateInput, "requestNo"> = {
      source: "public",
      reporterName: body.reporterName!.trim(),
      reporterPhone: phone,
      neededByDate: neededBy,
      reason: body.reason?.trim() || null,
      priority,
      ipAddress: ip,
      items: {
        create: items.map((i, idx) => ({
          lineNo: idx + 1,
          itemDescription: i.itemDescription,
          quantity: i.quantity,
          requestKind: i.requestKind,
          ...(i.stockItemId ? { stockItem: { connect: { id: i.stockItemId } } } : {}),
        })),
      },
      ...(body.departmentId ? { department: { connect: { id: body.departmentId } } } : {}),
      ...(body.requesterEmployeeId ? { requester: { connect: { id: body.requesterEmployeeId } } } : {}),
    };

    // ออกเลขลำดับรายวัน + รหัสติดตาม พร้อม retry กันชนตอน race (P2002)
    const prefix = dailyPrefix();
    let requestNo = "";
    let trackToken = "";
    let created = false;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      const seq = await nextSeq(prefix);
      requestNo = `${prefix}${String(seq).padStart(4, "0")}`;
      trackToken = generateTrackToken();
      try {
        await prisma.procurementRequest.create({ data: { ...data, requestNo, trackToken } });
        created = true;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
        throw e;
      }
    }
    if (!created) {
      return NextResponse.json({ success: false, error: "ออกเลขคำร้องไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
    }

    // /procurement กับการ์ด "ค้างเบิก" ใน /stock ครอบด้วย unstable_cache — เดิมไม่ล้างเลย คำขอใหม่จาก
    // ฟอร์มสาธารณะจึงไม่โผล่บนกระดานนานสุด 20 วิ ทั้งที่กระดิ่งขึ้นแล้ว (เจอตอนทดสอบ 2569-09-23)
    // Route Handler ต้องใช้ revalidateTag(..., { expire: 0 }) — updateTag ใช้ได้เฉพาะใน Server Action
    revalidateTag(PAGE_CACHE_TAGS.procurement, { expire: 0 });
    revalidateTag(PAGE_CACHE_TAGS.stock, { expire: 0 });
    // เตะกระดิ่งของเจ้าหน้าที่ให้ถามจำนวนใหม่ทันที (กระดิ่งถามตามรอบแค่ทุก 3 นาที — alert-pulse-provider.tsx)
    scheduleRefresh("alerts");

    // ต้องผ่าน after() ไม่ใช่ fire-and-forget เฉยๆ — ดูคอมเมนต์เหตุผลใน report-issue/route.ts
    const deptId = body.departmentId;
    after(async () => {
      const dept = await departmentName(deptId);
      return postDiscord({
        embeds: [{
          title: `🛒 คำขอเบิกอุปกรณ์ · ${requestNo}`,
          description: items.map((i) => `📦 ${i.itemDescription} × ${i.quantity} (${KIND_LABEL[i.requestKind] ?? i.requestKind})`).join("\n").slice(0, 2000),
          color: DISCORD_CATEGORY_COLOR.procurement,
          timestamp: new Date().toISOString(),
          fields: discordFields([
            ["ผู้ขอ", body.reporterName],
            ["แผนก", dept],
            ["ความเร่งด่วน", PRIORITY_LABEL[priority] ?? priority],
            ["ต้องการภายใน", neededBy ? body.neededByDate : null],
            ["เหตุผล", body.reason],
          ]),
        }],
      }, "procurement").catch(() => {});
    });

    return NextResponse.json({ success: true, requestNo, trackToken });
  } catch (e) {
    console.error("procurement-request submission failed", e);
    return NextResponse.json({ success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
