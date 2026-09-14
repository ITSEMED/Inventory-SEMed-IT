import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

export const runtime = "nodejs";

/** เหมือน getClientIp() ใน api/improvement-ideas/route.ts */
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

/**
 * กดสนับสนุนไอเดีย (T-D) — บังคับระบุ employeeId จริงจากทะเบียนพนักงาน กันซ้ำจริงฝั่งเซิร์ฟเวอร์ด้วย
 * unique(idea_id, employee_id) บนตาราง idea_supporters (P2002 = สนับสนุนไปแล้ว ไม่ใช่ error)
 *
 * ตั้งใจ "สนับสนุนได้ทางเดียว ถอนไม่ได้" — ไม่มี DELETE endpoint คู่กัน (T-D: ตัวเลขนี้คือเฮดเคานต์
 * ข้อเท็จจริง "จำนวนคนที่เจอปัญหาเดียวกัน" ไม่ใช่ปุ่มไลก์ที่กดสลับได้)
 *
 * rate limit ผ่านตาราง AuditLog แบบเดียวกับ api/design-request/upload/route.ts (entity แยกของตัวเอง
 * กันไม่ให้ปนกับตัวนับอื่น) — จำกัดหลวมกว่าการ "ส่งไอเดียใหม่" เพราะเป็นแค่กดปุ่มเดียว ไม่ใช่กรอกฟอร์ม
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const ideaId = Number(idParam);
  if (!Number.isInteger(ideaId)) {
    return NextResponse.json({ success: false, error: "ไม่พบไอเดียนี้" }, { status: 400 });
  }

  let body: { employeeId?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  }
  if (typeof body.employeeId !== "number") {
    return NextResponse.json({ success: false, error: "กรุณาเลือกชื่อตัวเองก่อนสนับสนุน" }, { status: 400 });
  }

  const ip = getClientIp(request);

  try {
    const entityRef = ip.slice(0, 60);
    const recent = await prisma.auditLog.count({
      where: { entity: "idea_support", entityRef, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    if (recent >= 30) {
      return NextResponse.json({ success: false, error: "สนับสนุนบ่อยเกินไป กรุณาลองใหม่ภายหลัง" }, { status: 429 });
    }

    const [idea, employee] = await Promise.all([
      prisma.improvementIdea.findFirst({
        where: { id: ideaId, published: true, deletedAt: null, status: { not: "rejected" } },
        select: { id: true },
      }),
      prisma.employee.findFirst({
        where: { id: body.employeeId, deletedAt: null, isActive: true },
        select: { id: true },
      }),
    ]);
    if (!idea) return NextResponse.json({ success: false, error: "ไม่พบไอเดียนี้ หรือยังไม่เปิดให้สนับสนุน" }, { status: 404 });
    if (!employee) return NextResponse.json({ success: false, error: "ไม่พบชื่อนี้ในทะเบียนพนักงาน กรุณาเลือกใหม่จากรายชื่อ" }, { status: 400 });

    try {
      await prisma.ideaSupporter.create({ data: { ideaId, employeeId: employee.id } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return NextResponse.json({ success: false, error: "คุณสนับสนุนไอเดียนี้ไปแล้ว" }, { status: 409 });
      }
      throw e;
    }

    // เขียน audit log เป็นตัวนับ rate-limit ด้วย — ไม่ให้พังทั้ง request ถ้าเขียนไม่สำเร็จ
    prisma.auditLog
      .create({ data: { entity: "idea_support", entityId: ideaId, entityRef, action: "create", summary: "กดสนับสนุนไอเดีย", byEmail: null } })
      .catch((e) => console.error("idea_support audit log failed (rate-limit counter ลดความแม่นยำ)", e));

    revalidateTag(PAGE_CACHE_TAGS.improvementIdeas, { expire: 0 });

    const supporterCount = await prisma.ideaSupporter.count({ where: { ideaId } });
    return NextResponse.json({ success: true, supporterCount });
  } catch (e) {
    console.error("idea support failed", e);
    return NextResponse.json({ success: false, error: "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
