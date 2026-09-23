"use client";

import { useRouter } from "next/navigation";
import { FileSignature, Wallet, AlertTriangle, Building2 } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatCurrency } from "@/lib/utils";
import { CONTRACT_EXPIRY_WINDOW_DAYS } from "@/lib/utils/alert-throttle";
import { CONTRACT_KIND_LABEL, type ContractKind } from "@/lib/contract-kind";
import { ContractDialog, type AssetOption, type VendorOption, type SiteOption } from "@/components/contracts/contract-dialog";
import { ContractFacts, ContractStatusBadge, DaysLeftText, type ContractFactsData } from "@/components/contracts/contract-facts";

const accents = STAT_TILE_ACCENTS;

export type ContractListRow = {
  id: number; contractNo: string; title: string; kind: ContractKind;
  value: number | null; billingCycle: string | null;
  startDate: string; endDate: string; autoRenew: boolean;
  vendorId: number | null; vendorLabel: string | null;
  siteId: number | null; siteLabel: string | null;
  slaTerms: string | null;
  contactName: string | null; contactPhone: string | null; contactEmail: string | null; contactNote: string | null;
  notes: string | null;
  assetIds: number[]; assetCount: number;
  attachmentCount: number;
  daysLeft: number;
};

function toFacts(r: ContractListRow): ContractFactsData {
  return {
    contractNo: r.contractNo, title: r.title, kind: r.kind,
    vendorId: r.vendorId, vendorLabel: r.vendorLabel,
    siteLabel: r.siteLabel,
    slaTerms: r.slaTerms,
    contactName: r.contactName, contactPhone: r.contactPhone, contactEmail: r.contactEmail, contactNote: r.contactNote,
    value: r.value, billingCycle: r.billingCycle,
    startDate: r.startDate, endDate: r.endDate, autoRenew: r.autoRenew,
    notes: r.notes,
    assetCount: r.assetCount, attachmentCount: r.attachmentCount,
    daysLeft: r.daysLeft,
  };
}

export function ContractsListView({ rows, stats, vendorOptions, assetOptions, sites }: {
  rows: ContractListRow[];
  stats: { activeCount: number; expiringCount: number; totalValue: number; total: number };
  vendorOptions: VendorOption[];
  assetOptions: AssetOption[];
  sites: SiteOption[];
}) {
  const router = useRouter();

  const columns: Column<ContractListRow>[] = [
    {
      key: "contractNo", label: "เลขที่", fixed: true, sortable: true,
      sortValue: (r) => r.contractNo, filterText: (r) => r.contractNo,
      render: (r) => <span className="whitespace-nowrap font-mono text-xs text-primary">{r.contractNo}</span>,
    },
    {
      key: "title", label: "ชื่อสัญญา", sortable: true, sortValue: (r) => r.title, filterText: (r) => r.title,
      render: (r) => <span className="line-clamp-2 min-w-[12rem] max-w-[22rem] text-sm text-foreground">{r.title}</span>,
    },
    {
      key: "vendorLabel", label: "ผู้ให้บริการ", sortable: true,
      sortValue: (r) => r.vendorLabel ?? "", filterText: (r) => r.vendorLabel ?? "",
      render: (r) => <span className="line-clamp-2 min-w-[9rem] max-w-[16rem] text-sm text-foreground">{r.vendorLabel ?? <span className="text-warm">ไม่ระบุผู้ขาย</span>}</span>,
    },
    {
      key: "endDate", label: "ช่วงวันที่", sortable: true, sortValue: (r) => r.endDate,
      render: (r) => (
        <div className="whitespace-nowrap">
          <p className="text-sm tabular-nums text-foreground">{formatDate(r.startDate)} – {formatDate(r.endDate)}</p>
          <DaysLeftText daysLeft={r.daysLeft} />
        </div>
      ),
    },
    {
      key: "value", label: "มูลค่า", sortable: true, sortValue: (r) => r.value ?? 0,
      thClassName: "text-right",
      render: (r) => <span className="block whitespace-nowrap text-right text-sm tabular-nums text-foreground">{formatCurrency(r.value)}</span>,
    },
    {
      key: "status", label: "สถานะ",
      render: (r) => (
        r.vendorId == null
          ? <Badge variant="duplicate" className="whitespace-nowrap">ยังไม่ผูกผู้ขาย</Badge>
          : <ContractStatusBadge daysLeft={r.daysLeft} />
      ),
    },
    // 6 คอลัมน์ที่เหลือซ่อนโดยค่าเริ่มต้น (defaultHidden) — เปิดดูได้จากเมนู "คอลัมน์" แต่ปรากฏครบเสมอ
    // ในแถวกาง/หน้าเต็ม ที่ 1024px เนื้อหาเหลือ ~680px ให้ทั้ง 12 คอลัมน์แสดงพร้อมกันจะเลื่อนแนวนอนตลอดเวลา
    { key: "kind", label: "ประเภท", defaultHidden: true, sortable: true, sortValue: (r) => r.kind, filterText: (r) => CONTRACT_KIND_LABEL[r.kind], render: (r) => <span className="text-xs text-muted-foreground">{CONTRACT_KIND_LABEL[r.kind]}</span> },
    { key: "siteLabel", label: "สาขา", defaultHidden: true, sortable: true, sortValue: (r) => r.siteLabel ?? "", filterText: (r) => r.siteLabel ?? "", render: (r) => <span className="text-xs text-muted-foreground">{r.siteLabel ?? "ทุกสาขา"}</span> },
    { key: "billingCycle", label: "รอบบิล", defaultHidden: true, render: (r) => <span className="text-xs text-muted-foreground">{r.billingCycle ?? "-"}</span> },
    { key: "autoRenew", label: "ต่ออายุอัตโนมัติ", defaultHidden: true, render: (r) => <span className="text-xs text-muted-foreground">{r.autoRenew ? "ใช่" : "ไม่"}</span> },
    { key: "assetCount", label: "เครื่องที่คุ้มครอง", defaultHidden: true, sortable: true, sortValue: (r) => r.assetCount, render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.assetCount} เครื่อง</span> },
    { key: "attachmentCount", label: "ไฟล์แนบ", defaultHidden: true, sortable: true, sortValue: (r) => r.attachmentCount, render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.attachmentCount} ไฟล์</span> },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="สัญญาทั้งหมด" value={stats.total.toLocaleString()} sub="ทุกฉบับที่ยังไม่ถูกลบ" icon={FileSignature} accent={accents.primary} />
        <StatTile label="ใช้งานอยู่" value={stats.activeCount.toLocaleString()} sub="ยังไม่หมดอายุ" icon={Building2} accent={accents.emerald} />
        <StatTile label={`ใกล้หมดอายุ (${CONTRACT_EXPIRY_WINDOW_DAYS} วัน)`} value={stats.expiringCount.toLocaleString()} sub={stats.expiringCount > 0 ? "ควรต่ออายุ" : "ไม่มีรายการ"} icon={AlertTriangle} accent={accents.amber} />
        <StatTile label="มูลค่ารวม" value={formatCurrency(stats.totalValue)} sub="ทุกสัญญาที่ใช้งานอยู่" icon={Wallet} accent={accents.violet} />
      </div>

      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => r.id}
        tableId="contracts"
        urlState
        exportName="contracts"
        searchText={(r) => `${r.contractNo} ${r.title} ${r.vendorLabel ?? ""} ${r.slaTerms ?? ""}`}
        searchPlaceholder="ค้นหาเลขที่/ชื่อสัญญา/ผู้ให้บริการ..."
        onRowClick={(r) => router.push(`/contracts/${r.contractNo}`)}
        expandedContent={(r) => <ContractFacts contract={toFacts(r)} variant="compact" />}
        statusOf={(r) =>
          r.vendorId == null ? "unassigned"
          : r.daysLeft < 0 ? "expired"
          : r.daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS ? "expiring"
          : "active"
        }
        statusFilters={[
          { key: "all", label: "ทั้งหมด", count: rows.length },
          { key: "unassigned", label: "ยังไม่ผูกผู้ขาย", count: rows.filter((r) => r.vendorId == null).length },
          { key: "expiring", label: "ใกล้หมดอายุ", count: rows.filter((r) => r.vendorId != null && r.daysLeft >= 0 && r.daysLeft <= CONTRACT_EXPIRY_WINDOW_DAYS).length },
          { key: "expired", label: "หมดแล้ว", count: rows.filter((r) => r.vendorId != null && r.daysLeft < 0).length },
          { key: "active", label: "ใช้งานปกติ", count: rows.filter((r) => r.vendorId != null && r.daysLeft > CONTRACT_EXPIRY_WINDOW_DAYS).length },
        ]}
        emptyText={rows.length === 0 ? "ยังไม่มีสัญญาในระบบ — เริ่มบันทึกฉบับแรกได้เลย" : "ไม่พบสัญญาที่ตรงกับตัวกรอง"}
        emptyIcon={<FileSignature className="h-8 w-8" />}
        toolbar={<ContractDialog assets={assetOptions} vendors={vendorOptions} sites={sites} triggerLabel="เพิ่มสัญญา" />}
      />
    </div>
  );
}
