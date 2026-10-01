"use client";

import { resolveName } from "@/lib/user-names";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Search, HelpCircle, PackageX } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import { confirmLocationUpdate } from "@/lib/actions/stocktake";
import type { StocktakeNotFoundRow, StocktakeMismatchRow, StocktakeUnregisteredRow } from "@/lib/actions/stocktake";

export function DiscrepancyTabs({
  sessionOpen,
  nameMap = {},
  notFound,
  mismatch,
  unregistered,
}: {
  sessionOpen: boolean;
  /** อีเมลผู้สแกน → ชื่อ (ไม่ส่ง/ไม่เจอ = แสดงอีเมลเดิม) */
  nameMap?: Record<string, string>;
  notFound: StocktakeNotFoundRow[];
  mismatch: StocktakeMismatchRow[];
  unregistered: StocktakeUnregisteredRow[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  async function confirmRow(scanId: number) {
    setConfirmingId(scanId);
    const res = await confirmLocationUpdate({ scanId });
    setConfirmingId(null);
    if (!res.ok) { toast.error(res.error ?? "ปรับตำแหน่งไม่สำเร็จ"); return; }
    toast.success("ปรับตำแหน่งแล้ว");
    start(() => router.refresh());
  }

  const notFoundCols: Column<StocktakeNotFoundRow>[] = [
    { key: "assetId", label: "Asset ID", render: (r) => <Link href={`/assets/item/${r.assetIdStr}`} className="font-mono text-xs text-primary hover:underline">{r.assetIdStr}</Link> },
    { key: "device", label: "อุปกรณ์", filterText: (r) => r.deviceName ?? "", render: (r) => <span className="truncate text-xs">{r.deviceName ?? "-"}</span> },
    { key: "category", label: "หมวด", filterText: (r) => r.categoryLabel ?? "ไม่ระบุ", render: (r) => <span className="text-xs text-muted-foreground">{r.categoryLabel ?? "ไม่ระบุ"}</span> },
    { key: "site", label: "สาขา", filterText: (r) => r.siteLabel ?? "ไม่ระบุ", render: (r) => <span className="text-xs text-muted-foreground">{r.siteLabel ?? "ไม่ระบุ"}</span> },
  ];

  const mismatchCols: Column<StocktakeMismatchRow>[] = [
    { key: "assetId", label: "Asset ID", render: (r) => <Link href={`/assets/item/${r.assetIdStr}`} className="font-mono text-xs text-primary hover:underline">{r.assetIdStr}</Link> },
    { key: "prev", label: "ระบบบันทึกไว้", render: (r) => <span className="block max-w-[14rem] truncate text-xs text-muted-foreground" title={r.previousLocation ?? undefined}>{r.previousLocation || "(ว่าง)"}</span> },
    { key: "scanned", label: "เจอจริงที่", render: (r) => <span className="block max-w-[14rem] truncate text-xs font-medium text-foreground" title={r.scannedLocation}>{r.scannedLocation}</span> },
    { key: "scannedBy", label: "ผู้นับ", render: (r) => <span className="truncate text-xs text-muted-foreground">{resolveName(nameMap, r.scannedByEmail) ?? "-"}</span> },
    {
      key: "status", label: "สถานะ",
      render: (r) => r.confirmed
        ? <Badge variant="active">ปรับแล้ว</Badge>
        : (
          <Button
            size="sm"
            variant="outline"
            disabled={!sessionOpen || (pending && confirmingId === r.scanId)}
            onClick={() => confirmRow(r.scanId)}
          >
            ยืนยันย้าย
          </Button>
        ),
    },
  ];

  const unregCols: Column<StocktakeUnregisteredRow>[] = [
    { key: "code", label: "รหัสที่สแกน", render: (r) => <span className="font-mono text-xs" translate="no">{r.rawCode}</span> },
    { key: "loc", label: "เจอที่", render: (r) => <span className="block max-w-[14rem] truncate text-xs text-muted-foreground" title={r.scannedLocation}>{r.scannedLocation}</span> },
    { key: "when", label: "เมื่อ", render: (r) => <span className="text-xs text-muted-foreground">{formatDateTime(r.scannedAt)}</span> },
    { key: "scannedBy", label: "ผู้สแกน", render: (r) => <span className="truncate text-xs text-muted-foreground">{resolveName(nameMap, r.scannedByEmail) ?? "-"}</span> },
  ];

  return (
    <Tabs defaultValue="notFound">
      <TabsList>
        {/* ระหว่างรอบยังไม่ใช่ "หาไม่เจอ" — แค่ยังไม่ได้นับ เรียก "หาไม่เจอ" ได้เมื่อปิดรอบแล้วเท่านั้น */}
        <TabsTrigger value="notFound">{sessionOpen ? "ยังไม่นับ" : "หาไม่เจอ"} ({notFound.length})</TabsTrigger>
        <TabsTrigger value="mismatch">ตำแหน่งไม่ตรง ({mismatch.length})</TabsTrigger>
        <TabsTrigger value="unregistered">ไม่มีในระบบ ({unregistered.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="notFound">
        {notFound.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title="นับครบทุกเครื่องแล้ว" description="ไม่มีอุปกรณ์ที่ยังไม่ถูกนับในรอบนี้" />
        ) : (
          <DataTable data={notFound} columns={notFoundCols} getRowKey={(r) => r.assetId} searchText={(r) => `${r.assetIdStr} ${r.deviceName ?? ""} ${r.categoryLabel ?? ""} ${r.siteLabel ?? ""}`} searchPlaceholder="ค้นหา Asset ID / ชื่อ / หมวด / สาขา" exportName={sessionOpen ? "ตรวจนับ-ยังไม่นับ" : "ตรวจนับ-หาไม่เจอ"} tableId="stocktake-notfound" emptyIcon={<Search className="h-8 w-8" />} />
        )}
      </TabsContent>

      <TabsContent value="mismatch">
        {mismatch.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title="ยังไม่มีตำแหน่งที่ต่างจากระบบ" />
        ) : (
          <DataTable data={mismatch} columns={mismatchCols} getRowKey={(r) => r.scanId} searchText={(r) => `${r.assetIdStr} ${r.previousLocation ?? ""} ${r.scannedLocation}`} searchPlaceholder="ค้นหา Asset ID / ตำแหน่ง" exportName="ตรวจนับ-ตำแหน่งไม่ตรง" tableId="stocktake-mismatch" emptyIcon={<HelpCircle className="h-8 w-8" />} />
        )}
      </TabsContent>

      <TabsContent value="unregistered">
        {unregistered.length === 0 ? (
          <EmptyState icon={<CheckCircle2 className="h-8 w-8" />} title="ไม่มีรหัสที่สแกนแล้วไม่พบในระบบ" />
        ) : (
          <DataTable data={unregistered} columns={unregCols} getRowKey={(r) => r.scanId} searchText={(r) => r.rawCode} searchPlaceholder="ค้นหารหัส" exportName="ตรวจนับ-ไม่มีในระบบ" tableId="stocktake-unregistered" emptyIcon={<PackageX className="h-8 w-8" />} />
        )}
      </TabsContent>
    </Tabs>
  );
}
