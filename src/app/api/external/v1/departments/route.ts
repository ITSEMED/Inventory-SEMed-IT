import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withExternalApi } from "@/lib/external-api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/external/v1/departments — รายชื่อแผนกสำหรับระบบภายนอกที่ถือ api key ที่มี scope "departments" */
export const GET = withExternalApi("departments", async () => {
  const departments = await prisma.department.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      code: true,
      name: true,
      site: { select: { id: true, code: true, name: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json({ data: departments, count: departments.length });
});
