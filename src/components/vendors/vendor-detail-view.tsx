"use client";

import { useState, useMemo, useEffect, useRef, useTransition } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { FileSignature, Boxes, Store, LayoutGrid, Wrench, AlertTriangle, Building2, ScrollText, ArrowRight } from "lucide-react";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";

import { Card } from "@/components/ui/card";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, Pagination } from "@/components/ui/data-table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { AuditTrailList, type AuditTrailRow } from "@/components/audit/audit-trail-list";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { StarRating } from "@/components/ui/star-rating";
import { formatDate, formatCurrency } from "@/lib/utils";
import { ASSET_STATUS_LABEL, ASSET_STATUS_BADGE_VARIANT } from "@/lib/asset-status";
import { renameVendor } from "@/lib/actions/vendor";
import { ContractDialog, type AssetOption, type VendorOption, type SiteOption, type ContractDetail } from "@/components/contracts/contract-dialog";
import { ContractFacts, ContractStatusBadge, DaysLeftText, type ContractFactsData } from "@/components/contracts/contract-facts";
import { VendorContactsCard, type VendorContactRow } from "./vendor-contacts-card";
import { VendorPurchasedAssetsCard, type PurchasedAsset } from "./vendor-purchased-assets-card";
import { VendorSpendCard, type VendorSpend, type VendorProcurement } from "./vendor-spend-card";
import { VendorScorecardCard } from "./vendor-scorecard-card";
import { VendorClaimsCard, type VendorClaim } from "./vendor-claims-card";
import { VendorStatusControl } from "./vendor-status-control";
import { VendorEditDialog } from "./vendor-edit-dialog";
import type { VendorScorecardRow } from "@/lib/utils/vendor-scorecard";

// ผู้ติดต่อของร้าน (ชื่อ/เบอร์/อีเมล) ย้ายไปตาราง VendorContact แหล่งเดียวแล้ว (2569-09-23) —
// Vendor.contact/phone/email เดิม @deprecated ใน schema ตัดออกจากที่นี่ ห้ามอ่าน/เขียนอีก
export type VendorProfile = {
  id: number; name: string; /** signed URL — เซ็นมาจากหน้า server แล้ว */ logoUrl: string | null;
  website: string | null; remark: string | null;
  rating: number | null; taxId: string | null; address: string | null; serviceType: string | null;
  status: string;
};

const TABS = ["overview", "contracts", "assets", "repairs"] as const;
type TabKey = (typeof TABS)[number];
function asTab(v: string | null): TabKey {
  return (TABS as readonly string[]).includes(v ?? "") ? (v as TabKey) : "overview";
}

// nowMs รับมาจาก server แทนการเรียก Date.now()/new Date() ตอน render (กัน hydration mismatch — DESIGN.md ข้อ 7)
function daysTo(iso: string, nowMs: number): number {
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(iso).getTime() - today.getTime()) / 86400000);
}

const ASSETS_PAGE_SIZE = 20;

function toFacts(c: ContractDetail, nowMs: number): ContractFactsData {
  return {
    contractNo: c.contractNo, title: c.title, kind: c.kind,
    vendorId: c.vendorId, vendorLabel: c.vendorName,
    siteLabel: null, // ไม่ได้ query ชื่อสาขามาที่หน้านี้ (รู้ siteId แต่ไม่ query join — ดูหน้าเต็ม /contracts/[contractNo] สำหรับข้อมูลครบ)
    slaTerms: c.slaTerms,
    contactName: c.contactName, contactPhone: c.contactPhone, contactEmail: c.contactEmail, contactNote: c.contactNote,
    value: c.value, billingCycle: c.billingCycle,
    startDate: c.startDate, endDate: c.endDate, autoRenew: c.autoRenew,
    notes: c.notes,
    assetCount: c.assetIds.length, attachmentCount: c.attachments.length,
    daysLeft: daysTo(c.endDate, nowMs),
  };
}

export function VendorDetailView({
  vendor, contacts, contracts, vendorAssets, purchasedAssets, purchaseSummary, procurements, scorecard, claims,
  allAssets, vendorOptions, allVendorNames, sites, nowMs, avgTurnaroundAllVendors, incidentWaitStats, auditLog,
}: {
  vendor: VendorProfile;
  contacts: VendorContactRow[];
  contracts: ContractDetail[];
  vendorAssets: { id: number; assetId: string; label: string; status: keyof typeof ASSET_STATUS_LABEL; warrantyEnd: string | null }[];
  purchasedAssets: PurchasedAsset[];
  purchaseSummary: VendorSpend;
  procurements: VendorProcurement[];
  scorecard: VendorScorecardRow | null;
  claims: VendorClaim[];
  allAssets: AssetOption[]; vendorOptions: VendorOption[]; allVendorNames: VendorOption[]; sites: SiteOption[];
  nowMs: number;
  avgTurnaroundAllVendors: number | null;
  /** เวลารอผู้ให้บริการเฉลี่ยตอนเกิดเหตุขัดข้องระบบ (KPI M3) — count = จำนวนเหตุที่ผูกกับร้านนี้ */
  incidentWaitStats?: { count: number; avgMinutes: number | null };
  auditLog: AuditTrailRow[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [ratingPending, startRating] = useTransition();

  // แท็บที่เปิดอยู่ต้องอยู่ใน URL (deep-link ไปแท็บเฉพาะได้) แต่ไม่ใช้ router.push — หน้านี้เป็น
  // force-dynamic ทุก navigation ของ router (แม้แค่เปลี่ยน query string) จะสั่ง Server Component ทั้งหน้า
  // รันใหม่ (~12 query + เซ็น signed URL) ทั้งที่ข้อมูลทุกแท็บโหลดมาครบแล้ว → เขียน history ตรง ๆ แทน
  // - ออกจาก "ภาพรวม" ครั้งแรก = pushState (กด Back แล้วกลับภาพรวมได้ 1 ครั้ง ไม่เด้งออกจากหน้าไปเลย)
  // - สลับแท็บครั้งต่อ ๆ ไป = replaceState (ไม่สะสม history ทีละแท็บจน Back ไม่หลุดจากหน้า)
  // - popstate อ่าน ?tab กลับมาตั้ง state ให้ Back/Forward ตรงกับแท็บที่เห็น
  const [activeTab, setActiveTab] = useState<TabKey>(() => asTab(searchParams.get("tab")));
  const pushedRef = useRef(false);
  useEffect(() => {
    function onPop() { setActiveTab(asTab(new URLSearchParams(window.location.search).get("tab"))); }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  function selectTab(raw: string) {
    const tab = asTab(raw);
    if (tab === activeTab) return;
    setActiveTab(tab);
    const next = new URLSearchParams(window.location.search);
    if (tab === "overview") next.delete("tab"); else next.set("tab", tab);
    const qs = next.toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    if (activeTab === "overview" && !pushedRef.current) {
      pushedRef.current = true;
      window.history.pushState(null, "", url);
    } else {
      window.history.replaceState(null, "", url);
    }
  }

  // บันทึกคะแนนทันทีที่แตะ (ไม่มีปุ่มยืนยัน) จึงต้องมี "เลิกทำ" ใน toast — คะแนนนี้ใช้ตัดสินใจต่อสัญญา
  // แตะพลาดบนมือถือแล้วไม่มีทางย้อนคือปัญหาเดิม (§11)
  function saveRating(next: number | null, prev: number | null, undoable: boolean) {
    startRating(async () => {
      const r = await renameVendor({ id: vendor.id, name: vendor.name, rating: next });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      const msg = next ? `ให้คะแนน ${next} ดาวแล้ว` : "ล้างคะแนนแล้ว";
      if (undoable) toast.success(msg, { action: { label: "เลิกทำ", onClick: () => saveRating(prev, next, false) } });
      else toast.success(msg);
      router.refresh();
    });
  }

  // ป้ายนับบนแท็บต้องตรงกับของที่แท็บนั้นเรนเดอร์จริงเสมอ (บั๊กเดิม: "ซ่อม/เคลม (N)" นับเฉพาะใบเคลม แต่
  // เนื้อในคือคะแนนจากใบซ่อมทั้งหมด · "ทรัพย์สิน (N)" เดิมบวกสองชุดที่ทับซ้อนกัน)
  const repairCount = scorecard?.ticketCount ?? 0;
  const uniqueAssetIds = new Set([...purchasedAssets.map((a) => a.id), ...vendorAssets.map((a) => a.id)]);

  const [assetPage, setAssetPage] = useState(1);
  const assetTotalPages = Math.max(1, Math.ceil(vendorAssets.length / ASSETS_PAGE_SIZE));
  const assetSafePage = Math.min(assetPage, assetTotalPages);
  const pagedVendorAssets = useMemo(
    () => vendorAssets.slice((assetSafePage - 1) * ASSETS_PAGE_SIZE, assetSafePage * ASSETS_PAGE_SIZE),
    [vendorAssets, assetSafePage]
  );

  // StatTile ×4 — สูตรเดียวกับที่ตารางสัญญา/แท็บใช้ตัดสิน ไม่คำนวณซ้ำเป็นสูตรที่สอง
  const withDays = contracts.map((c) => ({ c, d: daysTo(c.endDate, nowMs) }));
  const activeContracts = withDays.filter((x) => x.d >= 0);
  const expiring = withDays.filter((x) => x.d >= 0 && x.d <= CONTRACT_EXPIRY_WINDOW_DAYS).sort((a, b) => a.d - b.d);
  const expiredCount = withDays.filter((x) => x.d < 0).length;
  const activeContractsValue = activeContracts.reduce((s, x) => s + (x.c.value ?? 0), 0);
  const soonest = expiring[0];

  const hasCompanyInfo = !!(vendor.taxId || vendor.address || vendor.website || vendor.remark || vendor.serviceType);

  const contractColumns: Column<ContractDetail>[] = [
    {
      key: "contractNo", label: "เลขที่", fixed: true, sortable: true, sortValue: (c) => c.contractNo,
      render: (c) => <span className="whitespace-nowrap font-mono text-xs text-primary">{c.contractNo}</span>,
    },
    {
      key: "title", label: "ชื่อสัญญา", sortable: true, sortValue: (c) => c.title, filterText: (c) => c.title,
      render: (c) => <span className="line-clamp-2 min-w-[12rem] max-w-[22rem] text-sm text-foreground">{c.title}</span>,
    },
    {
      key: "endDate", label: "ช่วงวันที่", sortable: true, sortValue: (c) => c.endDate,
      render: (c) => (
        <div className="whitespace-nowrap">
          <p className="text-sm tabular-nums text-foreground">{formatDate(c.startDate)} – {formatDate(c.endDate)}</p>
          <DaysLeftText daysLeft={daysTo(c.endDate, nowMs)} />
        </div>
      ),
    },
    {
      key: "value", label: "มูลค่า", sortable: true, sortValue: (c) => c.value ?? 0, thClassName: "text-right",
      render: (c) => <span className="block whitespace-nowrap text-right text-sm tabular-nums text-foreground">{formatCurrency(c.value)}</span>,
    },
    { key: "status", label: "สถานะ", render: (c) => <ContractStatusBadge daysLeft={daysTo(c.endDate, nowMs)} /> },
    {
      key: "actions", label: "จัดการ",
      render: (c) => <ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} contract={c} triggerLabel="แก้ไข" triggerVariant="outline" />,
    },
  ];

  return (
    <div className="space-y-4">
      <BackLink href="/vendors" label="กลับ" className="w-fit" />

      {/* แถบตัวตนบาง — ชื่อร้านเป็น h1 ของ PageShell อยู่แล้ว แถบนี้จึงไม่ทำชื่อซ้ำเป็น heading คู่แข่ง
          ข้อมูลบริษัท (ภาษี/ที่อยู่/เว็บ/หมายเหตุ) ย้ายไปการ์ด "ข้อมูลบริษัท" ในแท็บภาพรวมแล้ว — เดิมวางไว้ใต้
          แถบนี้แบบป้ายซ้าย-ค่าชิดขวา ที่อยู่ยาวหลายบรรทัดเลยชิดขวาแบบฟันปลา อ่านยากและไม่สมมาตร
          จอแคบ: คะแนน/สถานะ/ปุ่มแก้ไข เรียงเป็นกริด 2 ช่องเท่ากัน (ปุ่มแก้ไขกินเต็มแถว) แทนการไหลต่อกัน 3 แถว */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
              {vendor.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={vendor.logoUrl} alt="" className="h-full w-full object-contain" />
                : <Store className="h-6 w-6 text-muted-foreground" aria-hidden />}
            </div>
            <div className="min-w-0">
              <p className="line-clamp-2 text-sm font-semibold text-foreground">{vendor.name}</p>
              <p className="text-xs text-muted-foreground">
                <span className="font-mono">V-{vendor.id}</span> · {vendor.serviceType || "ยังไม่ระบุประเภทบริการ"}
              </p>
            </div>
          </div>
          {/* จอแคบ: ดาว 5 ดวง (ปุ่ม 44px) กินเต็มแถวแรก สถานะ | ปุ่มแก้ไข แถวที่สอง — เดิมดาวอยู่ครึ่งแถว
              ดวงที่ 5 ถูก dropdown สถานะทับหายไป */}
          <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:justify-end sm:gap-3">
            <StarRating
              className="col-span-2"
              value={vendor.rating}
              disabled={ratingPending}
              onChange={(v) => { if (v !== vendor.rating) saveRating(v, vendor.rating, true); }}
              onClear={() => saveRating(null, vendor.rating, true)}
            />
            <VendorStatusControl vendorId={vendor.id} status={vendor.status} />
            <VendorEditDialog vendor={vendor} vendors={allVendorNames} />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button type="button" onClick={() => selectTab("contracts")} className="rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          <StatTile
            label="สัญญาที่ใช้งานอยู่" value={activeContracts.length.toLocaleString()}
            sub={`มูลค่ารวม ${formatCurrency(activeContractsValue)}`} icon={FileSignature} accent={STAT_TILE_ACCENTS.primary}
          />
        </button>
        <button type="button" onClick={() => selectTab("contracts")} className="rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          <StatTile
            label="ต้องต่ออายุ"
            value={expiring.length.toLocaleString()}
            sub={
              expiredCount > 0 ? `หมดอายุแล้วอีก ${expiredCount} ฉบับ`
              : soonest ? `เร็วสุด ${soonest.c.contractNo} เหลือ ${soonest.d} วัน`
              : "ไม่มีรายการ"
            }
            icon={AlertTriangle} accent={expiredCount > 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.amber}
          />
        </button>
        <button type="button" onClick={() => selectTab("repairs")} className="rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          <StatTile
            label="ค่าซ่อมสะสม" value={formatCurrency(scorecard?.totalCost ?? 0)}
            sub={`จากใบซ่อม ${repairCount} ใบ${scorecard?.avgTurnaroundDays != null ? ` · เฉลี่ย ${scorecard.avgTurnaroundDays.toFixed(1)} วัน` : ""}`}
            icon={Wrench} accent={STAT_TILE_ACCENTS.violet}
          />
        </button>
        <button type="button" onClick={() => selectTab("assets")} className="rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
          <StatTile
            label="เครื่องที่ดูแลตามสัญญา" value={vendorAssets.length.toLocaleString()}
            sub={`ซื้อจากร้านนี้อีก ${purchasedAssets.length} เครื่อง`} icon={Boxes} accent={STAT_TILE_ACCENTS.emerald}
          />
        </button>
      </div>

      <Tabs value={activeTab} onValueChange={selectTab}>
        <TabsList className="flex-wrap" aria-label="หมวดข้อมูลของผู้ให้บริการ">
          <TabsTrigger value="overview"><LayoutGrid className="h-3.5 w-3.5" aria-hidden /> ภาพรวม</TabsTrigger>
          <TabsTrigger value="contracts"><FileSignature className="h-3.5 w-3.5" aria-hidden /> สัญญา ({contracts.length})</TabsTrigger>
          <TabsTrigger value="assets"><Boxes className="h-3.5 w-3.5" aria-hidden /> ทรัพย์สิน ({uniqueAssetIds.size})</TabsTrigger>
          <TabsTrigger value="repairs"><Wrench className="h-3.5 w-3.5" aria-hidden /> งานซ่อม & คะแนน ({repairCount})</TabsTrigger>
        </TabsList>

        {/* ภาพรวม — ลำดับ DOM = ลำดับความเร่งด่วน: สัญญาใกล้หมด (ถ้ามี) เต็มความกว้างก่อน แล้วกริด 2×2
            ผู้ติดต่อ | ข้อมูลบริษัท / ยอดซื้อ | ประวัติการแก้ไข — การ์ดคู่ในแถวเดียวกันยืดสูงเท่ากัน */}
        <TabsContent value="overview" className="space-y-4">
          {expiring.length > 0 && (
            <SectionCard
              title="สัญญาที่ต้องต่ออายุ"
              icon={<AlertTriangle className="h-4 w-4 text-warm" />}
              actions={
                expiring.length > 3 ? (
                  <button type="button" onClick={() => selectTab("contracts")} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                    ดูทั้งหมด {expiring.length} ฉบับ <ArrowRight className="h-3 w-3" aria-hidden />
                  </button>
                ) : undefined
              }
              contentClassName="grid grid-cols-1 gap-2 md:grid-cols-3"
            >
              {expiring.slice(0, 3).map(({ c, d }) => (
                <Link
                  key={c.id}
                  href={`/contracts/${c.contractNo}`}
                  className="flex flex-col gap-1 rounded-xl border border-border bg-card/60 px-3.5 py-3 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-xs text-primary">{c.contractNo}</span>
                  <span className="line-clamp-2 text-sm text-foreground">{c.title}</span>
                  <span className="mt-auto flex items-center justify-between gap-2 pt-1">
                    <span className="text-sm tabular-nums text-muted-foreground">{formatCurrency(c.value)}</span>
                    <ContractStatusBadge daysLeft={d} />
                  </span>
                </Link>
              ))}
            </SectionCard>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <VendorContactsCard vendorId={vendor.id} contacts={contacts} />
            <SectionCard title="ข้อมูลบริษัท" icon={<Building2 className="h-4 w-4 text-muted-foreground" />}>
              {hasCompanyInfo ? (
                <dl className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
                  <InfoRow label="ประเภทบริการ" value={vendor.serviceType} />
                  <InfoRow label="เลขผู้เสียภาษี" value={vendor.taxId} mono />
                  {vendor.website && (
                    <>
                      <dt className="pt-0.5 text-xs text-muted-foreground">เว็บไซต์</dt>
                      <dd className="min-w-0">
                        <a href={vendor.website} target="_blank" rel="noopener noreferrer" className="break-all text-primary hover:underline">{vendor.website}</a>
                      </dd>
                    </>
                  )}
                  <InfoRow label="ที่อยู่" value={vendor.address} />
                  <InfoRow label="หมายเหตุ" value={vendor.remark} />
                </dl>
              ) : (
                <EmptyState
                  icon={<Building2 className="h-8 w-8" />}
                  title="ยังไม่มีข้อมูลบริษัท"
                  description="เพิ่มเลขผู้เสียภาษี ที่อยู่ เว็บไซต์ ได้จากปุ่ม “แก้ไขข้อมูลผู้ให้บริการ” ด้านบน"
                />
              )}
            </SectionCard>
            <VendorSpendCard spend={purchaseSummary} procurements={procurements} />
            <SectionCard title="ประวัติการแก้ไข" icon={<ScrollText className="h-4 w-4 text-muted-foreground" />}>
              <AuditTrailList rows={auditLog} emptyText="ยังไม่มีการแก้ไขข้อมูลร้านนี้" />
            </SectionCard>
          </div>
        </TabsContent>

        {/* สัญญา — DataTable ตัวเดียวกับ /contracts แถวกางได้อ่านรายละเอียดโดยไม่ต้องเปิดไดอะล็อกแก้ไข
            ปุ่ม "+ เพิ่มสัญญา" เปิด ContractDialog เดียวกับทุกที่ (ฟอร์ม inline เดิมถูกลบแล้ว) */}
        <TabsContent value="contracts">
          {contracts.length === 0 ? (
            <EmptyState
              icon={<FileSignature className="h-8 w-8" />}
              title="ยังไม่มีสัญญา"
              description="เริ่มบันทึกสัญญาบริการ/MA/เช่า/ISP ฉบับแรกของร้านนี้ได้เลย"
              action={<ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} defaultVendorId={vendor.id} triggerLabel="เพิ่มสัญญา" />}
            />
          ) : (
            <DataTable
              data={contracts}
              columns={contractColumns}
              getRowKey={(c) => c.id}
              tableId={`vendor-${vendor.id}-contracts`}
              searchText={(c) => `${c.contractNo} ${c.title} ${c.slaTerms ?? ""}`}
              searchPlaceholder="ค้นหาเลขที่/ชื่อสัญญา..."
              onRowClick={(c) => router.push(`/contracts/${c.contractNo}`)}
              expandedContent={(c) => <ContractFacts contract={toFacts(c, nowMs)} variant="compact" />}
              statusOf={(c) => {
                const d = daysTo(c.endDate, nowMs);
                return d < 0 ? "expired" : d <= CONTRACT_EXPIRY_WINDOW_DAYS ? "expiring" : "active";
              }}
              statusFilters={[
                { key: "all", label: "ทั้งหมด", count: contracts.length },
                { key: "expiring", label: "ใกล้หมดอายุ", count: expiring.length },
                { key: "expired", label: "หมดแล้ว", count: expiredCount },
                { key: "active", label: "ใช้งานปกติ", count: withDays.filter((x) => x.d > CONTRACT_EXPIRY_WINDOW_DAYS).length },
              ]}
              emptyText="ไม่พบสัญญาที่ตรงกับตัวกรอง"
              toolbar={<ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} defaultVendorId={vendor.id} triggerLabel="เพิ่มสัญญา" />}
            />
          )}
        </TabsContent>

        {/* ทรัพย์สิน — "ซื้อจากร้านนี้" (Asset.vendorId) กับ "ดูแลตามสัญญา" (ContractAsset ผ่านสัญญา MA)
            เป็นความสัมพันธ์คนละอันโดยเจตนา เครื่องเดียวอยู่ได้ทั้งสองรายการ — บอกส่วนต่างให้ชัด */}
        <TabsContent value="assets" className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
              <p className="text-xs text-muted-foreground">ซื้อจากร้านนี้</p>
              <p className="font-manrope text-lg font-bold tabular-nums text-foreground">{purchasedAssets.length} <span className="text-xs font-normal text-muted-foreground">เครื่อง</span></p>
            </div>
            <div className="rounded-xl border border-border bg-card/60 px-3.5 py-3">
              <p className="text-xs text-muted-foreground">อยู่ในสัญญาของร้านนี้</p>
              <p className="font-manrope text-lg font-bold tabular-nums text-foreground">{vendorAssets.length} <span className="text-xs font-normal text-muted-foreground">เครื่อง</span></p>
            </div>
          </div>
          <VendorPurchasedAssetsCard assets={purchasedAssets} nowMs={nowMs} />

          <SectionCard
            title="ทรัพย์สินที่ดูแลตามสัญญา"
            icon={<Boxes className="h-4 w-4 text-muted-foreground" />}
            actions={
              <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-muted-foreground">
                {vendorAssets.length} รายการ
              </span>
            }
            contentClassName="space-y-2"
          >
            {vendorAssets.length === 0 && (
              <EmptyState icon={<Boxes className="h-8 w-8" />} title="ไม่มีเครื่องผูกกับสัญญาของร้านนี้" description="เครื่องจะโผล่ที่นี่เมื่อถูกผูกไว้ในสัญญา MA/บริการของร้านนี้" />
            )}
            {pagedVendorAssets.map((a) => (
              <Link
                key={a.id}
                href={`/assets/item/${a.assetId}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border px-3.5 py-3 text-sm transition-colors hover:border-primary/40"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs text-primary">{a.assetId}</p>
                  <p className="truncate text-foreground">{a.label || "-"}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <Badge variant={ASSET_STATUS_BADGE_VARIANT[a.status]}>{ASSET_STATUS_LABEL[a.status]}</Badge>
                  <span className="whitespace-nowrap text-xs text-muted-foreground">ประกันถึง {formatDate(a.warrantyEnd)}</span>
                </div>
              </Link>
            ))}
            {vendorAssets.length > ASSETS_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-muted-foreground">
                  แสดง {(assetSafePage - 1) * ASSETS_PAGE_SIZE + 1}–{Math.min(assetSafePage * ASSETS_PAGE_SIZE, vendorAssets.length)} จาก {vendorAssets.length} รายการ
                </span>
                <Pagination page={assetSafePage} totalPages={assetTotalPages} onPage={setAssetPage} />
              </div>
            )}
          </SectionCard>
        </TabsContent>

        {/* งานซ่อม & คะแนน — คะแนนร้านซ่อม (ภาพรวมคุณภาพ) คู่กับประวัติเคลมจริง (รายละเอียดรายใบ) */}
        <TabsContent value="repairs" className="space-y-4">
          <VendorScorecardCard scorecard={scorecard} avgTurnaroundAllVendors={avgTurnaroundAllVendors} incidentWaitStats={incidentWaitStats} />
          <VendorClaimsCard claims={claims} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** แถวข้อมูลแบบ <dt>/<dd> ในกริด 2 คอลัมน์ — ป้ายกว้างคงที่ ค่าชิดซ้าย ขึ้นบรรทัดใหม่ได้ (ข้อความไทยยาว) */
function InfoRow({ label, value, mono }: { label: string; value: string | null; mono?: boolean }) {
  if (!value) return null;
  return (
    <>
      <dt className="pt-0.5 text-xs text-muted-foreground">{label}</dt>
      <dd className={mono ? "min-w-0 break-words font-mono text-foreground" : "min-w-0 whitespace-pre-line break-words text-foreground"}>{value}</dd>
    </>
  );
}
