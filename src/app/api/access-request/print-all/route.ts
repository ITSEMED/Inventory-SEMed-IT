import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { mergeAccessRequestForms } from "@/lib/access-form-merge";

export const runtime = "nodejs";

/** สตรีม PDF รวมทุกใบขอ/แก้ไข/ยกเลิกสิทธิ์ของคนคนเดียวเป็นไฟล์เดียว — ใช้ตอน audit ที่ต้องปริ้นย้อนหลัง
 *  ทั้งหมดของพนักงานคนหนึ่ง กรองด้วย employeeId (ถ้าผูกคำขอกับทะเบียนไว้แล้ว) หรือ firstName+lastName
 *  (คำขอที่ยังไม่ได้ผูกพนักงาน — พิมพ์ชื่อลอยตอนยื่น) */
export async function GET(req: Request) {
  try {
    await requireCap("access:view");
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }

  const url = new URL(req.url);
  const employeeIdParam = url.searchParams.get("employeeId");
  const firstName = url.searchParams.get("firstName")?.trim();
  const lastName = url.searchParams.get("lastName")?.trim();

  if (!employeeIdParam && !(firstName && lastName)) {
    return NextResponse.json({ error: "ต้องระบุ employeeId หรือ firstName+lastName" }, { status: 400 });
  }

  const employeeId = employeeIdParam ? Number(employeeIdParam) : null;
  if (employeeIdParam && !Number.isInteger(employeeId)) return NextResponse.json({ error: "employeeId ไม่ถูกต้อง" }, { status: 400 });

  const rows = await prisma.accessRequest.findMany({
    where: employeeId != null ? { employeeId, deletedAt: null } : { firstName, lastName, deletedAt: null },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (rows.length === 0) return NextResponse.json({ error: "ไม่พบคำขอของคนนี้" }, { status: 404 });

  const { bytes, skipped, total } = await mergeAccessRequestForms(rows.map((r) => r.id));
  if (!bytes) {
    return NextResponse.json({ error: "ยังไม่ได้ตั้งค่าแม่แบบ PDF สำหรับฟอร์มที่คนนี้ยื่น — ตั้งค่าที่ ตั้งค่า › สายอนุมัติสิทธิ์ › แบบฟอร์ม PDF ก่อน" }, { status: 404 });
  }

  // ค่าใน header ต้องเป็น ASCII — ชื่อไทยใส่ตรง ๆ ทำให้สร้าง response ไม่ได้ (500) จึงส่งชื่อจริงผ่าน filename* (RFC 5987)
  const nameStamp = employeeId != null ? `employee-${employeeId}` : `${firstName}-${lastName}`;
  const asciiStamp = employeeId != null ? nameStamp : "by-name";
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="access-forms-${asciiStamp}.pdf"; filename*=UTF-8''${encodeURIComponent(`access-forms-${nameStamp}.pdf`)}`,
      "X-Total-Count": String(total),
      "X-Skipped-Count": String(skipped.length),
    },
  });
}
