import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { CountScreen } from "@/components/stocktake/count-screen-lazy";

export const dynamic = "force-dynamic";

export default async function StocktakeCountPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const id = Number(sessionId);
  if (!Number.isFinite(id)) notFound();

  const session = await prisma.stocktakeSession.findUnique({ where: { id } });
  if (!session) notFound();

  return (
    <PageShell
      title={session.title || `รอบตรวจนับปี ${session.fiscalYear}`}
      subtitle={session.status === "open" ? "เดินนับ — สแกนหรือค้นชื่อ" : "รอบนี้ปิดแล้ว ดูได้อย่างเดียว"}
      // หน้านี้เน้นมือถือ ไม่ต้องมีระยะห่างมาตรฐานเต็มเหมือนหน้าอื่น ให้กล้องใช้พื้นที่ได้เต็มที่
      className="space-y-3 p-3 md:p-6"
    >
      <CountScreen sessionId={id} sessionOpen={session.status === "open"} />
    </PageShell>
  );
}
