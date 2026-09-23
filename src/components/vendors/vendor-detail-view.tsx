"use client";

import { useState, useEffect, useMemo, useRef, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { FileSignature, Boxes, FilePlus, Search, Store, LayoutGrid, Wrench } from "lucide-react";
import { Card } from "@/components/ui/card";
import { SectionCard } from "@/components/ui/section-card";
import { BackLink } from "@/components/ui/back-link";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Pagination } from "@/components/ui/data-table";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { StarRating } from "@/components/ui/star-rating";
import { formatDate, formatCurrency } from "@/lib/utils";
import { ASSET_STATUS_LABEL, ASSET_STATUS_BADGE_VARIANT } from "@/lib/asset-status";
import { CONTRACT_KIND_LABEL } from "@/lib/contract-kind";
import { renameVendor } from "@/lib/actions/vendor";
import { ContractDialog, type AssetOption, type VendorOption, type SiteOption, type ContractDetail } from "@/components/contracts/contract-dialog";
import { QuickAddContractForm } from "@/components/contracts/quick-add-contract-form";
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

const CONTRACT_SEARCH_THRESHOLD = 6;
const CONTRACTS_PAGE_SIZE = 20;
const ASSETS_PAGE_SIZE = 20;

function ContractStatusPill({ daysLeft }: { daysLeft: number }) {
  const expired = daysLeft < 0;
  const urgent = !expired && daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS;
  return (
    <Badge variant={expired ? "lost" : urgent ? "repair" : "active"} className="whitespace-nowrap">
      {expired ? `หมดแล้ว ${Math.abs(daysLeft)} วัน` : urgent ? `เหลือ ${daysLeft} วัน` : "ใช้งานปกติ"}
    </Badge>
  );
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
  const [contractQuery, setContractQuery] = useState("");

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

  const needle = contractQuery.trim().toLowerCase();
  const visibleContracts = needle
    ? contracts.filter((c) => `${c.contractNo} ${c.title}`.toLowerCase().includes(needle))
    : contracts;

  const [contractPage, setContractPage] = useState(1);
  const contractTotalPages = Math.max(1, Math.ceil(visibleContracts.length / CONTRACTS_PAGE_SIZE));
  const contractSafePage = Math.min(contractPage, contractTotalPages);
  const pagedContracts = useMemo(
    () => visibleContracts.slice((contractSafePage - 1) * CONTRACTS_PAGE_SIZE, contractSafePage * CONTRACTS_PAGE_SIZE),
    [visibleContracts, contractSafePage]
  );
  useEffect(() => { setContractPage(1); }, [contractQuery]);

  const [assetPage, setAssetPage] = useState(1);
  const assetTotalPages = Math.max(1, Math.ceil(vendorAssets.length / ASSETS_PAGE_SIZE));
  const assetSafePage = Math.min(assetPage, assetTotalPages);
  const pagedVendorAssets = useMemo(
    () => vendorAssets.slice((assetSafePage - 1) * ASSETS_PAGE_SIZE, assetSafePage * ASSETS_PAGE_SIZE),
    [vendorAssets, assetSafePage]
  );

  return (
    <div className="space-y-4">
      <BackLink href="/vendors" label="กลับ" className="w-fit" />

      {/* แถบหัว: ชื่อ/ประเภทบริการ ซ้าย · สถานะ+คะแนน+แก้ไข ขวา — สรุปว่า "ร้านนี้คือใคร ใช้ได้ไหม" ในบรรทัดเดียว
          แถวสอง (เลขผู้เสียภาษี/ที่อยู่/เว็บไซต์/หมายเหตุ) ย้ายมาจาก SectionCard "ข้อมูลบริษัท" ที่เคยฝังอยู่
          ลึกในคอลัมน์ซ้าย — ข้อมูลตัวตนบริษัทควรเห็นได้โดยไม่ต้องเลื่อนจอ */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
              {vendor.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={vendor.logoUrl} alt="" className="h-full w-full object-contain" />
                : <Store className="h-8 w-8 text-muted-foreground" aria-hidden />}
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-manrope text-2xl font-bold text-foreground">{vendor.name}</h2>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">
                {vendor.serviceType || "ยังไม่ระบุประเภทบริการ"}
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

      {/* หน้านี้เคยเรียงทุกการ์ดลงคอลัมน์เดียวยาวเป็นหางว่าว (7-8 การ์ด + รายการยาว 2 ชุด) ผู้ใช้เลื่อนจอ
          ไม่จบ — แบ่งเป็นแท็บตามหมวดงานแทน (เหมือนหน้ารายละเอียดเครื่อง agent-computers) เหลือแค่
          "ภาพรวม" ที่เปิดมาเจอทันที ที่เหลือกดดูเป็นหมวดๆ ไป */}
      <Tabs value={activeTab} onValueChange={selectTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview"><LayoutGrid className="h-3.5 w-3.5" aria-hidden /> ภาพรวม</TabsTrigger>
          <TabsTrigger value="contracts"><FileSignature className="h-3.5 w-3.5" aria-hidden /> สัญญา ({contracts.length})</TabsTrigger>
          <TabsTrigger value="assets"><Boxes className="h-3.5 w-3.5" aria-hidden /> ทรัพย์สิน ({purchasedAssets.length + vendorAssets.length})</TabsTrigger>
          <TabsTrigger value="repairs"><Wrench className="h-3.5 w-3.5" aria-hidden /> ซ่อม/เคลม ({claims.length})</TabsTrigger>
        </TabsList>

        {/* ภาพรวม — "ติดต่อใครได้บ้าง จ่ายไปเท่าไหร่" อ้างอิงเร็ว ไม่ต้องไล่หาในรายการยาว */}
        <TabsContent value="overview" className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <VendorContactsCard vendorId={vendor.id} contacts={contacts} />
          <VendorSpendCard spend={purchaseSummary} procurements={procurements} />
        </TabsContent>

        {/* สัญญา — ฟอร์มเพิ่มติดกับรายการที่มันจะไปโผล่ เพิ่มแล้วเห็นผลทันทีในหน้าเดียวกัน */}
        <TabsContent value="contracts" className="space-y-5">
          <SectionCard title="เพิ่มสัญญา" icon={<FilePlus className="h-4 w-4 text-muted-foreground" />}>
            <QuickAddContractForm vendorId={vendor.id} vendorName={vendor.name} />
          </SectionCard>

          <SectionCard
            title="สัญญา"
            icon={<FileSignature className="h-4 w-4 text-muted-foreground" />}
            actions={
              <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-muted-foreground">
                {contracts.length} ฉบับ
              </span>
            }
            contentClassName="space-y-2"
          >
            {contracts.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">ยังไม่มีสัญญา</p>}
            {contracts.length > CONTRACT_SEARCH_THRESHOLD && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={contractQuery}
                  onChange={(e) => setContractQuery(e.target.value)}
                  placeholder="ค้นหาเลขที่สัญญา / ชื่อสัญญา"
                  className="h-9 pl-8 text-xs"
                  aria-label="ค้นหาสัญญา"
                />
              </div>
            )}
            {contracts.length > 0 && visibleContracts.length === 0 && (
              <p className="py-4 text-center text-xs text-muted-foreground">ไม่พบสัญญาที่ตรงกับ “{contractQuery}”</p>
            )}
            {pagedContracts.map((c) => {
              const daysLeft = daysTo(c.endDate, nowMs);
              return (
                <div key={c.id} className="rounded-lg border border-border px-3 py-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-2xs text-primary">{c.contractNo}</p>
                      <p className="text-xs font-medium text-foreground">{c.title}</p>
                      <p className="mt-0.5 text-2xs text-muted-foreground">
                        {CONTRACT_KIND_LABEL[c.kind]} · {formatDate(c.startDate)} – {formatDate(c.endDate)} · {formatCurrency(c.value)}
                      </p>
                      {c.slaTerms && <p className="mt-1 text-2xs text-muted-foreground">SLA: {c.slaTerms}</p>}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <ContractStatusPill daysLeft={daysLeft} />
                      <ContractDialog assets={allAssets} vendors={vendorOptions} sites={sites} contract={c} triggerLabel="แก้ไข" triggerVariant="outline" />
                    </div>
                  </div>
                </div>
              );
            })}
            {visibleContracts.length > CONTRACTS_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-2xs text-muted-foreground">
                  แสดง {(contractSafePage - 1) * CONTRACTS_PAGE_SIZE + 1}–{Math.min(contractSafePage * CONTRACTS_PAGE_SIZE, visibleContracts.length)} จาก {visibleContracts.length} ฉบับ
                </span>
                <Pagination page={contractSafePage} totalPages={contractTotalPages} onPage={setContractPage} />
              </div>
            )}
          </SectionCard>
        </TabsContent>

        {/* ทรัพย์สิน — "ซื้อจากร้านนี้" (Asset.vendorId) คนละชุดกับ "ดูแลตามสัญญา" (ContractAsset) วางต่อกัน
            ให้เทียบกันได้ในแท็บเดียว ไม่ต้องสลับหน้า */}
        <TabsContent value="assets" className="space-y-5">
          <VendorPurchasedAssetsCard assets={purchasedAssets} nowMs={nowMs} />

          <SectionCard
            title="ทรัพย์สินที่ดูแล"
            icon={<Boxes className="h-4 w-4 text-muted-foreground" />}
            actions={
              <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-muted-foreground">
                {vendorAssets.length} รายการ
              </span>
            }
            contentClassName="space-y-2"
          >
            {vendorAssets.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">ยังไม่มีทรัพย์สิน</p>}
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
