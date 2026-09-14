import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyExternalApiKey } from "@/lib/external-api-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/external/v1/sites — รายชื่อสาขาจริงสำหรับระบบภายนอกที่ถือ api key ที่มี scope "sites"
 *
 * กรองเฉพาะ `kind: "branch"` (สาขาจริงที่ Asset.siteId ใช้ — ดู CLAUDE.md เรื่อง Sites) — ไม่รวม
 * รายการ kind "building" (111/115/123/PERFECT ฯลฯ ที่ใช้แค่ผังชั้น/IPAM/แร็คภายในสาขา HOSPITAL
 * ไม่ใช่ "สาขา" ในความหมายทางธุรกิจที่ระบบภายนอกควรรู้จัก)
 */
export async function GET(request: NextRequest) {
  const auth = await verifyExternalApiKey(request, "sites");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const sites = await prisma.site.findMany({
    where: { kind: "branch" },
    select: { id: true, code: true, name: true, address: true, contactName: true, contactPhone: true },
    orderBy: { name: "asc" },
  });

  return NextResponse.json({ data: sites, count: sites.length });
}
