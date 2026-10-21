import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { TH_TIME_ZONE } from "@/lib/utils";
import { thDateKey } from "@/lib/business-hours";
import { getSignedUrls } from "@/lib/media";
import { getVendors } from "@/lib/lookups";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import type { VisitDetailFull } from "@/components/maintenance/visit-detail-body";
import { VisitDetailNx } from "@/components/maintenance/visit-detail-nx";
import { VISIT_ROUND_SELECT, VISIT_ROUND_ORDER, toVisitRounds, roundSignaturePaths } from "@/lib/queries/visit-rounds";
import { getExpenseCreateContext } from "@/lib/queries/expense-context";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/**
 * หน้าเต็มของใบงานช่างเข้าหน้างานหนึ่งใบ (ธีม nx) — มี URL ส่งให้เพื่อนร่วมทีมได้
 * หน้าต่างดูเร็วในหน้าอุปกรณ์ (visit-detail-dialog.tsx) ยังใช้ VisitDetailBody เดิม · action ทุกตัวเป็นชุดเดียวกัน
 */
export default async function MaintenanceVisitPage({ params }: { params: Promise<{ visitNo: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  await requireAuth();
  const { visitNo } = await params;

  const visit = await prisma.maintenanceVisit.findUnique({
    where: { visitNo },
    include: {
      asset: { select: { id: true, assetId: true, deviceName: true, brand: true, location: true, category: { select: { nameTh: true } } } },
      parts: true,
      rounds: { select: VISIT_ROUND_SELECT, orderBy: VISIT_ROUND_ORDER },
      attachments: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!visit || visit.deletedAt) notFound();

  const mediaPaths = [
    ...(visit.signaturePath ? [visit.signaturePath] : []),
    ...roundSignaturePaths(visit.rounds),
    ...visit.attachments.map((a) => a.filePath),
  ];
  const [signed, nameMap, vendors, expenseContext] = await Promise.all([
    getSignedUrls(mediaPaths),
    getNameMap([visit.createdByEmail]),
    getVendors(),
    getExpenseCreateContext(visit.id, visit.completedDate?.toISOString() ?? visit.visitDate.toISOString()),
  ]);

  const full: VisitDetailFull = {
    id: visit.id, visitNo: visit.visitNo, assetId: visit.asset.assetId,
    assetLabel: visit.asset.deviceName ?? visit.asset.brand ?? visit.asset.category.nameTh,
    visitDate: visit.visitDate.toISOString(), completedDate: visit.completedDate ? visit.completedDate.toISOString() : null,
    kind: visit.kind, status: visit.status,
    vendorName: visit.vendorName, technicianName: visit.technicianName,
    signaturePath: visit.signaturePath, signatureUrl: visit.signaturePath ? (signed[visit.signaturePath] ?? null) : null,
    signedAt: visit.signedAt ? visit.signedAt.toISOString() : null,
    workSummary: visit.workSummary, laborCost: visit.laborCost != null ? Number(visit.laborCost) : null,
    parts: visit.parts.map((p) => ({ name: p.name, quantity: p.quantity, unitPrice: Number(p.unitPrice), remark: p.remark })),
    rounds: toVisitRounds(visit.rounds, signed),
    attachments: visit.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
    createdByEmail: visit.createdByEmail, createdByName: resolveName(nameMap, visit.createdByEmail), createdAt: visit.createdAt.toISOString(),
  };

  const now = new Date();
  const nowHM = new Intl.DateTimeFormat("en-GB", { timeZone: TH_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);

  return (
    <PageShell title={`ใบงานเข้าหน้างาน ${visit.visitNo}`} subtitle={full.assetLabel}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <VisitDetailNx
            visit={full} where={visit.asset.location} assetDbId={visit.asset.id}
            vendorNames={vendors.map((v) => v.name)} expenseContext={expenseContext}
            todayKey={thDateKey(now)} nowHM={nowHM}
          />
        </div>
      </div>
    </PageShell>
  );
}
