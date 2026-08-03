import { VISIT_ROUND_SELECT, VISIT_ROUND_ORDER, toVisitRounds, roundSignaturePaths } from "@/lib/queries/visit-rounds";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/actions/_session";
import { TopBar } from "@/components/layout/topbar";
import { MaintenanceList, type VisitRow } from "@/components/maintenance/maintenance-list";
import type { AssetOption, VendorOption } from "@/components/maintenance/create-visit-dialog";
import { getSignedUrls } from "@/lib/media";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";

export const dynamic = "force-dynamic";

// งานที่ยังเปิดอยู่ = เอาหมดไม่จำกัดอายุ (ต้องเห็นต่อให้ค้างมานาน) · งานที่ปิดแล้ว = เอาแค่ 18 เดือนล่าสุด
// (เดิม query ทุกใบไม่จำกัดจำนวน แล้ว sign URL ไฟล์แนบของทุกใบทุก request — โหลดช้าขึ้นเรื่อยๆ ตามข้อมูลสะสม)
const CLOSED_CUTOFF = new Date(Date.now() - 18 * 30 * 86400000);

export default async function MaintenancePage() {
  await requireAuth();

  const [visits, assets, vendors] = await Promise.all([
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, OR: [{ status: "open" }, { visitDate: { gte: CLOSED_CUTOFF } }] },
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { code: true, nameTh: true } } } },
        parts: true,
        rounds: { select: VISIT_ROUND_SELECT, orderBy: VISIT_ROUND_ORDER },
        attachments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { visitDate: "desc" },
    }),
    prisma.asset.findMany({
      select: { id: true, assetId: true, deviceName: true, brand: true, category: { select: { code: true, nameTh: true } } },
      orderBy: { assetId: "asc" },
    }),
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const mediaPaths = [
    ...visits.map((v) => v.signaturePath).filter((p): p is string => !!p),
    ...visits.flatMap((v) => roundSignaturePaths(v.rounds)),
    ...visits.flatMap((v) => v.attachments.map((a) => a.filePath)),
  ];
  // getSignedUrls กับ getNameMap ไม่ขึ้นกับกันเอง (ต่างพึ่ง visits ที่มีอยู่แล้ว) — รันขนานแทนเรียงต่อกัน
  const [signed, nameMap] = await Promise.all([
    getSignedUrls(mediaPaths),
    getNameMap(visits.map((v) => v.createdByEmail)),
  ]);

  const visitRows: VisitRow[] = visits.map((v) => ({
    id: v.id,
    visitNo: v.visitNo,
    assetId: v.asset.assetId,
    assetLabel: v.asset.deviceName ?? v.asset.brand ?? v.asset.category.nameTh,
    categoryNameTh: v.asset.category.nameTh,
    visitDate: v.visitDate.toISOString(),
    completedDate: v.completedDate ? v.completedDate.toISOString() : null,
    kind: v.kind,
    status: v.status,
    vendorName: v.vendorName,
    technicianName: v.technicianName,
    signaturePath: v.signaturePath,
    signatureUrl: v.signaturePath ? (signed[v.signaturePath] ?? null) : null,
    signedAt: v.signedAt ? v.signedAt.toISOString() : null,
    workSummary: v.workSummary,
    laborCost: v.laborCost != null ? Number(v.laborCost) : null,
    totalCost: v.totalCost != null ? Number(v.totalCost) : null,
    parts: v.parts.map((p) => ({ name: p.name, quantity: p.quantity, unitPrice: Number(p.unitPrice), remark: p.remark })),
    rounds: toVisitRounds(v.rounds, signed),
    attachments: v.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
    createdByEmail: v.createdByEmail,
    createdByName: resolveName(nameMap, v.createdByEmail),
    createdAt: v.createdAt.toISOString(),
  }));

  const assetOptions: AssetOption[] = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: a.deviceName ?? a.brand ?? a.category.nameTh,
    categoryCode: a.category.code,
    categoryNameTh: a.category.nameTh,
  }));
  const vendorOptions: VendorOption[] = vendors;

  return (
    <div className="flex flex-col">
      <TopBar title="ช่างเข้าซ่อมบำรุง (on-site)" subtitle={`ทั้งหมด ${visitRows.length} รายการ`} />
      <MaintenanceList visits={visitRows} assets={assetOptions} vendors={vendorOptions} />
    </div>
  );
}
