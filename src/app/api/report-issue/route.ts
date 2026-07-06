import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export const runtime = "nodejs";

const VALID_PRIORITIES = ["low", "medium", "high"] as const;

interface ReportIssueBody {
  reporterName?: string;
  reporterPhone?: string;
  departmentId?: number;
  problemTypes?: string[];
  description?: string;
  incidentDate?: string;
  location?: string;
  priority?: string;
  website?: string; // honeypot
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

async function nextRequestNo(): Promise<string> {
  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const suffix = String(Math.floor(Math.random() * 9000) + 1000);
  return `RQ-${dateStr}-${suffix}`;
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

    const requestNo = await nextRequestNo();

    const data: Prisma.RepairRequestCreateInput = {
      requestNo,
      reporterName: body.reporterName!.trim(),
      reporterPhone: body.reporterPhone?.trim() || null,
      problemTypes: body.problemTypes!,
      description: body.description!.trim(),
      incidentDate: body.incidentDate ? new Date(body.incidentDate) : null,
      location: body.location!.trim(),
      priority: body.priority as (typeof VALID_PRIORITIES)[number],
      ipAddress: ip,
      ...(body.departmentId ? { department: { connect: { id: body.departmentId } } } : {}),
    };

    await prisma.repairRequest.create({ data });

    return NextResponse.json({ success: true, requestNo });
  } catch (e) {
    console.error("report-issue submission failed", e);
    return NextResponse.json(
      { success: false, error: "เกิดข้อผิดพลาดในการบันทึกข้อมูล กรุณาลองใหม่อีกครั้ง" },
      { status: 500 }
    );
  }
}
