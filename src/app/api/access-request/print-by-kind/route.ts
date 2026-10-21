import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { mergeAccessRequestForms } from "@/lib/access-form-merge";
import type { AccessRequestKind } from "@prisma/client";

export const runtime = "nodejs";

const VALID_KINDS: AccessRequestKind[] = ["grant", "modify", "revoke"];

/**
 * สตรีม PDF รวม "ทุกใบ" ของ kind เดียวกัน (ขอสิทธิ์/แก้ไข/ยกเลิก) ของ**พนักงานทุกคน** เป็นไฟล์เดียว
 * เลือกกรองเฉพาะปีที่ยื่นได้ — ต่างจาก /api/access-request/print-all (รวมทุกใบของคนคนเดียว) ตรงที่
 * ตัวนี้ข้าม employeeId ไปเลย ดึงทุกคำขอของ kind (+ปี) นั้นข้ามทั้งองค์กร ใช้ตอน audit ขอดูยกชุด
 * เช่น "ขอดูใบขอสิทธิ์ทั้งหมดของปี 2568" — ต้องมีสิทธิ์ access:audit เพราะดึงข้อมูลทุกคนพร้อมกัน
 * (เข้มกว่า print-all ที่แค่ requireAuth เพราะที่นั่นจำกัดแค่คนเดียว ไม่ใช่ทั้งองค์กร)
 */
export async function GET(req: Request) {
  try {
    await requireAuth();
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }
  if (!(await hasCap("access:audit"))) {
    return NextResponse.json({ error: "ต้องมีสิทธิ์ตรวจสอบ (audit) จึงจะปริ้นรวมทุกคนได้" }, { status: 403 });
  }

  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") as AccessRequestKind | null;
  if (!kind || !VALID_KINDS.includes(kind)) {
    return NextResponse.json({ error: "ต้องระบุ kind เป็น grant/modify/revoke" }, { status: 400 });
  }

  const yearParam = url.searchParams.get("year");
  let dateRange: { gte: Date; lt: Date } | undefined;
  if (yearParam) {
    const year = Number(yearParam);
    if (!Number.isInteger(year)) return NextResponse.json({ error: "year ไม่ถูกต้อง" }, { status: 400 });
    // ขอบปีตามเวลาไทย (1 ม.ค. 00:00 น. ไทย = 31 ธ.ค. 17:00 UTC) — เดิมใช้ขอบ UTC ใบที่ยื่นคืนวันที่ 1 ม.ค. ก่อน 07:00 น. ตกไปปีก่อน
    dateRange = { gte: new Date(`${year}-01-01T00:00:00+07:00`), lt: new Date(`${year + 1}-01-01T00:00:00+07:00`) };
  }

  const rows = await prisma.accessRequest.findMany({
    where: { kind, deletedAt: null, ...(dateRange ? { createdAt: dateRange } : {}) },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (rows.length === 0) return NextResponse.json({ error: "ไม่พบคำขอที่ตรงกับเงื่อนไข" }, { status: 404 });

  const { bytes, skipped, total } = await mergeAccessRequestForms(rows.map((r) => r.id));
  if (!bytes) {
    return NextResponse.json({ error: "ยังไม่ได้ตั้งค่าแม่แบบ PDF สำหรับฟอร์มนี้ — ตั้งค่าที่ ตั้งค่า › สายอนุมัติสิทธิ์ › แบบฟอร์ม PDF ก่อน" }, { status: 404 });
  }

  const nameStamp = `${kind}-all${yearParam ? `-${yearParam}` : ""}`;
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="access-forms-${nameStamp}.pdf"`,
      "X-Total-Count": String(total),
      "X-Skipped-Count": String(skipped.length),
    },
  });
}
