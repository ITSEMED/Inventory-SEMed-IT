import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { ProcurementInbox } from "./procurement-inbox";

export const dynamic = "force-dynamic";

const OPEN = ["requested", "verified", "approved", "ordered", "received"] as const;

export default async function ProcurementPage() {
  const closedCutoff = new Date(Date.now() - 30 * 86400000); // ปิดแล้ว = เอาแค่ 30 วันล่าสุด

  const [requests, departments, sites, stockItems, vendors] = await Promise.all([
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
        category: { select: { code: true, nameTh: true } },
        oldAsset: { select: { assetId: true, deviceName: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.site.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.stockItem.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, onHand: true, unit: true, category: { select: { nameTh: true } } } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);

  // รายการคลังสำหรับ picker (ฝั่ง IT โชว์ยอดจริงได้)
  const stockPick = stockItems.map((s) => ({ id: s.id, name: s.name, category: s.category?.nameTh ?? null, inStock: s.onHand > 0, onHand: s.onHand }));

  // ดึงข้อมูล Asset ที่จ่ายไปแล้ว (สำหรับ detail: เลข Asset / SN / ร้าน / ประกัน)
  const issuedIds = requests.map((r) => r.createdAssetId).filter((x): x is number => x != null);
  const issuedAssets = issuedIds.length
    ? await prisma.asset.findMany({ where: { id: { in: issuedIds } }, select: { id: true, assetId: true, serialNo: true, warrantyEnd: true, warrantyAdvice: true, vendor: { select: { name: true } } } })
    : [];
  const assetById = new Map(issuedAssets.map((a) => [a.id, a]));

  const rows = requests.map((r) => {
    const a = r.createdAssetId ? assetById.get(r.createdAssetId) : null;
    return {
    id: r.id,
    requestNo: r.requestNo,
    trackToken: r.trackToken,
    source: r.source,
    reporterName: r.reporterName,
    reporterPhone: r.reporterPhone,
    requesterEmployeeId: r.requesterEmployeeId,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    itemDescription: r.itemDescription,
    quantity: r.quantity,
    categoryId: r.categoryId,
    categoryLabel: r.category ? `${r.category.code} · ${r.category.nameTh}` : null,
    stockItemId: r.stockItemId,
    requestKind: r.requestKind,
    neededByDate: r.neededByDate ? r.neededByDate.toISOString() : null,
    reason: r.reason,
    priority: r.priority,
    status: r.status,
    poNumber: r.poNumber,
    vendorName: r.vendorName,
    oldAssetId: r.oldAssetId,
    oldAssetLabel: r.oldAsset ? `${r.oldAsset.assetId}${r.oldAsset.deviceName ? ` · ${r.oldAsset.deviceName}` : ""}` : null,
    createdStockItemId: r.createdStockItemId,
    createdAssetId: r.createdAssetId,
    verifiedByEmail: r.verifiedByEmail,
    verifyNote: r.verifyNote,
    approvedByEmail: r.approvedByEmail,
    approveNote: r.approveNote,
    resolutionNote: r.resolutionNote,
    createdAt: r.createdAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    // Asset ที่จ่ายไปแล้ว
    issuedAssetTag: a?.assetId ?? null,
    issuedAssetSN: a?.serialNo ?? null,
    issuedAssetWarranty: a?.warrantyEnd ? a.warrantyEnd.toISOString() : null,
    issuedAssetWarrantyAdvice: a?.warrantyAdvice ?? null,
    issuedAssetVendor: a?.vendor?.name ?? null,
    };
  });

  return (
    <div className="flex flex-col">
      <TopBar title="คำขอเบิกอุปกรณ์" subtitle="พนักงานขอเบิกออนไลน์ → IT ตรวจ + จ่ายอุปกรณ์จากคลัง (บันทึก SN/ประกัน/ร้าน)" />
      <div className="flex-1 p-6">
        <ProcurementInbox requests={rows} departments={departments} sites={sites} stockItems={stockItems} stockPick={stockPick} vendorNames={vendors.map((v) => v.name)} />
      </div>
    </div>
  );
}
