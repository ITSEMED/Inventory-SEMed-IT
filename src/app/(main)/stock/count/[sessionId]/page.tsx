import { notFound } from "next/navigation";
import Link from "next/link";
import { Boxes, CheckCircle2, AlertTriangle, ScanLine } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Button } from "@/components/ui/button";
import { CountLineTable } from "@/components/stock-count/count-line-table";
import { CloseCountSessionButton } from "@/components/stock-count/close-count-session-button";
import { getCountSessionDetail } from "@/lib/actions/stock-count";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function StockCountSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const id = Number(sessionId);
  if (!Number.isFinite(id)) notFound();

  const { session, items } = await getCountSessionDetail(id);
  if (!session) notFound();

  const countedCount = items.filter((i) => i.latestLine != null).length;
  const varianceCount = items.filter((i) => i.latestLine && i.latestLine.countedQty !== i.latestLine.systemOnHand).length;
  const uncountedCount = items.length - countedCount;

  return (
    <PageShell
      title={session.category.nameTh}
      subtitle={`นับสต็อกหมวด ${session.category.nameTh} · เปิดเมื่อ ${formatDate(session.openedAt)}${session.status === "closed" && session.closedAt ? ` · ปิดเมื่อ ${formatDate(session.closedAt)}` : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={
            session.status === "open"
              ? "rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
              : "rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
          }
        >
          {session.status === "open" ? "กำลังนับ" : "ปิดรอบแล้ว"}
        </span>
        {session.status === "open" && (
          <div className="flex gap-2">
            <Button asChild variant="primary" className="gap-1.5">
              <Link href={`/stock/count/${id}/entry`}><ScanLine className="h-4 w-4" /> เริ่ม/นับต่อ</Link>
            </Button>
            <CloseCountSessionButton sessionId={id} uncountedCount={uncountedCount} />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatTile label="ทั้งหมด" value={items.length.toLocaleString()} sub="รายการในหมวดนี้" icon={Boxes} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="นับแล้ว" value={countedCount.toLocaleString()} sub={`เหลืออีก ${uncountedCount.toLocaleString()} รายการ`} icon={CheckCircle2} accent={STAT_TILE_ACCENTS.emerald} />
        <StatTile label="มีส่วนต่าง" value={varianceCount.toLocaleString()} sub="รอ/ได้รับการยืนยันปรับยอดแล้ว" icon={AlertTriangle} accent={STAT_TILE_ACCENTS.amber} />
      </div>

      <SectionCard title="รายการในหมวดนี้">
        <CountLineTable sessionOpen={session.status === "open"} items={items} />
      </SectionCard>
    </PageShell>
  );
}
