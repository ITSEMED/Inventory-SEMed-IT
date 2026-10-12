"use client";

import { NxOpsTable, type OpsCol } from "@/components/reports/nx-ops-table";
import { formatCurrency } from "@/lib/utils";
import type { VendorScorecardRow } from "@/lib/utils/vendor-scorecard";

export type VendorScorecardDisplayRow = VendorScorecardRow;

/** เกณฑ์เตือน "ซ่อมซ้ำสูง" — ร้านที่เครื่องกลับมาเสียซ้ำภายใน 30 วันเกิน 25% ถือว่าน่าสงสัยว่าซ่อมแล้วไม่หายจริง */
const HIGH_RECURRENCE_THRESHOLD = 25;

export function VendorScorecardTable({ rows }: { rows: VendorScorecardDisplayRow[] }) {
  const columns: OpsCol<VendorScorecardDisplayRow>[] = [
    {
      key: "vendorLabel", label: "ร้าน/ศูนย์ซ่อม", fixed: true,
      sortValue: (r) => r.vendorLabel, filterText: (r) => r.vendorLabel,
      render: (r) => <b>{r.vendorLabel}</b>,
    },
    {
      key: "ticketCount", label: "จำนวนใบซ่อม", cls: "r", sortValue: (r) => r.ticketCount,
      render: (r) => r.ticketCount.toLocaleString("th-TH"),
    },
    {
      key: "totalCost", label: "ค่าซ่อมรวม", cls: "r", sortValue: (r) => r.totalCost,
      render: (r) => formatCurrency(r.totalCost),
    },
    {
      key: "avgTurnaroundDays", label: "เวลาซ่อมเฉลี่ย", cls: "r", sortValue: (r) => r.avgTurnaroundDays ?? -1,
      isNil: (r) => r.avgTurnaroundDays == null,
      render: (r) => <span className="nxrt-muted">{r.avgTurnaroundDays != null ? `${r.avgTurnaroundDays.toFixed(1)} วัน` : "-"}</span>,
    },
    {
      key: "recurrenceRatePercent", label: "% ซ่อมซ้ำใน 30 วัน", cls: "r", sortValue: (r) => r.recurrenceRatePercent ?? -1,
      isNil: (r) => r.recurrenceRatePercent == null,
      render: (r) => {
        if (r.recurrenceRatePercent == null) return <span className="nxrt-muted">-</span>;
        const high = r.recurrenceRatePercent >= HIGH_RECURRENCE_THRESHOLD;
        return (
          <span className={high ? "nxrt-crit" : "nxrt-muted"} title={high ? `ซ่อมซ้ำสูง (ตั้งแต่ ${HIGH_RECURRENCE_THRESHOLD}% ขึ้นไป)` : undefined}>
            {r.recurrenceRatePercent.toFixed(0)}%{high && " ⚠"}
          </span>
        );
      },
    },
  ];

  return (
    <NxOpsTable
      rows={rows}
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
