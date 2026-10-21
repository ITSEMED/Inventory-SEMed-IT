import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { CountEntryScreen } from "@/components/stock-count/count-entry-screen-lazy";
import { getCountSessionDetail } from "@/lib/actions/stock-count";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** หน้าเดินนับ — หน้าจอ: components/stock-count/count-entry-screen.tsx (โหลดแบบ lazy เพราะมีไลบรารีสแกน) */
export default async function StockCountEntryPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  const { sessionId } = await params;
  const id = Number(sessionId);
  if (!Number.isFinite(id)) notFound();

  const { session, items } = await getCountSessionDetail(id);
  if (!session) notFound();

  return (
    <PageShell
      title={session.category.nameTh}
      subtitle={session.status === "open" ? "เดินนับ — สแกนหรือเลือกจากรายการ" : "รอบนี้ปิดแล้ว ดูได้อย่างเดียว"}
      className="space-y-3 p-3 md:p-6"
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <CountEntryScreen
            sessionId={id}
            sessionOpen={session.status === "open"}
            categoryName={session.category.nameTh}
            items={items.map((i) => ({ stockItemId: i.stockItemId, name: i.name, unit: i.unit, location: i.location, systemOnHand: i.systemOnHand, countedQty: i.latestLine?.countedQty ?? null }))}
          />
        </div>
      </div>
    </PageShell>
  );
}
