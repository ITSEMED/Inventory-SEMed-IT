import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { screenFromBearer } from "@/lib/signage/signage-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIN_GAP_MS = 4 * 60_000;
const MAX_INFO_BYTES = 4096;

/** จอรายงานตัว (heartbeat) — เขียน DB เฉพาะเมื่อห่างครั้งก่อน ≥4 นาที · ไม่ revalidate แคชเด็ดขาด */
export async function POST(request: NextRequest) {
  const screen = await screenFromBearer(request);
  if (!screen) return new NextResponse(null, { status: 401 });

  let body: unknown = null;
  try { body = await request.json(); } catch { /* body ว่าง/ไม่ใช่ JSON = ไม่มีข้อมูลเสริม */ }
  const b = (body && typeof body === "object" ? body : {}) as { mediaId?: unknown; info?: unknown };
  const mediaId = typeof b.mediaId === "number" && Number.isInteger(b.mediaId) && b.mediaId > 0 && b.mediaId <= 2_147_483_647 ? b.mediaId : null;
  let info: Prisma.InputJsonValue | undefined;
  if (b.info && typeof b.info === "object" && !Array.isArray(b.info)) {
    try {
      if (Buffer.byteLength(JSON.stringify(b.info), "utf8") <= MAX_INFO_BYTES) info = b.info as Prisma.InputJsonValue;
    } catch { /* ข้าม */ }
  }

  const now = new Date();
  await prisma.signageScreen.updateMany({
    where: { id: screen.id, OR: [{ lastSeenAt: null }, { lastSeenAt: { lte: new Date(now.getTime() - MIN_GAP_MS) } }] },
    data: { lastSeenAt: now, lastMediaId: mediaId, ...(info !== undefined ? { lastInfo: info } : {}) },
  });
  return new NextResponse(null, { status: 204 });
}
