import { notFound } from "next/navigation";
import { entitledWithAddons, toAddonRow } from "@/lib/software/addons.pure";
import { todayISOInThailand } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { getOperator } from "@/lib/actions/_session";
import { CONTRACT_KIND_LABEL } from "@/lib/contract-kind";
import { buildContractSummarySpec, licensePlanLabel } from "@/lib/export/contract-summary-spec";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function ContractPrintPage({ params }: { params: Promise<{ contractNo: string }> }) {
  const denied = await viewGate("contract:view");
  if (denied) return denied;
  const { contractNo } = await params;

  const [contract, op] = await Promise.all([
    prisma.contract.findUnique({
      where: { contractNo },
      include: {
        vendor: {
          select: {
            name: true, taxId: true, address: true,
            // ผู้ติดต่อหลัก: orderBy+take(1) ไม่ใช่ where isPrimary (isPrimary ไม่มี unique — ดู vendors/page.tsx)
            contacts: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { name: true, phone: true, email: true } },
          },
        },
        site: { select: { name: true } },
        assets: {
          include: { asset: { select: { assetId: true, brand: true, series: true, deviceName: true, serialNo: true, location: true } } },
          orderBy: { asset: { assetId: "asc" } },
        },
        licenses: {
          where: { deletedAt: null },
          select: { softwareName: true, licenseType: true, seatSource: true, totalSeats: true, expiryDate: true, addons: true },
          orderBy: { id: "asc" },
        },
        attachments: { select: { fileName: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      },
    }),
    getOperator(),
  ]);
  if (!contract || contract.deletedAt) notFound();

  const spec = buildContractSummarySpec({
    contractNo: contract.contractNo,
    title: contract.title,
    kindLabel: CONTRACT_KIND_LABEL[contract.kind],
    siteLabel: contract.site?.name ?? null,
    startDate: contract.startDate,
    endDate: contract.endDate,
    autoRenew: contract.autoRenew,
    value: contract.value != null ? Number(contract.value) : null,
    billingCycle: contract.billingCycle,
    slaTerms: contract.slaTerms,
    notes: contract.notes,
    contact: { name: contract.contactName, phone: contract.contactPhone, email: contract.contactEmail },
    vendor: contract.vendor
      ? { name: contract.vendor.name, taxId: contract.vendor.taxId, address: contract.vendor.address, primaryContact: contract.vendor.contacts[0] ?? null }
      : null,
    vendorNameFallback: contract.vendorName,
    assets: contract.assets.map(({ asset }) => ({
      assetId: asset.assetId, brand: asset.brand, model: asset.series, deviceName: asset.deviceName,
      serialNo: asset.serialNo, location: asset.location,
    })),
    licenses: contract.licenses.map((l) => ({
      name: l.softwareName ?? "ไม่ระบุชื่อซอฟต์แวร์",
      planLabel: licensePlanLabel(l.seatSource, l.licenseType),
      // สิทธิ์รวมแพ็กเสริมเพิ่มที่นั่ง (สูตรเดียวกับหน้า /software)
      totalSeats: entitledWithAddons(l.totalSeats, l.expiryDate ? l.expiryDate.toISOString().slice(0, 10) : null, l.addons.map(toAddonRow), todayISOInThailand()),
      expiryDate: l.expiryDate,
    })),
    attachments: contract.attachments,
    preparedBy: { name: op.name, jobTitle: op.jobTitle },
    printedAt: new Date(),
  });

  return (
    <DocumentPreview
      spec={spec}
      filename={`contract-${contract.contractNo}`}
      title="ใบสรุปสัญญา"
      subtitle={contract.contractNo}
      backFallback={`/contracts/${contract.contractNo}`}
    />
  );
}
