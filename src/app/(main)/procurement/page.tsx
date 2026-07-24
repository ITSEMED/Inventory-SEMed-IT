import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { ProcurementInbox } from "./procurement-inbox";

export const dynamic = "force-dynamic";

const OPEN = ["requested", "verified", "approved", "ordered", "received"] as const;

export default async function ProcurementPage() {
  const closedCutoff = new Date(Date.now() - 30 * 86400000); // ปิดแล้ว = เอาแค่ 30 วันล่าสุด

  const [requests, departments, sites, stockItems, vendors, categories] = await Promise.all([
    prisma.procurementRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { in: [...OPEN] } },
          { status: { in: ["issued", "rejected", "cancelled"] }, createdAt: { gte: closedCutoff } },
        ],
      },
      include: {
        department: { select: { name: true } },
        items: {
          orderBy: { lineNo: "asc" },
          include: { category: { select: { code: true, nameTh: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.stockItem.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, onHand: true, unit: true, canConvertToAsset: true, category: { select: { nameTh: true } } } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }),
  ]);

  // รายการคลังสำหรับ picker (ฝั่ง IT โชว์ยอดจริงได้) — canConvertToAsset ใช้เสนอวิธีจ่าย
  const stockPick = stockItems.map((s) => ({ id: s.id, name: s.name, category: s.category?.nameTh ?? null, inStock: s.onHand > 0, onHand: s.onHand, canConvertToAsset: s.canConvertToAsset }));

  // เลข asset ที่จ่ายไปแล้ว + อุปกรณ์เดิมที่ถูกแทน — อยู่ที่ระดับรายการแล้ว
  const assetIds = [
    ...requests.flatMap((r) => r.items.map((i) => i.createdAssetId)),
    ...requests.flatMap((r) => r.items.map((i) => i.oldAssetId)),
  ].filter((x): x is number => x != null);
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, assetId: true, deviceName: true } })
    : [];
  const assetById = new Map(assets.map((a) => [a.id, a]));

  const rows = requests.map((r) => ({
    id: r.id,
    requestNo: r.requestNo,
    trackToken: r.trackToken,
    source: r.source,
    reporterName: r.reporterName,
    reporterPhone: r.reporterPhone,
    requesterEmployeeId: r.requesterEmployeeId,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    neededByDate: r.neededByDate ? r.neededByDate.toISOString() : null,
    reason: r.reason,
    priority: r.priority,
    status: r.status,
    poNumber: r.poNumber,
    vendorName: r.vendorName,
    verifiedByEmail: r.verifiedByEmail,
    verifyNote: r.verifyNote,
    approvedByEmail: r.approvedByEmail,
    approveNote: r.approveNote,
    resolutionNote: r.resolutionNote,
    createdAt: r.createdAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    items: r.items.map((i) => ({
      id: i.id, lineNo: i.lineNo,
      itemDescription: i.itemDescription, quantity: i.quantity,
      stockItemId: i.stockItemId, categoryId: i.categoryId,
      categoryCode: i.category?.code ?? null,
      categoryLabel: i.category ? `${i.category.code} · ${i.category.nameTh}` : null,
      status: i.status, issueMode: i.issueMode,
      createdAssetLabel: i.createdAssetId ? assetById.get(i.createdAssetId)?.assetId ?? null : null,
      oldAssetLabel: i.oldAssetId ? assetById.get(i.oldAssetId)?.assetId ?? null : null,
    })),
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="คำขอเบิกอุปกรณ์" subtitle="พนักงานขอเบิกออนไลน์ → IT ตรวจ + จ่ายอุปกรณ์ (จากคลัง หรือสร้างเป็นอุปกรณ์ตรง)" />
      <div className="flex-1 p-6">
        <ProcurementInbox requests={rows} departments={departments} sites={sites} categories={categories} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)} />
      </div>
    </div>
  );
}
