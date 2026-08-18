"use client";

import { DataTable, type Column } from "@/components/ui/data-table";
import { formatCurrency } from "@/lib/utils";
import type { VendorScorecardRow } from "@/lib/utils/vendor-scorecard";

export type VendorScorecardDisplayRow = VendorScorecardRow;

/** เกณฑ์เตือน "ซ่อมซ้ำสูง" — ร้านที่เครื่องกลับมาเสียซ้ำภายใน 30 วันเกิน 25% ถือว่าน่าสงสัยว่าซ่อมแล้วไม่หายจริง */
const HIGH_RECURRENCE_THRESHOLD = 25;

export function VendorScorecardTable({ rows }: { rows: VendorScorecardDisplayRow[] }) {
  const columns: Column<VendorScorecardDisplayRow>[] = [
    {
      key: "vendorLabel", label: "ร้าน/ศูนย์ซ่อม", fixed: true, sortable: true,
      sortValue: (r) => r.vendorLabel, filterText: (r) => r.vendorLabel,
      render: (r) => <span className="text-sm font-medium text-foreground">{r.vendorLabel}</span>,
    },
    {
      key: "ticketCount", label: "จำนวนใบซ่อม", sortable: true, sortValue: (r) => r.ticketCount,
      render: (r) => <span className="text-xs tabular-nums text-foreground">{r.ticketCount.toLocaleString("th-TH")}</span>,
      thClassName: "text-right", className: "text-right",
    },
    {
      key: "totalCost", label: "ค่าซ่อมรวม", sortable: true, sortValue: (r) => r.totalCost,
      render: (r) => <span className="text-xs tabular-nums text-foreground">{formatCurrency(r.totalCost)}</span>,
      thClassName: "text-right", className: "text-right",
    },
    {
      key: "avgTurnaroundDays", label: "เวลาซ่อมเฉลี่ย", sortable: true, sortValue: (r) => r.avgTurnaroundDays ?? -1,
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.avgTurnaroundDays != null ? `${r.avgTurnaroundDays.toFixed(1)} วัน` : "-"}</span>,
      thClassName: "text-right", className: "text-right",
    },
    {
      key: "recurrenceRatePercent", label: "% ซ่อมซ้ำใน 30 วัน", sortable: true, sortValue: (r) => r.recurrenceRatePercent ?? -1,
      render: (r) => {
        if (r.recurrenceRatePercent == null) return <span className="text-xs text-muted-foreground">-</span>;
        const high = r.recurrenceRatePercent >= HIGH_RECURRENCE_THRESHOLD;
        return (
          <span className={`text-xs font-medium tabular-nums ${high ? "text-destructive" : "text-muted-foreground"}`}>
            {r.recurrenceRatePercent.toFixed(0)}%{high && " ⚠"}
          </span>
        );
      },
      thClassName: "text-right", className: "text-right",
    },
  ];

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowKey={(r) => r.vendorKey}
      tableId="vendor-scorecard"
      urlState
      exportName="vendor-scorecard"
      searchText={(r) => r.vendorLabel}
      searchPlaceholder="ค้นหาร้าน/ศูนย์ซ่อม..."
      emptyText="ไม่มีข้อมูล"
    />
  );
}
