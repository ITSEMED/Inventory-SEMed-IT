import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { StocktakeRoundView } from "@/components/stocktake/stocktake-round-view";
import { getSessionProgress, getDiscrepancies, getSessionPlaces } from "@/lib/actions/stocktake";
import { daysUntil, formatDate, formatDateTime } from "@/lib/utils";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import type { StocktakeView } from "@/components/stocktake/stocktake-progress";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const VIEWS: StocktakeView[] = ["pending", "mismatch", "unreg"];

/** หน้ารอบตรวจนับ — ธีม nx แบบ A "เส้นทางเดินนับ" (docs/mockups/stocktake-nx-minimal.html) */
export default async function StocktakeSessionPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ view?: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const { sessionId } = await params;
  const { view } = await searchParams;
  const id = Number(sessionId);
  if (!Number.isFinite(id)) notFound();

  // ทั้งสี่ตัวใช้แค่ id (รู้จาก params อยู่แล้ว) — ยิงพร้อมกันได้ตั้งแต่ต้น
  const [session, progress, discrepancies, places] = await Promise.all([
    prisma.stocktakeSession.findUnique({ where: { id } }),
    getSessionProgress(id),
    getDiscrepancies(id),
    getSessionPlaces(id),
  ]);
  if (!session) notFound();
  const nameMap = await getNameMap([session.openedByEmail, ...discrepancies.mismatch.map((m) => m.scannedByEmail), ...discrepancies.unregistered.map((u) => u.scannedByEmail)]);
  const isOpen = session.status === "open";
  const title = session.title || `รอบตรวจนับปี ${session.fiscalYear}`;
  const by = resolveName(nameMap, session.openedByEmail);
  const days = Math.max(-(daysUntil(session.openedAt) ?? 0), 0);

  return (
    <PageShell
      title={title}
      subtitle={`ปีงบประมาณ ${session.fiscalYear} · เปิดเมื่อ ${formatDate(session.openedAt)}${!isOpen && session.closedAt ? ` · ปิดเมื่อ ${formatDate(session.closedAt)}` : ""}`}
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <StocktakeRoundView
            sessionId={id}
            title={title}
            meta={`ปีงบประมาณ ${session.fiscalYear} · เปิดเมื่อ ${formatDate(session.openedAt)}${by ? ` โดย ${by}` : ""}${!isOpen && session.closedAt ? ` · ปิดเมื่อ ${formatDate(session.closedAt)}` : ""}`}
            sessionOpen={isOpen}
            note={isOpen ? (days > 0 ? `เปิดมา ${days.toLocaleString()} วัน` : "เปิดวันนี้") : session.snapshot != null ? "ตัวเลข ณ วันปิดรอบ ไม่เปลี่ยนตามทะเบียนที่แก้ภายหลัง" : undefined}
            totals={{ expected: progress.totalExpected, counted: progress.totalCounted, mismatch: progress.totalMismatch, unregistered: progress.totalUnregistered }}
            places={places}
            notFound={discrepancies.notFound}
            mismatch={discrepancies.mismatch.map((m) => ({ ...m, scannedBy: resolveName(nameMap, m.scannedByEmail) }))}
            unregistered={discrepancies.unregistered.map((u) => ({ scanId: u.scanId, rawCode: u.rawCode, scannedLocation: u.scannedLocation, when: formatDateTime(u.scannedAt), scannedBy: resolveName(nameMap, u.scannedByEmail) }))}
            initialView={VIEWS.find((v) => v === view) ?? "pending"}
          />
        </div>
      </div>
    </PageShell>
  );
}
