import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { StockCountSheetNx } from "@/components/stock-count/stock-count-sheet-nx";
import { getCountSessionDetail } from "@/lib/actions/stock-count";
import { formatDate } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** ใบนับของรอบ — หน้าจอ: components/stock-count/stock-count-sheet-nx.tsx */
export default async function StockCountSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  const { sessionId } = await params;
  const id = Number(sessionId);
  if (!Number.isFinite(id)) notFound();

  const { session, items } = await getCountSessionDetail(id);
  if (!session) notFound();
  const open = session.status === "open";

  return (
    <PageShell title={session.category.nameTh} subtitle={`นับสต็อก รอบที่ ${session.id} · ${open ? "กำลังนับ" : "ปิดรอบแล้ว"}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <StockCountSheetNx
            sessionId={id} categoryName={session.category.nameTh} open={open}
            openedLabel={formatDate(session.openedAt)} closedLabel={session.closedAt ? formatDate(session.closedAt) : null} openedBy={session.openedByEmail}
            items={items}
          />
        </div>
      </div>
    </PageShell>
  );
}
