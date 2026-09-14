import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyExternalApiKey } from "@/lib/external-api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/external/v1/employees — รายชื่อพนักงานสำหรับระบบภายนอกที่ถือ api key ที่มี scope "employees"
 * คืนเฉพาะฟิลด์ non-sensitive (ไม่มีเลขบัตรประชาชน/m365 credential/รูป) — คนที่ถูกลบ (soft-delete)
 * ไม่ถูกส่งออกเลย
 *
 * Query: `?active=true` กรองเฉพาะคนที่ isActive=true (ค่าเริ่มต้น = ส่งทุกคนที่ไม่ถูกลบ ทั้ง active/inactive)
 */
export async function GET(request: NextRequest) {
  const auth = await verifyExternalApiKey(request, "employees");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const activeOnly = request.nextUrl.searchParams.get("active") === "true";

  const employees = await prisma.employee.findMany({
    where: { deletedAt: null, ...(activeOnly ? { isActive: true } : {}) },
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      email: true,
      phone: true,
      jobTitle: true,
      isActive: true,
      department: { select: { id: true, code: true, name: true } },
    },
    orderBy: { fullName: "asc" },
  });

  return NextResponse.json({
    data: employees.map((e) => ({
      id: e.id,
      employeeCode: e.employeeCode,
      fullName: e.fullName,
      email: e.email,
      phone: e.phone,
      jobTitle: e.jobTitle,
      isActive: e.isActive,
      department: e.department,
    })),
    count: employees.length,
  });
}
