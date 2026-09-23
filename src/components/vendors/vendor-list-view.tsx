"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, FileSignature, AlertTriangle, Wallet, LayoutGrid, Store, ArrowRight } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { StarRating } from "@/components/ui/star-rating";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { cn, formatCurrency } from "@/lib/utils";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { VendorQuickAddDialog } from "@/components/contracts/vendor-quick-add-dialog";
import { VendorStatusBadge } from "./vendor-status-control";
import { VendorAdminActions } from "./vendor-admin-actions";
import { findSimilarVendorNames } from "@/lib/vendor-name";
import { VENDOR_STATUSES, VENDOR_STATUS_LABEL } from "@/lib/vendor-status";

export type VendorListRow = {
  id: number;
  name: string;
  /** signed URL — เซ็นมาจากหน้า server แล้ว (ไม่ใช่ storage path ดิบ) */
  logoUrl: string | null;
  /** ผู้ติดต่อหลัก (VendorContact) — ไม่ใช่ Vendor.contact/phone ที่ deprecated แล้ว */
  contact: string | null;
  phone: string | null;
  /** จำนวนผู้ติดต่อทั้งหมดของร้านนี้ — ใช้โชว์ "+อีก N คน" เมื่อมีมากกว่า 1 */
  contactCount: number;
  rating: number | null;
  serviceType: string | null;
  status: string;
  contractCount: number;
  expiringCount: number;
  expiredCount: number;
  assetCount: number;
  totalValue: number;
  /** จำนวนของที่ผูกอยู่รวมทุกตาราง — 0 = ลบได้ (ดู VENDOR_RELATIONS ใน actions/vendor.ts) */
  usage: number;
};

export type ExpiringContract = {
  id: number;
  contractNo: string;
  title: string;
  vendorId: number;
  vendorLabel: string;
  value: number | null;
  daysLeft: number;
};

const accents = STAT_TILE_ACCENTS;

/** ไอคอนร้านค้า — โลโก้ถ้ามี ไม่งั้น fallback เป็นไอคอนร้านทั่วไป ให้กวาดตาแยกร้านได้เร็วขึ้น
 *  (คำขอผู้ใช้ 2569-08-25: "เพิ่มไอคอนรูปของแต่ละเวนเดอร์ด้วยก็ดี จะได้ดูง่ายว่าร้านไหน") */
function VendorLogo({ url, size = 8 }: { url: string | null; size?: 8 | 10 | 12 }) {
  const dim = size === 12 ? "h-12 w-12" : size === 10 ? "h-10 w-10" : "h-8 w-8";
  return (
    <div className={cn(dim, "flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted")}>
      {url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt="" className="h-full w-full object-contain" />
        : <Store className="h-1/2 w-1/2 text-muted-foreground" aria-hidden />}
    </div>
  );
}

function DaysLeftBadge({ days }: { days: number }) {
  const expired = days < 0;
  const urgent = !expired && days <= CONTRACT_EXPIRY_WINDOW_DAYS;
  return (
    <span className={cn("shrink-0 text-xs font-medium tabular-nums", expired ? "text-destructive" : urgent ? "text-warm" : "text-muted-foreground")}>
      {expired ? `หมดแล้ว ${Math.abs(days)} วัน` : `เหลือ ${days} วัน`}
    </span>
  );
}

/**
 * มุมมองการ์ดสำหรับจอแคบ — ตารางเดิมมีแค่เลื่อนแนวนอน (9 คอลัมน์บนจอ 375px อ่านยาก)
 * ไม่ได้ทำเป็นค่าเริ่มต้นเพราะตาราง/เรียง/กรองคอลัมน์ยังมีประโยชน์บนจอกว้าง — ให้ผู้ใช้สลับเอง
 */
function VendorCardGrid({ rows, similarIds, mergeCandidates }: {
  rows: VendorListRow[]; similarIds: Set<number>; mergeCandidates: { id: number; name: string; usage: number }[];
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {rows.map((r) => (
        <Card key={r.id} className="relative p-0">
          <div className="absolute right-2 top-2 z-10">
            <VendorAdminActions vendor={{ id: r.id, name: r.name, usage: r.usage }} allVendors={mergeCandidates} />
          </div>
          {/* การ์ดทั้งใบคลิ๊กได้ (Link จริง รองรับ Ctrl/Cmd/middle-click) — ปุ่ม "..." อยู่นอก Link
              เป็น sibling แทนที่จะซ้อนอยู่ข้างใน กัน <button> ซ้อนใน <a> ซึ่งเป็น invalid HTML + a11y พัง
              pr-24 ต่ำกว่า md (ปุ่มใน VendorAdminActions ขยายเป็น 44px ที่จอแคบแล้ว 2569-09-23 — เดิม
              pr-20 พอสำหรับ 74px ตอนปุ่มยังเป็น 32px ทุกขนาดจอ) ที่ md ขึ้นไปปุ่มย่อกลับ 32px จึงคง
              pr-20 ไว้พอ */}
          <Link href={`/vendors/${r.id}`} aria-label={`ผู้ขาย ${r.name}`} className="block space-y-2.5 p-4 pr-24 md:pr-20">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-3">
                <VendorLogo url={r.logoUrl} size={12} />
                <div className="min-w-0">
                  <p className="font-mono text-2xs text-primary">V-{r.id}</p>
                  <p className="truncate text-base font-semibold text-foreground">{r.name}</p>
                </div>
              </div>
              <VendorStatusBadge status={r.status} className="shrink-0" />
            </div>
            {similarIds.has(r.id) && (
              <span className="inline-flex items-center gap-1 rounded-md border border-warm/40 bg-warm/10 px-1.5 py-0.5 text-2xs font-medium text-warm">
                <AlertTriangle className="h-3 w-3" /> ชื่อคล้ายกัน
              </span>
            )}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
              <div><span className="text-muted-foreground">สัญญา</span> <span className="tabular-nums text-foreground">{r.contractCount}</span></div>
              <div><span className="text-muted-foreground">ทรัพย์สิน</span> <span className="tabular-nums text-foreground">{r.assetCount} เครื่อง</span></div>
              <div><span className="text-muted-foreground">มูลค่าสัญญา</span> <span className="tabular-nums text-foreground">{formatCurrency(r.totalValue)}</span></div>
              <div><StarRating value={r.rating} readOnly size="sm" /></div>
            </div>
            {(r.expiredCount > 0 || r.expiringCount > 0) && (
              <p className="text-2xs">
                {r.expiredCount > 0 && <span className="font-medium text-destructive">หมดอายุ {r.expiredCount} · </span>}
                {r.expiringCount > 0 && <span className="text-warm">ใกล้หมด {r.expiringCount}</span>}
              </p>
            )}
            <p className="truncate border-t border-border pt-2.5 text-2xs text-muted-foreground">
              {r.contact ? `${r.contact}${r.contactCount > 1 ? ` · +อีก ${r.contactCount - 1} คน` : ""}` : "ยังไม่มีผู้ติดต่อ"}
            </p>
          </Link>
        </Card>
      ))}
    </div>
  );
}

export function VendorListView({ vendors, stats, expiring }: {
  vendors: VendorListRow[];
  stats: { activeVendorCount: number; activeContractCount: number; expiringSoonCount: number; totalContractValue: number };
  expiring: ExpiringContract[];
}) {
  const router = useRouter();
  // ชื่อที่ต่างกันนิดเดียวมักเป็นการพิมพ์ผิด (เคยมี "รัชชานนท์" กับ "รััชชานนท์" ปนกันจริง)
  // เตือนไว้ให้เห็น จะได้กด "รวม" แทนที่จะปล่อยให้ข้อมูลกระจายสองที่
  const similarIds = findSimilarVendorNames(vendors);
  const mergeCandidates = vendors.map((v) => ({ id: v.id, name: v.name, usage: v.usage }));

  const columns: Column<VendorListRow>[] = [
    {
      key: "name", label: "รหัส / ชื่อ", fixed: true, sortable: true,
      sortValue: (r) => r.name, filterText: (r) => `${r.name} ${r.contact ?? ""} ${r.phone ?? ""}`,
      render: (r) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <VendorLogo url={r.logoUrl} size={10} />
          <div className="min-w-0">
            <p className="font-mono text-2xs text-primary">V-{r.id}</p>
            <Link
              href={`/vendors/${r.id}`}
              onClick={(e) => e.stopPropagation()}
              className="line-clamp-2 max-w-[16rem] text-sm font-semibold text-foreground hover:text-primary hover:underline"
            >
              {r.name}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className="text-2xs text-muted-foreground">
                {r.usage > 0 ? `ผูกอยู่ ${r.usage} รายการ` : "ยังไม่มีการใช้งาน"}
              </span>
              {similarIds.has(r.id) && (
                <span
                  title="มีชื่อคล้ายกันอยู่ในระบบ — อาจพิมพ์ผิด ลองใช้ปุ่ม “รวม”"
                  className="inline-flex items-center gap-1 rounded-md border border-warm/40 bg-warm/10 px-1.5 py-0.5 text-2xs font-medium text-warm"
                >
                  <AlertTriangle className="h-3 w-3" /> ชื่อคล้ายกัน
                </span>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => r.status,
      render: (r) => <VendorStatusBadge status={r.status} />,
    },
    { key: "serviceType", label: "ประเภทบริการ", sortable: true, sortValue: (r) => r.serviceType ?? "", render: (r) => <span className="line-clamp-2 min-w-[8rem] max-w-[14rem] text-sm text-muted-foreground">{r.serviceType ?? "-"}</span> },
    {
      key: "contact", label: "ผู้ติดต่อ",
      filterText: (r) => r.contact ?? "", exportValue: (r) => r.contact ?? "",
      render: (r) => (
        <div className="min-w-0">
          <p className="max-w-[12rem] truncate text-sm text-foreground">{r.contact || "-"}</p>
          {(r.phone || r.contactCount > 1) && (
            <p className="max-w-[12rem] truncate text-xs text-muted-foreground">
              {r.phone}{r.phone && r.contactCount > 1 ? " · " : ""}{r.contactCount > 1 ? `+อีก ${r.contactCount - 1} คน` : ""}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "contractCount", label: "สัญญา", sortable: true, sortValue: (r) => r.contractCount, thClassName: "text-right",
      render: (r) => (
        <div className="text-right">
          <span className="text-sm tabular-nums text-foreground">{r.contractCount}</span>
          {r.expiredCount > 0 && <p className="whitespace-nowrap text-xs font-medium text-destructive">หมดอายุ {r.expiredCount}</p>}
          {r.expiringCount > 0 && <p className="whitespace-nowrap text-xs text-warm">ใกล้หมด {r.expiringCount}</p>}
        </div>
      ),
    },
    { key: "assetCount", label: "เครื่องตามสัญญา", defaultHidden: true, sortable: true, sortValue: (r) => r.assetCount, thClassName: "text-right", render: (r) => <span className="block whitespace-nowrap text-right text-sm tabular-nums text-muted-foreground">{r.assetCount} เครื่อง</span> },
    { key: "totalValue", label: "มูลค่าสัญญา", sortable: true, sortValue: (r) => r.totalValue, thClassName: "text-right", render: (r) => <span className="block whitespace-nowrap text-right text-sm tabular-nums text-foreground">{formatCurrency(r.totalValue)}</span> },
    { key: "rating", label: "คะแนน", defaultHidden: true, sortable: true, sortValue: (r) => r.rating ?? 0, render: (r) => <StarRating value={r.rating} readOnly size="sm" /> },
    // "เครื่องตามสัญญา" กับ "คะแนน" ซ่อนโดยค่าเริ่มต้น (เปิดได้จากเมนูคอลัมน์ · ยังเห็นในมุมมองการ์ด/หน้าร้าน)
    // เดิมเปิดทั้ง 9 คอลัมน์ ที่ 1440px คอลัมน์มูลค่าสัญญาโดนตัดขอบขวาต้องเลื่อนแนวนอนดู
    {
      key: "actions", label: "จัดการ",
      render: (r) => <VendorAdminActions vendor={{ id: r.id, name: r.name, usage: r.usage }} allVendors={mergeCandidates} />,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* นับร้านที่ "มีสัญญายังไม่หมดอายุ" ไม่ใช่สถานะร้าน — เดิมชื่อ "ผู้ให้บริการที่ใช้งาน" ขัดกับชิป "ใช้งานอยู่"
            (สถานะร้าน) ข้างล่างที่นับคนละแบบ ตัวเลขไม่ตรงกันเลยดูเหมือนระบบนับผิด */}
        <StatTile label="ร้านที่มีสัญญาอยู่" value={stats.activeVendorCount.toLocaleString()} sub={`จากทั้งหมด ${vendors.length} ร้าน`} icon={Building2} accent={accents.primary} />
        <StatTile label="สัญญาที่ใช้งานอยู่" value={stats.activeContractCount.toLocaleString()} sub="ยังไม่หมดอายุ/ลบ" icon={FileSignature} accent={accents.emerald} />
        <StatTile label={`ใกล้หมดอายุ (${CONTRACT_EXPIRY_WINDOW_DAYS} วัน)`} value={stats.expiringSoonCount.toLocaleString()} sub={stats.expiringSoonCount > 0 ? "ควรต่ออายุ" : "ไม่มีรายการ"} icon={AlertTriangle} accent={accents.amber} />
        <StatTile label="มูลค่าสัญญารวม" value={formatCurrency(stats.totalContractValue)} sub="ทุกสัญญาที่ใช้งานอยู่" icon={Wallet} accent={accents.violet} />
      </div>

      {/* ย่อเหลือ 3 แถวแรก (เรียงเหลือน้อยสุดมาก่อนแล้วจาก page.tsx) + ลิงก์ไปทะเบียนสัญญาเต็ม
          พร้อมชิป "ใกล้หมดอายุ" ถูกเลือกไว้ล่วงหน้า (contracts.s=expiring ตรงกับ param ที่ DataTable
          ของ /contracts ใช้จริง — tableId="contracts" คีย์ "s" คือชิปสถานะ) — นี่เป็นที่เดียวในระบบที่
          บอกว่า "ฉบับไหน" จะหมดพร้อมวันที่เหลือ/มูลค่า ไม่ใช่แค่ตัวเลขรวมของ StatTile ด้านบน */}
      {expiring.length > 0 && (
        <Card className="rounded-xl border border-destructive/30 bg-destructive/[0.06]">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4" /> สัญญาที่ต้องต่ออายุ
            </CardTitle>
            <span className="rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-destructive">
              {expiring.length} ฉบับ
            </span>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {expiring.slice(0, 3).map((c) => (
              <Link
                key={c.id}
                href={`/contracts/${c.contractNo}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/20 bg-background/40 px-3 py-2 text-sm transition-colors hover:bg-background/70"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{c.title} <span className="font-mono text-2xs text-muted-foreground">{c.contractNo}</span></p>
                  <p className="text-2xs text-muted-foreground">{c.vendorLabel} · {formatCurrency(c.value)}</p>
                </div>
                <DaysLeftBadge days={c.daysLeft} />
              </Link>
            ))}
            {expiring.length > 3 && (
              <Link
                href="/contracts?contracts.s=expiring"
                className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-destructive/30 px-3 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/[0.08]"
              >
                ดูทั้งหมด {expiring.length} ฉบับ <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </CardContent>
        </Card>
      )}

      <DataTable
        data={vendors}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="contract-vendors"
        urlState
        exportName="contract-vendors"
        searchText={(r) => `${r.name} ${r.contact ?? ""} ${r.phone ?? ""} ${r.serviceType ?? ""}`}
        searchPlaceholder="ค้นหาชื่อผู้ให้บริการ..."
        onRowClick={(r) => router.push(`/vendors/${r.id}`)}
        // ชิปกรองรับได้สถานะเดียวต่อแถว — "มีสัญญาใกล้หมด" มาก่อนเพราะเป็นสิ่งที่ต้องรีบทำ
        // ส่วนสถานะร้าน (เลิกใช้/บัญชีดำ) สำคัญกว่า "ใช้งานอยู่" ที่เป็นค่าปกติ จึงจัดลำดับแบบนี้
        statusOf={(r) =>
          r.expiringCount > 0 ? "expiring"
          : r.status === "blacklist" ? "blacklist"
          : r.status === "inactive" ? "inactive"
          : "active"
        }
        statusFilters={[
          { key: "all", label: "ทั้งหมด", count: vendors.length },
          { key: "expiring", label: "มีสัญญาใกล้หมด", count: vendors.filter((v) => v.expiringCount > 0).length },
          ...VENDOR_STATUSES.map((s) => ({
            key: s === "active" ? "active" : s,
            label: VENDOR_STATUS_LABEL[s],
            count: vendors.filter((v) => v.status === s && !(s === "active" && v.expiringCount > 0)).length,
          })),
        ]}
        emptyText="ยังไม่มีผู้ให้บริการ"
        emptyIcon={<Store className="h-8 w-8" />}
        toolbar={<VendorQuickAddDialog />}
        // ค่าเริ่มต้นเป็นตารางทุกขนาดจอ — เดิมมี views ตัวเดียว (การ์ด) DataTable จึงเปิดมาเป็นการ์ด
        // เสมอแม้จอกว้าง (ดูคอมเมนต์ที่ data-table.tsx: views[0] ชนะเสมอถ้าไม่ระบุ defaultView)
        // มุมมองการ์ดยังอยู่ให้สลับเองบนจอแคบตามเดิม แค่ไม่ใช่ค่าเริ่มต้นอีกต่อไป
        defaultView="table"
        views={[
          {
            key: "grid", label: "การ์ด", icon: <LayoutGrid className="h-3.5 w-3.5" />,
            render: (rows: VendorListRow[]) => (
              <VendorCardGrid rows={rows} similarIds={similarIds} mergeCandidates={mergeCandidates} />
            ),
          },
        ]}
      />
    </div>
  );
}
