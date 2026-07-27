"use client";

import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate } from "@/lib/utils";
import { CONTRACT_KIND_LABEL } from "@/lib/contract-kind";
import { ContractDialog, type AssetOption, type VendorOption, type SiteOption, type ContractDetail } from "./contract-dialog";

export type ContractRow = {
  id: number;
  contractNo: string;
  title: string;
  kind: ContractDetail["kind"];
  vendorLabel: string;
  siteName: string | null;
  endDate: string;
  daysLeft: number;
  autoRenew: boolean;
  assetCount: number;
  detail: ContractDetail;
};

function DaysLeftBadge({ days }: { days: number }) {
  const expired = days < 0;
  const urgent = !expired && days <= 60;
  return (
    <span className={`text-xs font-medium tabular-nums ${expired ? "text-red-500" : urgent ? "text-amber-500" : "text-muted-foreground"}`}>
      {expired ? `หมดแล้ว ${Math.abs(days)} วัน` : `เหลือ ${days} วัน`}
    </span>
  );
}

export function ContractsView({ rows, assets, vendors, sites }: {
  rows: ContractRow[]; assets: AssetOption[]; vendors: VendorOption[]; sites: SiteOption[];
}) {
  const columns: Column<ContractRow>[] = [
    {
      key: "contractNo", label: "เลขที่สัญญา", fixed: true, sortable: true,
      sortValue: (r) => r.contractNo, filterText: (r) => `${r.contractNo} ${r.title}`,
      render: (r) => (
        <div>
          <p className="font-mono text-xs text-primary">{r.contractNo}</p>
          <p className="text-xs font-medium text-foreground">{r.title}</p>
        </div>
      ),
    },
    {
      key: "kind", label: "ประเภท", sortable: true, sortValue: (r) => r.kind,
      render: (r) => <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground">{CONTRACT_KIND_LABEL[r.kind]}</span>,
    },
    { key: "vendorLabel", label: "คู่สัญญา", sortable: true, sortValue: (r) => r.vendorLabel, filterText: (r) => r.vendorLabel, render: (r) => <span className="text-xs text-foreground">{r.vendorLabel || "-"}</span> },
    { key: "siteName", label: "สาขา", sortable: true, sortValue: (r) => r.siteName ?? "", render: (r) => <span className="text-xs text-muted-foreground">{r.siteName ?? "-"}</span> },
    { key: "assetCount", label: "อุปกรณ์ผูก", sortable: true, sortValue: (r) => r.assetCount, render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.assetCount} เครื่อง</span> },
    {
      key: "endDate", label: "วันหมดสัญญา", sortable: true, sortValue: (r) => r.daysLeft,
      render: (r) => (
        <div>
          <p className="text-xs tabular-nums text-foreground">{formatDate(r.endDate)}</p>
          <DaysLeftBadge days={r.daysLeft} />
        </div>
      ),
    },
    { key: "actions", label: "", fixed: false, render: (r) => <ContractDialog assets={assets} vendors={vendors} sites={sites} contract={r.detail} triggerLabel="แก้ไข" triggerVariant="outline" /> },
  ];

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowKey={(r) => r.id}
      tableId="contracts"
      exportName="contracts"
      searchText={(r) => `${r.contractNo} ${r.title} ${r.vendorLabel}`}
      searchPlaceholder="ค้นหาเลขที่สัญญา, ชื่อ, คู่สัญญา..."
      emptyText="ยังไม่มีสัญญา"
      toolbar={<ContractDialog assets={assets} vendors={vendors} sites={sites} />}
    />
  );
}
