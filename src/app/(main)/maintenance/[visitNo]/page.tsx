import { Breadcrumb } from "@/components/layout/breadcrumb";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { getSignedUrls } from "@/lib/media";
import { getVendors } from "@/lib/lookups";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { VisitDetailHeader, type VisitDetailFull } from "@/components/maintenance/visit-detail-body";
import { MaintenanceTracker } from "@/components/maintenance/maintenance-tracker";
import { VISIT_ROUND_SELECT, VISIT_ROUND_ORDER, toVisitRounds, roundSignaturePaths } from "@/lib/queries/visit-rounds";
import { getExpenseCreateContext } from "@/lib/queries/expense-context";
import { VisitPageBody } from "./visit-page-body";

export const dynamic = "force-dynamic";

/**
 * หน้าเต็มของใบงานเข้าซ่อมบำรุงหนึ่งใบ — เดิมดูได้แค่ผ่าน dialog popup เท่านั้น ส่งลิงก์ให้เพื่อนร่วมทีมไม่ได้
 * (ที่มา: /repairs/history ลิงก์ไป /maintenance?visit={id} ซึ่งไม่มีโค้ดตรงไหนอ่าน query นี้เลย — ตายทุกครั้ง)
 * ใช้ VisitDetailBody ตัวเดียวกับ dialog (visit-detail-dialog.tsx) เพื่อไม่ให้พฤติกรรมสองที่เพี้ยนไปจากกัน
 */
export default async function MaintenanceVisitPage({ params }: { params: Promise<{ visitNo: string }> }) {
  await requireAuth();
  const { visitNo } = await params;

  const visit = await prisma.maintenanceVisit.findUnique({
    where: { visitNo },
    include: {
      asset: { select: { id: true, assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } },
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

  return (
    <PageShell title={`ใบงานเข้าหน้างาน ${visit.visitNo}`} subtitle={full.assetLabel}>
      <Breadcrumb items={[{ label: "ช่างเข้าซ่อมบำรุง", href: "/maintenance" }, { label: visit.visitNo }]} />
      <BackButton fallback="/maintenance" label="กลับรายการช่างเข้าหน้างาน" />
      {/* stepper กลางตัวเดียวกับใบยืม/ใบซ่อม/คำร้อง — เดิมหน้านี้มีแค่ badge บอกสถานะ */}
      <MaintenanceTracker
        visit={{
          status: full.status,
          createdAt: full.createdAt,
          completedDate: full.completedDate,
          rounds: full.rounds,
        }}
      />
      <div className="surface overflow-hidden rounded-2xl p-0">
        <VisitDetailHeader visit={full} />
        <div className="p-6 pt-4">
          <VisitPageBody
            visit={full} vendorNames={vendors.map((v) => v.name)}
            assetDbId={visit.asset.id} expenseContext={expenseContext}
          />
        </div>
      </div>
    </PageShell>
  );
}
