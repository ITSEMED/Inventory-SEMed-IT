"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "@/components/ui/link";
import { PackageSearch, ShieldCheck, ShieldAlert, ShieldX, Search } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/data-table";
import { formatDate, formatCurrency, cn, daysUntil } from "@/lib/utils";
import { ASSET_STATUS_LABEL, ASSET_STATUS_BADGE_VARIANT } from "@/lib/asset-status";
import { usePolicy } from "@/components/policy-provider";

// เกณฑ์ที่เริ่มโชว์ช่องค้นหา — ร้านที่ขายของให้เยอะ (บ่อยครั้งคือร้านหลัก) กลายเป็นการ์ดยาวไล่สายตาไม่จบ
const SEARCH_THRESHOLD = 6;
// server query cap ที่ 200 (vendors/[vendorId]/page.tsx) — ตัดหน้าฝั่ง client อีกชั้นกันการ์ดยาวเกิน
const ASSETS_PAGE_SIZE = 20;

export type PurchasedAsset = {
  id: number; assetId: string; label: string; status: keyof typeof ASSET_STATUS_LABEL;
  categoryName: string; purchasePrice: number | null; dateAdded: string | null; warrantyEnd: string | null;
};


/** `soonDays` = policy.alertWindows.warranty (/settings/policies) */
function warrantyState(warrantyEnd: string | null, nowMs: number, soonDays: number): { kind: "none" | "active" | "soon" | "expired"; days: number | null } {
  if (!warrantyEnd) return { kind: "none", days: null };
  // นับเป็นวันตามปฏิทินไทย — Math.ceil ของชั่วโมงที่เหลือคลาดได้ 1 วันตามเวลาที่เปิดหน้า
  const days = daysUntil(warrantyEnd, new Date(nowMs)) ?? 0;
  if (days < 0) return { kind: "expired", days };
  if (days <= soonDays) return { kind: "soon", days };
  return { kind: "active", days };
}

/**
 * อุปกรณ์ที่ "ซื้อจากร้านนี้" (Asset.vendorId) — คนละชุดกับ "ทรัพย์สินตามสัญญา" (ContractAsset)
 * ร้านที่ขายของแต่ไม่เคยทำสัญญา MA เดิมจะไม่มีอุปกรณ์โผล่ในหน้านี้เลย ทั้งที่ขายไปหลายสิบเครื่อง
 *
 * nowMs รับเข้ามาจากฝั่ง server แทนการเรียก Date.now() ตอน render (กัน hydration mismatch — DESIGN.md ข้อ 7)
 */
export function VendorPurchasedAssetsCard({ assets, nowMs }: { assets: PurchasedAsset[]; nowMs: number }) {
  const WARRANTY_SOON_DAYS = usePolicy().alertWindows.warranty;
  const [q, setQ] = useState("");
  const expiringSoon = assets.filter((a) => warrantyState(a.warrantyEnd, nowMs, WARRANTY_SOON_DAYS).kind === "soon").length;
  const needle = q.trim().toLowerCase();
  const visible = needle
    ? assets.filter((a) => `${a.assetId} ${a.label} ${a.categoryName}`.toLowerCase().includes(needle))
    : assets;

  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(visible.length / ASSETS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedVisible = useMemo(
    () => visible.slice((safePage - 1) * ASSETS_PAGE_SIZE, safePage * ASSETS_PAGE_SIZE),
    [visible, safePage]
  );
  useEffect(() => { setPage(1); }, [q]);

  return (
    <SectionCard
      title="อุปกรณ์ที่ซื้อจากร้านนี้"
      icon={<PackageSearch className="h-4 w-4 text-muted-foreground" />}
      actions={
        <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-2xs font-semibold tabular-nums text-muted-foreground">
          {assets.length} รายการ
        </span>
      }
      contentClassName="space-y-3"
    >
      {assets.length === 0 && (
        <p className="py-4 text-center text-xs text-muted-foreground">
          ยังไม่มีอุปกรณ์ที่บันทึกว่าซื้อจากร้านนี้ — ตั้งช่อง “ผู้ขาย” ในหน้าอุปกรณ์เพื่อให้ขึ้นที่นี่
        </p>
      )}

      {expiringSoon > 0 && (
        <p className="flex items-center gap-1.5 rounded-lg border border-warm/40 bg-warm/10 px-3 py-2 text-xs text-warm">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          มี {expiringSoon} เครื่องใกล้หมดประกันภายใน {WARRANTY_SOON_DAYS} วัน
        </p>
      )}

      {assets.length > SEARCH_THRESHOLD && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ค้นหา Asset ID / ชื่ออุปกรณ์ / หมวด"
            className="h-9 pl-8 text-xs"
            aria-label="ค้นหาอุปกรณ์ที่ซื้อจากร้านนี้"
          />
        </div>
      )}

      {assets.length > 0 && visible.length === 0 && (
        <p className="py-4 text-center text-xs text-muted-foreground">ไม่พบอุปกรณ์ที่ตรงกับ “{q}”</p>
      )}

      {visible.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {pagedVisible.map((a) => {
            const w = warrantyState(a.warrantyEnd, nowMs, WARRANTY_SOON_DAYS);
            return (
              <Link
                key={a.id}
                href={`/assets/item/${a.assetId}`}
                className="group rounded-xl border border-border bg-card/60 p-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-2xs text-primary">{a.assetId}</p>
                    <p className="truncate text-xs font-medium text-foreground">{a.label || a.categoryName}</p>
                    <p className="mt-0.5 truncate text-2xs text-muted-foreground">{a.categoryName}</p>
                  </div>
                  <Badge variant={ASSET_STATUS_BADGE_VARIANT[a.status]} className="shrink-0">{ASSET_STATUS_LABEL[a.status]}</Badge>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-2xs">
                  <WarrantyChip state={w} warrantyEnd={a.warrantyEnd} />
                  {a.purchasePrice != null && (
                    <span className="tabular-nums text-muted-foreground">{formatCurrency(a.purchasePrice)}</span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {visible.length > ASSETS_PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-2xs text-muted-foreground">
            แสดง {(safePage - 1) * ASSETS_PAGE_SIZE + 1}–{Math.min(safePage * ASSETS_PAGE_SIZE, visible.length)} จาก {visible.length} รายการ
          </span>
          <Pagination page={safePage} totalPages={totalPages} onPage={setPage} />
        </div>
      )}
    </SectionCard>
  );
}

function WarrantyChip({ state, warrantyEnd }: { state: ReturnType<typeof warrantyState>; warrantyEnd: string | null }) {
  if (state.kind === "none") return <span className="text-muted-foreground">ไม่ระบุประกัน</span>;
  const Icon = state.kind === "expired" ? ShieldX : state.kind === "soon" ? ShieldAlert : ShieldCheck;
  // สื่อสถานะด้วยไอคอน + ข้อความเสมอ ไม่พึ่งสีอย่างเดียว (DESIGN.md ข้อ 4)
  const text =
    state.kind === "expired" ? `หมดประกันแล้ว ${Math.abs(state.days!)} วัน`
    : state.kind === "soon" ? `ประกันเหลือ ${state.days} วัน`
    : `ประกันถึง ${formatDate(warrantyEnd)}`;
  return (
    <span className={cn(
      "inline-flex min-w-0 items-center gap-1",
      state.kind === "expired" ? "text-destructive" : state.kind === "soon" ? "text-warm" : "text-muted-foreground",
    )}>
      <Icon className="h-3 w-3 shrink-0" />
      <span className="min-w-0 truncate">{text}</span>
    </span>
  );
}
