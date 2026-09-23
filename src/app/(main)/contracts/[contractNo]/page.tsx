import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { Badge } from "@/components/ui/badge";
import { getSignedUrls } from "@/lib/media";
import { formatDate } from "@/lib/utils";
import { ASSET_STATUS_LABEL, ASSET_STATUS_BADGE_VARIANT } from "@/lib/asset-status";
import { AuditTrailList } from "@/components/audit/audit-trail-list";
import { ContractFacts, ContractStatusBadges, type ContractFactsData } from "@/components/contracts/contract-facts";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Boxes, CalendarRange, ScrollText } from "lucide-react";
import { ContractTermBar } from "@/components/contracts/contract-term-bar";
import { ContractAttachmentsPanel } from "@/components/contracts/contract-attachments-panel";
import { ContractDialog, type ContractDetail } from "@/components/contracts/contract-dialog";
import { CONTRACT_KIND_LABEL } from "@/lib/contract-kind";
import { ContractPrintButton } from "./contract-print-button";
import type { ContractSummaryPdfData } from "@/lib/export/contract-summary-pdf";

export const dynamic = "force-dynamic";

/** แยกออกจาก component เพื่อเลี่ยง lint กัน Date.now()/impure call ตรง ๆ ใน render (react-hooks/purity)
 *  ตามแบบเดียวกับ vendors/[vendorId]/page.tsx */
function currentTimeMs(): number {
  return Date.now();
}

export default async function ContractDetailPage({ params }: { params: Promise<{ contractNo: string }> }) {
  const { contractNo } = await params;

  const [contract, allAssets, vendorOptions, sites] = await Promise.all([
    prisma.contract.findUnique({
      where: { contractNo },
      include: {
        vendor: { select: { id: true, name: true } },
        site: { select: { name: true } },
        assets: { include: { asset: { select: { id: true, assetId: true, deviceName: true, brand: true, status: true, warrantyEnd: true } } } },
        attachments: { orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.asset.findMany({ select: { id: true, assetId: true, deviceName: true, brand: true }, orderBy: { assetId: "asc" } }),
    prisma.vendor.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  if (!contract || contract.deletedAt) notFound();

  const auditLog = await prisma.auditLog.findMany({
    where: { entity: "contract", entityId: contract.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const signed = await getSignedUrls(contract.attachments.map((a) => a.filePath));
  const nowMs = currentTimeMs();

  function daysTo(d: Date): number {
    const today = new Date(nowMs);
    today.setHours(0, 0, 0, 0);
    return Math.ceil((d.getTime() - today.getTime()) / 86400000);
  }

  const facts: ContractFactsData = {
    contractNo: contract.contractNo, title: contract.title, kind: contract.kind,
    vendorId: contract.vendorId, vendorLabel: contract.vendor?.name ?? contract.vendorName,
    siteLabel: contract.site?.name ?? null,
    slaTerms: contract.slaTerms,
    contactName: contract.contactName, contactPhone: contract.contactPhone, contactEmail: contract.contactEmail, contactNote: contract.contactNote,
    value: contract.value != null ? Number(contract.value) : null, billingCycle: contract.billingCycle,
    startDate: contract.startDate.toISOString(), endDate: contract.endDate.toISOString(), autoRenew: contract.autoRenew,
    notes: contract.notes,
    assetCount: contract.assets.length,
    attachmentCount: contract.attachments.length,
    daysLeft: daysTo(contract.endDate),
  };

  const contractForDialog: ContractDetail = {
    id: contract.id, contractNo: contract.contractNo, title: contract.title, kind: contract.kind,
    vendorId: contract.vendorId, vendorName: contract.vendorName, siteId: contract.siteId,
    slaTerms: contract.slaTerms, contactName: contract.contactName, contactPhone: contract.contactPhone,
    contactEmail: contract.contactEmail, contactNote: contract.contactNote,
    value: contract.value != null ? Number(contract.value) : null, billingCycle: contract.billingCycle,
    startDate: contract.startDate.toISOString(), endDate: contract.endDate.toISOString(), autoRenew: contract.autoRenew,
    notes: contract.notes,
    assetIds: contract.assets.map((a) => a.asset.id),
    attachments: contract.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
  };

  const BILLING_LABEL: Record<string, string> = { monthly: "รายเดือน", yearly: "รายปี", "one-time": "จ่ายครั้งเดียว" };
  const printData: ContractSummaryPdfData = {
    contractNo: contract.contractNo, title: contract.title, kindLabel: CONTRACT_KIND_LABEL[contract.kind],
    vendorLabel: facts.vendorLabel ?? "ไม่ระบุผู้ขาย", siteLabel: facts.siteLabel ?? "ทุกสาขา",
    startDate: facts.startDate, endDate: facts.endDate, autoRenew: facts.autoRenew,
    value: facts.value, billingLabel: facts.billingCycle ? (BILLING_LABEL[facts.billingCycle] ?? `${facts.billingCycle} (ค่าเดิม)`) : null,
    slaTerms: facts.slaTerms, contactName: facts.contactName, contactPhone: facts.contactPhone, contactEmail: facts.contactEmail,
    notes: facts.notes,
    assets: contract.assets.map(({ asset }) => ({ assetId: asset.assetId, label: asset.deviceName ?? asset.brand ?? "-" })),
    printedAt: new Date(nowMs).toISOString(),
  };

  return (
    <PageShell title={contract.title} subtitle={`${contract.contractNo} · ${contract.vendor?.name ?? contract.vendorName ?? "ไม่ระบุผู้ขาย"}`}>
      <div className="space-y-4">
        {/* แถวหัว: ทางกลับ/breadcrumb ซ้าย · สถานะ + ปุ่ม ขวา — ป้ายสถานะเดิมลอยเดี่ยว ๆ ระหว่างกริดกับแถบอายุ */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <BackLink href="/contracts" label="กลับ" className="w-fit" />
            <Breadcrumb items={[{ label: "ทะเบียนสัญญา", href: "/contracts" }, { label: contract.contractNo }]} />
          </div>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <ContractStatusBadges daysLeft={facts.daysLeft} autoRenew={facts.autoRenew} />
            <div className="flex items-center gap-2">
            <ContractPrintButton contractNo={contract.contractNo} data={printData} />
            <ContractDialog assets={allAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))} vendors={vendorOptions} sites={sites} contract={contractForDialog} triggerLabel="แก้ไข" triggerVariant="outline" />
            </div>
          </div>
        </div>

        <ContractFacts contract={facts} variant="full" />

        <SectionCard title="อายุสัญญา" icon={<CalendarRange className="h-4 w-4 text-muted-foreground" />}>
          <ContractTermBar startDate={facts.startDate} endDate={facts.endDate} autoRenew={facts.autoRenew} nowMs={nowMs} />
        </SectionCard>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SectionCard title={`เครื่องที่คุ้มครอง (${contract.assets.length})`} icon={<Boxes className="h-4 w-4 text-muted-foreground" />} contentClassName="space-y-2">
            {contract.assets.length === 0 ? (
              <EmptyState
                icon={<Boxes className="h-8 w-8" />}
                title="ไม่ได้ผูกกับเครื่องเฉพาะ"
                description="สัญญานี้คุ้มครองทั้งสาขา/ทั้งระบบ — ผูกเครื่องได้จากปุ่ม “แก้ไข”"
              />
            ) : (
              contract.assets.map(({ asset }) => (
                <Link
                  key={asset.id}
                  href={`/assets/item/${asset.assetId}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border px-3.5 py-3 text-sm transition-colors hover:border-primary/40"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-primary">{asset.assetId}</p>
                    <p className="truncate text-foreground">{asset.deviceName ?? asset.brand ?? "-"}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge variant={ASSET_STATUS_BADGE_VARIANT[asset.status]}>{ASSET_STATUS_LABEL[asset.status]}</Badge>
                    <span className="whitespace-nowrap text-xs text-muted-foreground">ประกันถึง {formatDate(asset.warrantyEnd)}</span>
                  </div>
                </Link>
              ))
            )}
          </SectionCard>

          <ContractAttachmentsPanel contractId={contract.id} attachments={contractForDialog.attachments} />
        </div>

        <SectionCard title="ประวัติการแก้ไข" icon={<ScrollText className="h-4 w-4 text-muted-foreground" />}>
          <AuditTrailList rows={auditLog} emptyText="ยังไม่มีการแก้ไขสัญญาฉบับนี้" />
        </SectionCard>
      </div>
    </PageShell>
  );
}
