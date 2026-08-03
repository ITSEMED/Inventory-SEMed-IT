import { Breadcrumb } from "@/components/layout/breadcrumb";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/actions/_session";
import { PageShell } from "@/components/layout/page-shell";
import { BackButton } from "@/components/assets/back-button";
import { getSignedUrls } from "@/lib/media";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { VisitDetailHeader, type VisitDetailFull } from "@/components/maintenance/visit-detail-body";
import { MaintenanceTracker } from "@/components/maintenance/maintenance-tracker";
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
      asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } },
      parts: true,
      signers: { orderBy: { signedAt: "asc" } },
      attachments: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!visit || visit.deletedAt) notFound();

  const mediaPaths = [
    ...(visit.signaturePath ? [visit.signaturePath] : []),
    ...visit.signers.map((s) => s.signaturePath),
    ...visit.attachments.map((a) => a.filePath),
  ];
  const [signed, nameMap] = await Promise.all([
    getSignedUrls(mediaPaths),
    getNameMap([visit.createdByEmail]),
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
    signers: visit.signers.map((s) => ({ id: s.id, technicianName: s.technicianName, signatureUrl: signed[s.signaturePath] ?? null, signedAt: s.signedAt.toISOString(), note: s.note })),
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
          visitDate: full.visitDate,
          completedDate: full.completedDate,
          firstSignedAt: full.signers[0]?.signedAt ?? full.signedAt,
          signerCount: full.signers.length,
        }}
      />
      <div className="surface overflow-hidden rounded-2xl p-0">
        <VisitDetailHeader visit={full} />
        <div className="p-6 pt-4">
          <VisitPageBody visit={full} />
        </div>
      </div>
    </PageShell>
  );
}
