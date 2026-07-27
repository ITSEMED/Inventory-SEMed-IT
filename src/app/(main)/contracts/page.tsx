import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getSignedUrls } from "@/lib/media";
import { ContractsView, type ContractRow } from "@/components/contracts/contracts-view";

export const dynamic = "force-dynamic";

function daysTo(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

export default async function ContractsPage() {
  const [contracts, assets, vendors, sites] = await Promise.all([
    prisma.contract.findMany({
      where: { deletedAt: null },
      include: {
        vendor: { select: { name: true } },
        site: { select: { name: true } },
        assets: { select: { assetId: true } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { endDate: "asc" },
    }),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const allPaths = contracts.flatMap((c) => c.attachments.map((a) => a.filePath));
  const signed = allPaths.length ? await getSignedUrls(allPaths) : {};

  const rows: ContractRow[] = contracts.map((c) => ({
    id: c.id,
    contractNo: c.contractNo,
    title: c.title,
    kind: c.kind,
    vendorLabel: c.vendor?.name ?? c.vendorName ?? "",
    siteName: c.site?.name ?? null,
    endDate: c.endDate.toISOString(),
    daysLeft: daysTo(c.endDate),
    autoRenew: c.autoRenew,
    assetCount: c.assets.length,
    detail: {
      id: c.id, contractNo: c.contractNo, title: c.title, kind: c.kind,
      vendorId: c.vendorId, vendorName: c.vendorName, siteId: c.siteId,
      slaTerms: c.slaTerms, contactName: c.contactName, contactPhone: c.contactPhone, contactEmail: c.contactEmail, contactNote: c.contactNote,
      value: c.value != null ? Number(c.value) : null, billingCycle: c.billingCycle,
      startDate: c.startDate.toISOString(), endDate: c.endDate.toISOString(), autoRenew: c.autoRenew, notes: c.notes,
      assetIds: c.assets.map((a) => a.assetId),
      attachments: c.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
    },
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="สัญญาบริการ / SLA" subtitle="สัญญา ISP, MA, เช่าเครื่อง — วันหมดสัญญาแจ้งเตือนอัตโนมัติที่ /alerts" />
      <div className="flex-1 p-6">
        <ContractsView
          rows={rows}
          assets={assets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))}
          vendors={vendors}
          sites={sites}
        />
      </div>
    </div>
  );
}
