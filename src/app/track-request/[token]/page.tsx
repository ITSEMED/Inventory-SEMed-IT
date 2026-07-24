import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { ShoppingCart, ShieldCheck, SearchX, ArrowLeft, Search } from "lucide-react";
import { ProcurementStatusView } from "@/components/procurement/procurement-status-view";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";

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
  const req = raw
    ? {
        ...raw,
        items: raw.items.map((i) => ({
          lineNo: i.lineNo, itemDescription: i.itemDescription, quantity: i.quantity,
          status: i.status, createdAssetLabel: i.createdAssetId ? assetById.get(i.createdAssetId) ?? null : null,
        })),
      }
    : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-2xl">
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <ShoppingCart className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามคำขอเบิกอุปกรณ์</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">สถานะคำขอเบิกอุปกรณ์ IT</p>
          </div>
          <a href="/track-request" className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.07] px-4 py-2 text-xs font-medium text-primary backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-primary/[0.12]">
            <ArrowLeft className="h-3.5 w-3.5" /> ค้นหาด้วยรหัสอื่น <Search className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          {req ? (
            <ProcurementStatusView req={req} />
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบคำขอนี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">กรุณาตรวจสอบรหัสติดตามอีกครั้ง (รหัสของคำขอเบิก แยกจากรหัสแจ้งซ่อม)</p>
              </div>
              <p className="break-all font-mono text-xs text-muted-foreground">{token.slice(0, 40)}</p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <a href="/track-request" className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/15">
                  <Search className="h-3.5 w-3.5" /> ลองใส่รหัสใหม่
                </a>
                <a href="/procurement-request" className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                  ขอเบิกใหม่ →
                </a>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary/70" /> โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department</div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ</p>
        </div>
      </div>
    </div>
  );
}
