import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { screenFromBearer } from "@/lib/signage/signage-server";
import { validatePlayBatch } from "@/lib/signage/play-batch.pure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ส่งชุดได้ไม่ถี่กว่านี้ต่อจอ (หน้าเล่นส่งทุก 5 นาทีพร้อม beat) */
const MIN_GAP_MS = 60_000;

/**
 * ทีวีส่งยอดการเล่นรายชั่วโมงเป็นชุด (ชุด C — สเปก docs/superpowers/specs/2026-10-28-signage-play-report-design.md ข้อ 2)
 * 204 = รับแล้ว/เคยรับชุดนี้แล้ว · 400/422 = ชุดเสีย หน้าเล่นทิ้งชุดนั้น · 401 = ไม่ได้ผูก · 429 = ถี่เกิน ส่งชุดเดิมรอบหน้า
 * ไม่ revalidate แคช ไม่เขียน audit (ข้อมูลจากเครื่อง เหมือน beat)
 */
export async function POST(request: NextRequest) {
  const screen = await screenFromBearer(request);
  if (!screen) return new NextResponse(null, { status: 401 });

  let body: unknown = {};
  try { body = await request.json(); } catch { /* ไม่ใช่ JSON → ตรวจไม่ผ่านเอง */ }
  const v = validatePlayBatch(body, Date.now());
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: v.status });

  const seen = await prisma.signagePlayBatch.findUnique({ where: { screenId_batchId: { screenId: screen.id, batchId: v.batchId } }, select: { batchId: true } });
  if (seen) return new NextResponse(null, { status: 204 });
  const recent = await prisma.signagePlayBatch.findFirst({
    where: { screenId: screen.id, createdAt: { gt: new Date(Date.now() - MIN_GAP_MS) } }, select: { batchId: true },
  });
  if (recent) return new NextResponse(null, { status: 429 });

  const rows = v.rows;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.signagePlayBatch.create({ data: { screenId: screen.id, batchId: v.batchId } });
      if (rows.length === 0) return; // ทุกแถวเก่าเกินช่วง: รับชุดไว้ ทีวีจะได้เลิกส่งซ้ำ
      await tx.$executeRaw`
        INSERT INTO signage_play_stats (day, hour, screen_id, kind, ref_id, plays, seconds, updated_at)
        SELECT d, h, ${screen.id}, k, r, p, s, now()
        FROM unnest(
          ${rows.map((x) => x.day)}::date[],
          ${rows.map((x) => x.hour)}::smallint[],
          ${rows.map((x) => x.kind)}::varchar[],
          ${rows.map((x) => x.ref)}::int[],
          ${rows.map((x) => x.plays)}::int[],
          ${rows.map((x) => x.sec)}::int[]
        ) AS t(d, h, k, r, p, s)
        ON CONFLICT (day, hour, screen_id, kind, ref_id) DO UPDATE
          SET plays = signage_play_stats.plays + EXCLUDED.plays,
              seconds = signage_play_stats.seconds + EXCLUDED.seconds,
              updated_at = now()`;
    }, { timeout: 30_000, maxWait: 10_000 });
  } catch (e) {
    // ส่งชุดเดียวกันพร้อมกันสองครั้ง → ครั้งที่สองชน primary key ของ batch = ถือว่ารับแล้ว
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return new NextResponse(null, { status: 204 });
    throw e;
  }
  return new NextResponse(null, { status: 204 });
}
