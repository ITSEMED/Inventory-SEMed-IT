import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Button } from "@/components/ui/button";
import { DiscrepancyTabs } from "@/components/stocktake/discrepancy-tabs";
import { CloseSessionButton } from "@/components/stocktake/close-session-button";
import { getSessionProgress, getDiscrepancies } from "@/lib/actions/stocktake";
import { formatDate } from "@/lib/utils";
import { getNameMap } from "@/lib/user-names.server";
import { Boxes, CheckCircle2, MapPinned, PackageX, ScanLine, Building2 } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function StocktakeSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const id = Number(sessionId);
  if (!Number.isFinite(id)) notFound();

  // progress/discrepancies ใช้แค่ id (รู้จาก params อยู่แล้ว) ไม่ได้ต้องใช้ผลของ session เลย — เดิมรอ
  // session ก่อนคนเดียวแล้วค่อยยิง 2 ตัวหลังคู่ขนาน ยิงทั้ง 3 พร้อมกันได้ตั้งแต่ต้น
  const [session, progress, discrepancies] = await Promise.all([
    prisma.stocktakeSession.findUnique({ where: { id } }),
    getSessionProgress(id),
    getDiscrepancies(id),
  ]);
  if (!session) notFound();
  const nameMap = await getNameMap([...discrepancies.mismatch.map((m) => m.scannedByEmail), ...discrepancies.unregistered.map((u) => u.scannedByEmail)]);
  const pct = progress.totalExpected > 0 ? Math.round((progress.totalCounted / progress.totalExpected) * 100) : 0;

  return (
    <PageShell
      title={session.title || `รอบตรวจนับปี ${session.fiscalYear}`}
      subtitle={`ปีงบประมาณ ${session.fiscalYear} · เปิดเมื่อ ${formatDate(session.openedAt)}${session.status === "closed" && session.closedAt ? ` · ปิดเมื่อ ${formatDate(session.closedAt)}` : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={
            session.status === "open"
              ? "rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
              : "rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
          }
        >
          {session.status === "open" ? `กำลังนับ — ${pct}%` : "ปิดรอบแล้ว"}
        </span>
        <div className="flex gap-2">
          {session.status === "open" && (
            <>
              <Button asChild variant="primary" className="gap-1.5">
                <Link href={`/stocktake/${id}/count`}><ScanLine className="h-4 w-4" /> เริ่ม/นับต่อ</Link>
              </Button>
              <CloseSessionButton sessionId={id} notFoundCount={discrepancies.notFound.length} />
            </>
          )}
        </div>
      </div>

      {session.status === "closed" && session.snapshot != null && (
        <p className="text-xs text-muted-foreground">
          ตัวเลขทั้งหน้านี้เป็น ณ วันปิดรอบ{session.closedAt ? ` (${formatDate(session.closedAt)})` : ""} — ไม่เปลี่ยนตามทะเบียนอุปกรณ์ที่แก้ภายหลัง
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="ทั้งหมด" value={progress.totalExpected.toLocaleString()} sub="เครื่องที่ใช้งาน/สำรองอยู่" icon={Boxes} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="นับแล้ว" value={`${progress.totalCounted.toLocaleString()} (${pct}%)`} sub={`เหลืออีก ${discrepancies.notFound.length.toLocaleString()} เครื่อง`} icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile label="ตำแหน่งไม่ตรง" value={progress.totalMismatch.toLocaleString()} sub="รอ/ได้รับการยืนยันย้ายแล้ว" icon={MapPinned} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="ไม่มีในระบบ" value={progress.totalUnregistered.toLocaleString()} sub="สแกนได้รหัส แต่ไม่พบทะเบียน" icon={PackageX} accent={STAT_TILE_ACCENTS.red} />
      </div>

      <SectionCard title="ความคืบหน้าตามสาขา" icon={<Building2 className="h-4 w-4" />}>
        <div className="mb-3 flex flex-wrap gap-3 text-2xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" aria-hidden />นับแล้ว ตำแหน่งตรง</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-warm" aria-hidden />นับแล้ว ตำแหน่งไม่ตรง</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-muted ring-1 ring-border" aria-hidden />ยังไม่นับ</span>
        </div>
        <div className="space-y-2">
          {progress.bySite.map((s) => {
            const sitePct = s.expected > 0 ? Math.round((s.counted / s.expected) * 100) : 0;
            return (
              <div key={s.siteLabel} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">{s.siteLabel}</span>
                  <span className="tabular-nums text-muted-foreground">{s.counted.toLocaleString()} / {s.expected.toLocaleString()} ({sitePct}%)</span>
                </div>
                {/* แถบซ้อนสี: นับแล้วตรง (เขียว) · นับแล้วแต่ตำแหน่งไม่ตรง (เหลือง) · ที่เหลือ = ยังไม่นับ (เทา) — สีมีคำอธิบายในหัวข้อ */}
                <div className="flex h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${s.siteLabel}: นับแล้วตรง ${s.counted - s.mismatch}, ตำแหน่งไม่ตรง ${s.mismatch}, ยังไม่นับ ${s.expected - s.counted}`}>
                  <div className="h-full bg-primary transition-all" style={{ width: `${s.expected > 0 ? ((s.counted - s.mismatch) / s.expected) * 100 : 0}%` }} />
                  <div className="h-full bg-warm transition-all" style={{ width: `${s.expected > 0 ? (s.mismatch / s.expected) * 100 : 0}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="รายการที่ต้องตรวจสอบ">
        <DiscrepancyTabs
          sessionOpen={session.status === "open"}
          nameMap={nameMap}
          notFound={discrepancies.notFound}
          mismatch={discrepancies.mismatch}
          unregistered={discrepancies.unregistered}
        />
      </SectionCard>
    </PageShell>
  );
}
