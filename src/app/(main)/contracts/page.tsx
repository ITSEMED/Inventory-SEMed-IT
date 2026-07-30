import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { VendorListView, type VendorListRow, type ExpiringContract } from "@/components/contracts/vendor-list-view";

export const dynamic = "force-dynamic";

function daysTo(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

export default async function ContractsPage() {
  const vendors = await prisma.vendor.findMany({
    include: {
      contracts: {
        where: { deletedAt: null },
        select: {
          id: true, contractNo: true, title: true, endDate: true, value: true,
          // "ทรัพย์สินที่ดูแล" ต้องนับจากเครื่องที่ผูกกับสัญญาบริการ (ContractAsset) ไม่ใช่ Asset.vendorId ("ผู้ขาย")
          assets: { select: { assetId: true } },
        },
      },
    },
    orderBy: { name: "asc" },
  });

  const expiring: ExpiringContract[] = [];
  const rows: VendorListRow[] = vendors.map((v) => {
    let expiringCount = 0;
    let expiredCount = 0;
    let totalValue = 0;
    const assetIds = new Set<number>();
    for (const c of v.contracts) {
      const value = c.value != null ? Number(c.value) : null;
      if (value != null) totalValue += value;
      const daysLeft = daysTo(c.endDate);
      if (daysLeft < 0) {
        expiredCount++;
      } else if (daysLeft <= 60) {
        expiringCount++;
        expiring.push({ id: c.id, contractNo: c.contractNo, title: c.title, vendorId: v.id, vendorLabel: v.name, value, daysLeft });
      }
      for (const ca of c.assets) assetIds.add(ca.assetId);
    }
    return {
      id: v.id,
      name: v.name,
      contact: v.contact,
      phone: v.phone,
      rating: v.rating,
      serviceType: v.serviceType,
      contractCount: v.contracts.length,
      expiringCount,
      expiredCount,
      assetCount: assetIds.size,
      totalValue,
    };
  });
  expiring.sort((a, b) => a.daysLeft - b.daysLeft);

  // "ใช้งานอยู่" ต้องไม่นับสัญญาที่วันหมดอายุผ่านไปแล้ว (deletedAt: null แค่แปลว่ายังไม่ถูกลบ ไม่ได้แปลว่ายังไม่หมดอายุ)
  const stats = {
    activeVendorCount: rows.filter((r) => r.contractCount - r.expiredCount > 0).length,
    activeContractCount: rows.reduce((sum, r) => sum + (r.contractCount - r.expiredCount), 0),
    expiringSoonCount: rows.reduce((sum, r) => sum + r.expiringCount, 0),
    totalContractValue: rows.reduce((sum, r) => sum + r.totalValue, 0),
  };

  return (
    <div className="flex flex-col">
      <TopBar title="สัญญาบริการ / SLA" subtitle="ภาพรวมผู้ให้บริการภายนอกและสัญญาบริการ" />
      <div className="flex-1 p-6">
        <VendorListView vendors={rows} stats={stats} expiring={expiring} />
      </div>
    </div>
  );
}
