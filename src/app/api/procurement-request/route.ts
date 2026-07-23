import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { postDiscord } from "@/lib/notify";
import { Prisma } from "@prisma/client";
import { generateTrackToken } from "@/lib/track-token-server";
import { parseDateInput } from "@/lib/utils";

export const runtime = "nodejs";

const VALID_PRIORITIES = ["low", "medium", "high"] as const;

const VALID_KINDS = ["new", "replace_broken", "replace_lost"] as const;

interface Body {
  reporterName?: string;
  requesterEmployeeId?: number;
  departmentId?: number;
  itemDescription?: string;
  stockItemId?: number;
  quantity?: number;
  requestKind?: string;
  neededByDate?: string;
  reason?: string;
  priority?: string;
  website?: string; // honeypot
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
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

  const ip = getClientIp(request);

  try {
    // Rate limit: max 5 submissions per IP in the last 10 minutes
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
    if (!body.itemDescription || !body.itemDescription.trim()) errors.push("กรุณาระบุอุปกรณ์ที่ต้องการ");
    if (body.priority && !VALID_PRIORITIES.includes(body.priority as (typeof VALID_PRIORITIES)[number])) {
      errors.push("ความเร่งด่วนไม่ถูกต้อง");
    }
    if (errors.length > 0) {
      return NextResponse.json({ success: false, error: errors.join(", ") }, { status: 400 });
    }

    const qty = body.quantity && body.quantity > 0 ? Math.floor(body.quantity) : 1;
    const priority = (body.priority && VALID_PRIORITIES.includes(body.priority as (typeof VALID_PRIORITIES)[number])
      ? body.priority
      : "medium") as (typeof VALID_PRIORITIES)[number];
    const requestKind = body.requestKind && VALID_KINDS.includes(body.requestKind as (typeof VALID_KINDS)[number])
      ? body.requestKind
      : "new";
    // วันที่ต้องการ: รับเฉพาะรูปแบบวันที่ถูกต้อง (แปลง พ.ศ. → ค.ศ. และกันปีเพี้ยนด้วย parseDateInput)
    const neededBy = parseDateInput(body.neededByDate);

    const data: Omit<Prisma.ProcurementRequestCreateInput, "requestNo"> = {
      source: "public",
      reporterName: body.reporterName!.trim(),
      itemDescription: body.itemDescription!.trim(),
      quantity: qty,
      requestKind,
      neededByDate: neededBy,
      reason: body.reason?.trim() || null,
      priority,
      ipAddress: ip,
      ...(body.departmentId ? { department: { connect: { id: body.departmentId } } } : {}),
      ...(body.stockItemId ? { stockItem: { connect: { id: body.stockItemId } } } : {}),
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

    postDiscord({
      content: `🛒 **คำขอเบิกอุปกรณ์** ${requestNo}\n👤 ${body.reporterName!.trim()}\n📦 ${body.itemDescription!.trim()} × ${qty} · ⚡ ${priority}${body.reason?.trim() ? `\n📝 ${body.reason.trim().slice(0, 300)}` : ""}`,
    }).catch(() => {});

    return NextResponse.json({ success: true, requestNo, trackToken });
  } catch (e) {
    console.error("procurement-request submission failed", e);
    return NextResponse.json({ success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
