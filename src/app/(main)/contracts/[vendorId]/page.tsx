import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getSignedUrls } from "@/lib/media";
import { VendorDetailView } from "@/components/contracts/vendor-detail-view";
import type { ContractDetail } from "@/components/contracts/contract-dialog";

export const dynamic = "force-dynamic";

export default async function VendorDetailPage({ params }: { params: Promise<{ vendorId: string }> }) {
  const { vendorId } = await params;
  const id = Number(vendorId);
  if (!Number.isFinite(id)) notFound();

  // vendor / allAssets / sites เป็นอิสระต่อกัน — ยิงพร้อมกันกัน request waterfall
  const [vendor, allAssets, sites] = await Promise.all([
    prisma.vendor.findUnique({
      where: { id },
      include: {
        contracts: {
          where: { deletedAt: null },
          include: {
            // "ทรัพย์สินที่ดูแล" ต้องมาจากเครื่องที่ผูกกับสัญญาบริการของ vendor นี้ (ContractAsset)
            // ไม่ใช่ Asset.vendorId ("ผู้ขาย" ตอนซื้อเครื่อง) ซึ่งเป็นคนละความสัมพันธ์กัน
            assets: { include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, status: true, warrantyEnd: true } } } },
            attachments: { orderBy: { createdAt: "desc" } },
          },
          orderBy: { endDate: "asc" },
        },
      },
    }),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  if (!vendor) notFound();

  const allPaths = vendor.contracts.flatMap((c) => c.attachments.map((a) => a.filePath));
  const signed = allPaths.length ? await getSignedUrls(allPaths) : {};

  const contracts: ContractDetail[] = vendor.contracts.map((c) => ({
    id: c.id, contractNo: c.contractNo, title: c.title, kind: c.kind,
    vendorId: c.vendorId, vendorName: c.vendorName, siteId: c.siteId,
    slaTerms: c.slaTerms, contactName: c.contactName, contactPhone: c.contactPhone, contactEmail: c.contactEmail, contactNote: c.contactNote,
    value: c.value != null ? Number(c.value) : null, billingCycle: c.billingCycle,
    startDate: c.startDate.toISOString(), endDate: c.endDate.toISOString(), autoRenew: c.autoRenew, notes: c.notes,
    assetIds: c.assets.map((ca) => ca.asset.id),
    attachments: c.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
  }));

  // รวมเครื่องที่ผูกกับทุกสัญญาของ vendor นี้ ตัดซ้ำด้วย asset id (เครื่องเดียวอาจผูกได้หลายสัญญา เช่นต่ออายุ)
  const vendorAssetsMap = new Map<number, { id: number; assetId: string; label: string; status: (typeof vendor.contracts)[number]["assets"][number]["asset"]["status"]; warrantyEnd: Date | null }>();
  for (const c of vendor.contracts) {
    for (const ca of c.assets) {
      vendorAssetsMap.set(ca.asset.id, { id: ca.asset.id, assetId: ca.asset.assetId, label: ca.asset.deviceName ?? ca.asset.brand ?? "", status: ca.asset.status, warrantyEnd: ca.asset.warrantyEnd });
    }
  }
  const vendorAssets = Array.from(vendorAssetsMap.values()).sort((a, b) => a.assetId.localeCompare(b.assetId));

  return (
    <div className="flex flex-col">
      <TopBar title={vendor.name} subtitle={`V-${vendor.id} · ${vendor.serviceType ?? `${vendor.contracts.length} สัญญา`}`} />
      <div className="flex-1 p-6">
        <VendorDetailView
          vendor={{
            id: vendor.id, name: vendor.name, contact: vendor.contact, phone: vendor.phone, website: vendor.website, remark: vendor.remark,
            rating: vendor.rating, email: vendor.email, taxId: vendor.taxId, address: vendor.address, serviceType: vendor.serviceType,
          }}
          contracts={contracts}
          vendorAssets={vendorAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.label, status: a.status, warrantyEnd: a.warrantyEnd?.toISOString() ?? null }))}
          allAssets={allAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))}
          vendorOptions={[{ id: vendor.id, name: vendor.name }]}
          sites={sites}
        />
      </div>
    </div>
  );
}
