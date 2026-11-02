import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { screenFromBearer } from "@/lib/signage/signage-server";
import { shotPathFor, validateShotBody } from "@/lib/signage/shot.pure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIN_GAP_MS = 20_000;

/** จอส่งผลถ่ายภาพหน้าจอ — ภาพล่าสุดภาพเดียวต่อจอ · ไม่ล้างแคช manifest · ไม่เขียน audit (เหมือน beat) */
export async function POST(request: NextRequest) {
  const screen = await screenFromBearer(request);
  if (!screen) return new NextResponse(null, { status: 401 });

  const v = validateShotBody(request.headers.get("content-type"), new Uint8Array(await request.arrayBuffer()));
  if (!v.ok) return new NextResponse(null, { status: v.httpStatus });

  const cur = await prisma.signageScreen.findUnique({ where: { id: screen.id }, select: { shotAt: true, shotPath: true } });
  const now = new Date();
  if (cur?.shotAt && cur.shotAt.getTime() > now.getTime() - MIN_GAP_MS) return new NextResponse(null, { status: 429 });

  const storage = createAdminClient().storage.from(MEDIA_BUCKET);
  if (v.status !== "ok") {
    await prisma.signageScreen.update({ where: { id: screen.id }, data: { shotAt: now, shotStatus: v.status } });
  } else {
    const path = shotPathFor(screen.id, now.getTime());
    const up = await storage.upload(path, v.bytes, { contentType: "image/jpeg", upsert: false });
    if (up.error) return new NextResponse(null, { status: 503 });
    await prisma.signageScreen.update({ where: { id: screen.id }, data: { shotAt: now, shotStatus: "ok", shotPath: path } });
    if (cur?.shotPath) await storage.remove([cur.shotPath]).catch(() => {});
  }
  scheduleRefresh("signage");
  return new NextResponse(null, { status: 204 });
}
