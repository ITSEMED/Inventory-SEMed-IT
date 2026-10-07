import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { ProcurementStatusView } from "@/components/procurement/procurement-status-view";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackNav, TrackNotFound } from "@/components/public/track-frame";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามคำขอเบิกอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "สถานะคำขอเบิกอุปกรณ์ IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function TrackRequestStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const normalized = normalizeTrackToken(token);

  const raw = normalized.length === TRACK_TOKEN_LENGTH
    ? await prisma.procurementRequest.findUnique({
        where: { trackToken: normalized },
        include: { department: { select: { name: true } }, items: { orderBy: { lineNo: "asc" } } },
      })
    : null;

  // เลข asset ที่จ่ายแล้วต่อรายการ — batch-fetch ชื่อ
  const assetIds = (raw?.items ?? []).map((i) => i.createdAssetId).filter((x): x is number => x != null);
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true } })
    : [];
  const assetById = new Map(assets.map((a) => [a.id, a.assetId]));
  // หน้าสาธารณะ — ระบุฟิลด์ทีละตัว ไม่ spread ทั้งแถว (อีเมลเจ้าหน้าที่/IP ผู้ขอต้องไม่หลุดไปถึงผู้ใช้)
  const req = raw
    ? {
        requestNo: raw.requestNo,
        status: raw.status,
        reporterName: raw.reporterName,
        department: raw.department,
        resolutionNote: raw.resolutionNote,
        createdAt: raw.createdAt,
        closedAt: raw.closedAt,
        items: raw.items.map((i) => ({
          lineNo: i.lineNo, itemDescription: i.itemDescription, quantity: i.quantity, issuedQty: i.issuedQty,
          status: i.status, createdAssetLabel: i.createdAssetId ? assetById.get(i.createdAssetId) ?? null : null,
          // เหตุผลรายการที่ไม่อนุมัติ — ผู้ขอต้องรู้ว่าทำไมไม่ได้ของ (ไม่ใช่แค่เห็นว่า "ตัดออก")
          resolutionNote: i.status === "rejected" || i.status === "cancelled" ? i.resolutionNote : null,
        })),
      }
    : null;

  return (
    <PublicShell width={req ? "2xl" : "md"} service="procurement">
      <TrackNav />
      {req ? <ProcurementStatusView req={req} trackToken={normalized} /> : <TrackNotFound token={token} newHref="/procurement-request" newLabel="ขอเบิกใหม่" />}
      <PublicFooter />
    </PublicShell>
  );
}
