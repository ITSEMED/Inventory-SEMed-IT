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
import { licensePlanLabel } from "@/lib/export/contract-summary-spec";
import { EmptyState } from "@/components/ui/empty-state";
import { Boxes, CalendarRange, ScrollText, KeyRound, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContractTermBar } from "@/components/contracts/contract-term-bar";
import { ContractAttachmentsPanel } from "@/components/contracts/contract-attachments-panel";
import { ContractDialog, type ContractDetail } from "@/components/contracts/contract-dialog";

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
        // ลิขสิทธิ์ที่ผูกกับสัญญานี้ (ผูกจากหน้า /software) — เดิมหน้านี้ไม่แสดงเลย สัญญา M365/Endpoint
        // จึงดูเหมือนไม่ครอบคลุมอะไร (ดู CONTEXT.md "ขอบเขตของสัญญา")
        licenses: {
          where: { deletedAt: null },
          select: { id: true, softwareName: true, licenseType: true, seatSource: true, totalSeats: true, expiryDate: true },
          orderBy: { id: "asc" },
        },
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
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link href={`/contracts/${contract.contractNo}/print`} aria-label={`พิมพ์ใบสรุปสัญญา ${contract.contractNo}`}>
                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> พิมพ์ใบสรุป
              </Link>
            </Button>
            <ContractDialog assets={allAssets.map((a) => ({ id: a.id, assetId: a.assetId, label: a.deviceName ?? a.brand ?? "" }))} vendors={vendorOptions} sites={sites} contract={contractForDialog} triggerLabel="แก้ไข" triggerVariant="outline" />
            </div>
          </div>
        </div>

        <ContractFacts contract={facts} variant="full" />

        <SectionCard title="อายุสัญญา" icon={<CalendarRange className="h-4 w-4 text-muted-foreground" />}>
          <ContractTermBar startDate={facts.startDate} endDate={facts.endDate} autoRenew={facts.autoRenew} nowMs={nowMs} />
        </SectionCard>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* ขอบเขตของสัญญา (CONTEXT.md) — เครื่อง / ลิขสิทธิ์ / บริการล้วน แสดงเฉพาะแบบที่ผูกจริง
              ตรงกับใบสรุปสัญญาที่พิมพ์ (contract-summary-spec.ts) */}
          <SectionCard
            title="ขอบเขตของสัญญา"
            icon={<Boxes className="h-4 w-4 text-muted-foreground" />}
            contentClassName="space-y-4"
          >
            {contract.licenses.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">ลิขสิทธิ์ซอฟต์แวร์ ({contract.licenses.length})</p>
                {contract.licenses.map((l) => (
                  <Link
                    key={l.id}
                    href={`/software/${l.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border px-3.5 py-3 text-sm transition-colors hover:border-primary/40"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-foreground">
                        <KeyRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate">{l.softwareName ?? "ไม่ระบุชื่อซอฟต์แวร์"}</span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{licensePlanLabel(l.seatSource, l.licenseType) ?? "-"}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                      <span className="text-sm tabular-nums text-foreground">{l.totalSeats != null ? `${l.totalSeats.toLocaleString("th-TH")} สิทธิ์` : "-"}</span>
                      <span className="whitespace-nowrap text-xs text-muted-foreground">หมดอายุ {formatDate(l.expiryDate)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
            {contract.assets.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">เครื่องที่คุ้มครอง ({contract.assets.length})</p>
                {contract.assets.map(({ asset }) => (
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
                ))}
              </div>
            )}
            {contract.assets.length === 0 && contract.licenses.length === 0 && (
              <EmptyState
                icon={<Boxes className="h-8 w-8" />}
                title="สัญญาบริการ"
                description="ไม่ได้ผูกกับเครื่องหรือลิขสิทธิ์ในระบบ — รายละเอียดบริการดูที่เงื่อนไข SLA และหมายเหตุ · ผูกเครื่องได้จากปุ่ม “แก้ไข” ผูกลิขสิทธิ์ได้จากหน้าซอฟต์แวร์"
              />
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
