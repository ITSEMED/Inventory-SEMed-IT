"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { FileSignature, Boxes, Store, LayoutGrid, Wrench, AlertTriangle } from "lucide-react";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";

import { Card } from "@/components/ui/card";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, Pagination } from "@/components/ui/data-table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { StarRating } from "@/components/ui/star-rating";
import { formatDate, formatCurrency } from "@/lib/utils";
import { ASSET_STATUS_LABEL, ASSET_STATUS_BADGE_VARIANT } from "@/lib/asset-status";
import { renameVendor } from "@/lib/actions/vendor";
import { ContractDialog, type AssetOption, type VendorOption, type SiteOption, type ContractDetail } from "@/components/contracts/contract-dialog";
import { ContractFacts, ContractStatusBadge, type ContractFactsData } from "@/components/contracts/contract-facts";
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
  allAssets, vendorOptions, sites, nowMs, avgTurnaroundAllVendors, incidentWaitStats,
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
  allAssets: AssetOption[]; vendorOptions: VendorOption[]; sites: SiteOption[];
  nowMs: number;
  avgTurnaroundAllVendors: number | null;
  /** เวลารอผู้ให้บริการเฉลี่ยตอนเกิดเหตุขัดข้องระบบ (KPI M3) — count = จำนวนเหตุที่ผูกกับร้านนี้ */
  incidentWaitStats?: { count: number; avgMinutes: number | null };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [ratingPending, startRating] = useTransition();

  // แท็บที่เปิดอยู่ต้องอยู่ใน URL — deep-link ไปแท็บเฉพาะได้ (เช่นแปะลิงก์ "สัญญา" ตรงๆ) โดยไม่ต้อง
  // เปลี่ยนแท็บผ่าน router.push/replace ของ Next — หน้านี้เป็น dynamic = "force-dynamic" (page.tsx)
  // ทุก navigation ของ router (แม้แค่เปลี่ยน query string) จะสั่งให้ Server Component ทั้งหน้ารันใหม่
  // หมด (~10 query รวม full-table scan ของ asset/repair ticket + เซ็น signed URL ของไฟล์แนบทุกไฟล์)
  // ทั้งที่ข้อมูลทุกแท็บโหลดมาเป็น props ครบอยู่แล้วตั้งแต่แรก ไม่ต้องขอใหม่ — ใช้ history.replaceState
  // ตรงๆ แทน sync แค่ URL bar ไม่ยิง navigation จริง (เดิมสลับแท็บช้าเห็นได้ชัดเพราะรอ round-trip นี้)
  const [activeTab, setActiveTab] = useState(() => searchParams.get("tab") ?? "overview");
  function selectTab(tab: string) {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams.toString());
    if (tab === "overview") next.delete("tab"); else next.set("tab", tab);
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
  }

  function setRating(v: number) {
    startRating(async () => {
      const r = await renameVendor({ id: vendor.id, name: vendor.name, rating: v });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`ให้คะแนน ${v} ดาวแล้ว`);
      router.refresh();
    });
  }

  // ป้ายนับบนแท็บต้องตรงกับของที่แท็บนั้นเรนเดอร์จริงเสมอ (บั๊กเดิม 2569-09-23: "ซ่อม/เคลม (N)" นับ
  // จาก claims.length ซึ่งกรองเฉพาะ type==="claim" แต่เนื้อในแท็บคือ scorecard จากใบซ่อมทั้งหมด — ร้าน
  // ที่มีใบซ่อม 120 ใบแต่ไม่เคยเคลมเห็น "(0)" แล้วไม่กดเข้าไปดูคะแนนตัวเอง · "ทรัพย์สิน (N)" เดิมบวก
  // สองชุดที่ทับซ้อนกันได้ ตัวเลขไม่มีความหมาย)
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
  const activeContracts = contracts.filter((c) => daysTo(c.endDate, nowMs) >= 0);
  const expiringContracts = contracts.filter((c) => { const d = daysTo(c.endDate, nowMs); return d >= 0 && d <= CONTRACT_EXPIRY_WINDOW_DAYS; });
  const expiredContracts = contracts.filter((c) => daysTo(c.endDate, nowMs) < 0);
  const activeContractsValue = activeContracts.reduce((s, c) => s + (c.value ?? 0), 0);
  const soonestExpiring = [...expiringContracts].sort((a, b) => daysTo(a.endDate, nowMs) - daysTo(b.endDate, nowMs))[0];

  const contractColumns: Column<ContractDetail>[] = [
    {
      key: "contractNo", label: "เลขที่", fixed: true, sortable: true, sortValue: (c) => c.contractNo,
      render: (c) => <span className="font-mono text-xs text-primary">{c.contractNo}</span>,
    },
    {
      key: "title", label: "ชื่อสัญญา", sortable: true, sortValue: (c) => c.title, filterText: (c) => c.title,
      render: (c) => <span className="block max-w-[16rem] truncate text-sm text-foreground">{c.title}</span>,
    },
    {
      key: "endDate", label: "ช่วงวันที่", sortable: true, sortValue: (c) => c.endDate,
      render: (c) => (
        <div>
          <p className="whitespace-nowrap text-xs text-foreground">{formatDate(c.startDate)} – {formatDate(c.endDate)}</p>
          <ContractStatusBadge daysLeft={daysTo(c.endDate, nowMs)} />
        </div>
      ),
    },
    {
      key: "actions", label: "จัดการ",
      render: (c) => <ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} contract={c} triggerLabel="แก้ไข" triggerVariant="outline" />,
    },
  ];

  return (
    <div className="space-y-4">
      <BackLink href="/vendors" label="กลับ" className="w-fit" />

      {/* แถบตัวตนบาง — ชื่อร้านเป็น h1 ของ PageShell อยู่แล้ว (title={vendor.name}) แถบนี้จึงไม่ทำชื่อ
          ซ้ำเป็น heading คู่แข่งอีกตัว (เดิมเป็น <h2 className="text-2xl font-bold"> ที่หน้าจอแรกกลาย
          เป็นชื่อร้านสองบรรทัดใหญ่เท่ากันสองที่) — โลโก้เล็กลง 64→40px, ชื่อในแถบนี้เป็นข้อความรองไม่ใช่
          heading, ส่วนสถานะ/คะแนน/แก้ไข อยู่แถวเดียวกันฝั่งขวา */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
              {vendor.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={vendor.logoUrl} alt="" className="h-full w-full object-contain" />
                : <Store className="h-5 w-5 text-muted-foreground" aria-hidden />}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{vendor.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                V-{vendor.id} · {vendor.serviceType || "ยังไม่ระบุประเภทบริการ"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <StarRating value={vendor.rating} onChange={setRating} readOnly={ratingPending} />
            <VendorStatusControl vendorId={vendor.id} status={vendor.status} />
            <VendorEditDialog vendor={vendor} />
          </div>
        </div>
        {(vendor.taxId || vendor.address || vendor.website || vendor.remark) && (
          <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 border-t border-border pt-3 text-xs sm:grid-cols-2">
            <InfoRow label="เลขผู้เสียภาษี" value={vendor.taxId} />
            {vendor.website && (
              <div className="flex items-start justify-between gap-3">
                <span className="shrink-0 text-muted-foreground">เว็บไซต์</span>
                <a href={vendor.website} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-primary hover:underline">{vendor.website}</a>
              </div>
            )}
            <InfoRow label="ที่อยู่" value={vendor.address} />
            <InfoRow label="หมายเหตุ" value={vendor.remark} />
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button type="button" onClick={() => selectTab("contracts")} className="text-left">
          <StatTile
            label="สัญญาที่ใช้งานอยู่" value={activeContracts.length.toLocaleString()}
            sub={`มูลค่ารวม ${formatCurrency(activeContractsValue)}`} icon={FileSignature} accent={STAT_TILE_ACCENTS.primary}
          />
        </button>
        <button type="button" onClick={() => selectTab("contracts")} className="text-left">
          <StatTile
            label="ต้องต่ออายุ"
            value={expiredContracts.length > 0 ? `${expiringContracts.length} ใกล้หมด · ${expiredContracts.length} หมดแล้ว` : expiringContracts.length.toLocaleString()}
            sub={soonestExpiring ? `เร็วสุด ${soonestExpiring.contractNo} เหลือ ${daysTo(soonestExpiring.endDate, nowMs)} วัน` : "ไม่มีรายการ"}
            icon={AlertTriangle} accent={expiredContracts.length > 0 ? STAT_TILE_ACCENTS.red : STAT_TILE_ACCENTS.amber}
          />
        </button>
        <button type="button" onClick={() => selectTab("repairs")} className="text-left">
          <StatTile
            label="ค่าซ่อมสะสม" value={formatCurrency(scorecard?.totalCost ?? 0)}
            sub={`จากใบซ่อม ${repairCount} ใบ${scorecard?.avgTurnaroundDays != null ? ` · เฉลี่ย ${scorecard.avgTurnaroundDays.toFixed(1)} วัน` : ""}`}
            icon={Wrench} accent={STAT_TILE_ACCENTS.violet}
          />
        </button>
        <button type="button" onClick={() => selectTab("assets")} className="text-left">
          <StatTile
            label="เครื่องที่ดูแลตามสัญญา" value={vendorAssets.length.toLocaleString()}
            sub={`ซื้อจากร้านนี้อีก ${purchasedAssets.length} เครื่อง`} icon={Boxes} accent={STAT_TILE_ACCENTS.emerald}
          />
        </button>
      </div>

      {/* หน้านี้เคยเรียงทุกการ์ดลงคอลัมน์เดียวยาวเป็นหางว่าว (7-8 การ์ด + รายการยาว 2 ชุด) ผู้ใช้เลื่อนจอ
          ไม่จบ — แบ่งเป็นแท็บตามหมวดงานแทน (เหมือนหน้ารายละเอียดเครื่อง agent-computers) เหลือแค่
          "ภาพรวม" ที่เปิดมาเจอทันที ที่เหลือกดดูเป็นหมวดๆ ไป */}
      <Tabs value={activeTab} onValueChange={selectTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview"><LayoutGrid className="h-3.5 w-3.5" aria-hidden /> ภาพรวม</TabsTrigger>
          <TabsTrigger value="contracts"><FileSignature className="h-3.5 w-3.5" aria-hidden /> สัญญา ({contracts.length})</TabsTrigger>
          <TabsTrigger value="assets"><Boxes className="h-3.5 w-3.5" aria-hidden /> ทรัพย์สิน ({uniqueAssetIds.size})</TabsTrigger>
          <TabsTrigger value="repairs"><Wrench className="h-3.5 w-3.5" aria-hidden /> งานซ่อม & คะแนน ({repairCount})</TabsTrigger>
        </TabsList>

        {/* ภาพรวม — "ติดต่อใครได้บ้าง จ่ายไปเท่าไหร่" อ้างอิงเร็ว ไม่ต้องไล่หาในรายการยาว */}
        <TabsContent value="overview" className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <VendorContactsCard vendorId={vendor.id} contacts={contacts} />
          <VendorSpendCard spend={purchaseSummary} procurements={procurements} />
        </TabsContent>

        {/* สัญญา — DataTable ตัวเดียวกับ /contracts (ค้นหา/เรียง/แบ่งหน้า/ชิปกรองได้ฟรี แทนของเดิม
            ที่เขียนมือแยกต่างหาก) แถวกางได้อ่านรายละเอียดโดยไม่ต้องเปิดไดอะล็อกแก้ไข — ปุ่ม "+ เพิ่ม
            สัญญา" เปิด ContractDialog เดียวกับทุกที่ (เลิกมีฟอร์ม inline แยกต่างหากที่ validation
            อ่อนกว่า — QuickAddContractForm ถูกลบทิ้งแล้ว) */}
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
              expandedContent={(c) => <ContractFacts contract={toFacts(c, nowMs)} variant="compact" />}
              statusOf={(c) => {
                const d = daysTo(c.endDate, nowMs);
                return d < 0 ? "expired" : d <= CONTRACT_EXPIRY_WINDOW_DAYS ? "expiring" : "active";
              }}
              statusFilters={[
                { key: "all", label: "ทั้งหมด", count: contracts.length },
                { key: "expiring", label: "ใกล้หมดอายุ", count: contracts.filter((c) => { const d = daysTo(c.endDate, nowMs); return d >= 0 && d <= CONTRACT_EXPIRY_WINDOW_DAYS; }).length },
                { key: "expired", label: "หมดแล้ว", count: contracts.filter((c) => daysTo(c.endDate, nowMs) < 0).length },
                { key: "active", label: "ใช้งานปกติ", count: contracts.filter((c) => daysTo(c.endDate, nowMs) > CONTRACT_EXPIRY_WINDOW_DAYS).length },
              ]}
              emptyText="ไม่พบสัญญาที่ตรงกับตัวกรอง"
              toolbar={<ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} defaultVendorId={vendor.id} triggerLabel="เพิ่มสัญญา" />}
            />
          )}
        </TabsContent>

        {/* ทรัพย์สิน — "ซื้อจากร้านนี้" (Asset.vendorId) คนละชุดกับ "ดูแลตามสัญญา" (ContractAsset) วางต่อกัน
            ให้เทียบกันได้ในแท็บเดียว ไม่ต้องสลับหน้า */}
        <TabsContent value="assets" className="space-y-5">
          {/* "ซื้อจากร้านนี้" (Asset.vendorId ตอนจัดซื้อ) กับ "ดูแลตามสัญญา" (ContractAsset ผ่านสัญญา
              MA) เป็นความสัมพันธ์คนละอันโดยเจตนา — เครื่องเดียวอยู่ได้ทั้งสองรายการพร้อมกัน (ซื้อจาก
              ร้าน A แล้วทำสัญญา MA กับร้าน A ด้วย) หรืออยู่แค่รายการเดียว (ซื้อจากร้าน A แต่ทำสัญญา MA
              กับร้าน B ต่างหาก) — บอกส่วนต่างตรงนี้ให้ชัด ไม่ให้เข้าใจผิดว่าเป็นข้อมูลซ้ำกัน */}
          <p className="text-xs text-muted-foreground">
            ซื้อจากร้านนี้ {purchasedAssets.length} เครื่อง · อยู่ในสัญญาของร้านนี้ {vendorAssets.length} เครื่อง
          </p>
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
              <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-mono text-2xs text-primary">{a.assetId}</p>
                  <p className="truncate text-foreground">{a.label || "-"}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Badge variant={ASSET_STATUS_BADGE_VARIANT[a.status]}>{ASSET_STATUS_LABEL[a.status]}</Badge>
                  <span className="whitespace-nowrap text-muted-foreground">ประกันถึง {formatDate(a.warrantyEnd)}</span>
                </div>
              </div>
            ))}
            {vendorAssets.length > ASSETS_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-2xs text-muted-foreground">
                  แสดง {(assetSafePage - 1) * ASSETS_PAGE_SIZE + 1}–{Math.min(assetSafePage * ASSETS_PAGE_SIZE, vendorAssets.length)} จาก {vendorAssets.length} รายการ
                </span>
                <Pagination page={assetSafePage} totalPages={assetTotalPages} onPage={setAssetPage} />
              </div>
            )}
          </SectionCard>
        </TabsContent>

        {/* ซ่อม/เคลม — คะแนนร้านซ่อม (ภาพรวมคุณภาพ) คู่กับประวัติเคลมจริง (รายละเอียดรายใบ) */}
        <TabsContent value="repairs" className="space-y-5">
          <VendorScorecardCard scorecard={scorecard} avgTurnaroundAllVendors={avgTurnaroundAllVendors} incidentWaitStats={incidentWaitStats} />
          <VendorClaimsCard claims={claims} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-foreground">{value}</span>
    </div>
  );
}
