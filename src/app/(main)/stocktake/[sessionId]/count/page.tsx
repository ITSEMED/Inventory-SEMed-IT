import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { CountScreen } from "@/components/stocktake/count-screen-lazy";
import { getDiscrepancies, getRecentScans, getSessionPlaces, getSessionProgress } from "@/lib/actions/stocktake";
import { formatDateTime } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** หน้าเดินนับ — ธีม nx แบบ A "เส้นทางเดินนับ" (docs/mockups/stocktake-nx-minimal.html) · ?at= คือจุดที่เลือกมาจากหน้ารอบ */
export default async function StocktakeCountPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ at?: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const { sessionId } = await params;
  const { at } = await searchParams;
  const id = Number(sessionId);
  if (!Number.isFinite(id)) notFound();

  const session = await prisma.stocktakeSession.findUnique({ where: { id } });
  if (!session) notFound();
  const isOpen = session.status === "open";
  const title = session.title || `รอบตรวจนับปี ${session.fiscalYear}`;

  // รอบที่ปิดแล้วนับเพิ่มไม่ได้ ไม่ต้องโหลดรายการ
  const [progress, discrepancies, places, recent] = isOpen
    ? await Promise.all([getSessionProgress(id), getDiscrepancies(id), getSessionPlaces(id), getRecentScans(id, 8)])
    : [null, null, null, []];

  return (
    <PageShell
      title={title}
      subtitle={isOpen ? "เดินนับ — สแกนหรือเลือกจากรายการของจุด" : "รอบนี้ปิดแล้ว ดูได้อย่างเดียว"}
      // หน้านี้เน้นมือถือ ไม่ต้องมีระยะห่างมาตรฐานเต็มเหมือนหน้าอื่น ให้กล้องใช้พื้นที่ได้เต็มที่
      className="space-y-3 p-3 md:p-6"
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <CountScreen
            sessionId={id}
            sessionOpen={isOpen}
            title={title}
            initialPlace={at?.trim().slice(0, 100) ?? ""}
            counted={progress?.totalCounted ?? 0}
            expected={progress?.totalExpected ?? 0}
            places={places ?? []}
            pending={discrepancies?.notFound ?? []}
            recent={recent.map((r) => ({ scanId: r.scanId, label: r.label, result: r.result, previousLocation: r.previousLocation, scannedLocation: r.scannedLocation, confirmed: r.confirmed, when: formatDateTime(r.scannedAt) }))}
          />
        </div>
      </div>
    </PageShell>
  );
}
