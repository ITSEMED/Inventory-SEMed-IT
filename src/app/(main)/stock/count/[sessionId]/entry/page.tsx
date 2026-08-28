import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { CountEntryScreen } from "@/components/stock-count/count-entry-screen-lazy";
import { getCountSessionDetail } from "@/lib/actions/stock-count";

export const dynamic = "force-dynamic";

export default async function StockCountEntryPage({ params }: { params: Promise<{ sessionId: string }> }) {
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
      <CountEntryScreen
        sessionId={id}
        sessionOpen={session.status === "open"}
        items={items.map((i) => ({ stockItemId: i.stockItemId, name: i.name, unit: i.unit, systemOnHand: i.systemOnHand }))}
      />
    </PageShell>
  );
}
