import "server-only";
import { prisma } from "@/lib/prisma";
import { isDeclinedRequest } from "@/lib/request-declined";
import type { ClosedItem } from "./satisfaction.pure";

/**
 * งานที่ปิดใน `days` วันล่าสุด ที่ผู้แจ้งให้คะแนนได้ — ฐานของ /reports/satisfaction (ดู satisfaction.pure.ts)
 * คำร้อง: สถานะ closed ในช่องที่ RequestStream.collectRating = true ไม่นับใบที่ไม่รับดำเนินการ (API ให้คะแนนปฏิเสธใบพวกนั้น)
 * งานกราฟิก: ส่งมอบแล้ว (delivered) — เงื่อนไขเดียวกับตัวหารของ /performance (loadRatings ใน actions/performance.ts)
 * ค่าที่คืนเป็น string ล้วน (ไม่มี Date) เผื่อหน้าเรียกผ่านแคช
 */
export async function loadSatisfactionItems(days: number): Promise<{ items: ClosedItem[]; channelOrder: string[] }> {
  const range = { gte: new Date(Date.now() - days * 86_400_000) };
  const [requests, designs, streams] = await Promise.all([
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: "closed", closedAt: range, stream: { collectRating: true } },
      select: { id: true, requestNo: true, description: true, closedAt: true, rating: true, ratingComment: true, ratedAt: true, resolutionNote: true, stream: { select: { code: true, name: true } } },
    }),
    prisma.designRequest.findMany({
      where: { deletedAt: null, status: "delivered", deliveredAt: range },
      select: { id: true, requestNo: true, title: true, deliveredAt: true, rating: true, ratingComment: true, ratedAt: true },
    }),
    prisma.requestStream.findMany({ where: { collectRating: true }, orderBy: { id: "asc" }, select: { code: true } }),
  ]);

  const items: ClosedItem[] = [];
  for (const r of requests) {
    if (!r.closedAt || isDeclinedRequest({ status: "closed", resolutionNote: r.resolutionNote })) continue;
    items.push({
      kind: "request", id: r.id, requestNo: r.requestNo, topic: r.description.slice(0, 140),
      channelKey: r.stream?.code ?? "it_support", channelLabel: r.stream?.name ?? "IT Support",
      closedAt: r.closedAt.toISOString(), rating: r.rating, comment: r.ratingComment, ratedAt: r.ratedAt?.toISOString() ?? null,
    });
  }
  for (const d of designs) {
    if (!d.deliveredAt) continue;
    items.push({
      kind: "design", id: d.id, requestNo: d.requestNo, topic: d.title, channelKey: "design", channelLabel: "งานกราฟิก",
      closedAt: d.deliveredAt.toISOString(), rating: d.rating, comment: d.ratingComment, ratedAt: d.ratedAt?.toISOString() ?? null,
    });
  }
  return { items, channelOrder: [...streams.map((s) => s.code), "design"] };
}
