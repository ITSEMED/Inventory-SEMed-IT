"use client";

import { DataTable, type Column } from "@/components/ui/data-table";
import type { MttrGroup } from "@/lib/utils/mttr";

const fmt = (v: number | null) => (v == null ? "—" : `${v.toFixed(1)} วัน`);

export function MttrTable({ rows, tableId, groupLabel }: { rows: MttrGroup[]; tableId: string; groupLabel: string }) {
  const columns: Column<MttrGroup>[] = [
    {
      key: "label", label: groupLabel, sortable: true, fixed: true,
      sortValue: (r) => r.label, filterText: (r) => r.label,
      render: (r) => <span className="min-w-0 truncate font-medium text-foreground">{r.label}</span>,
    },
    {
      key: "count", label: "ใบที่ปิดแล้ว", sortable: true,
      sortValue: (r) => r.count, exportValue: (r) => r.count,
      render: (r) => <span className="tabular-nums text-muted-foreground">{r.count}</span>,
    },
    {
      key: "median", label: "กลาง (median)", sortable: true,
      sortValue: (r) => r.median ?? 0, exportValue: (r) => r.median ?? "",
      // median ขึ้นก่อน mean โดยตั้งใจ — เป็นตัวเลขที่สะท้อน "ใบทั่วไป" ได้ตรงกว่า
      render: (r) => <span className="font-semibold tabular-nums text-foreground">{fmt(r.median)}</span>,
    },
    {
      key: "mean", label: "เฉลี่ย (mean)", sortable: true,
      sortValue: (r) => r.mean ?? 0, exportValue: (r) => r.mean ?? "",
      render: (r) => <span className="tabular-nums text-muted-foreground">{fmt(r.mean)}</span>,
    },
    {
      key: "p90", label: "ช้าสุด 10% (p90)", sortable: true,
      sortValue: (r) => r.p90 ?? 0, exportValue: (r) => r.p90 ?? "",
      render: (r) => <span className="tabular-nums text-muted-foreground">{fmt(r.p90)}</span>,
    },
  ];

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowKey={(r) => r.key}
      searchText={(r) => r.label}
      searchPlaceholder={`ค้นหา${groupLabel}...`}
      tableId={tableId}
      urlState
      exportName={`MTTR-${tableId}`}
      emptyText="ยังไม่มีใบซ่อมที่ปิดงานแล้วในช่วงนี้"
      perPage={15}
    />
  );
}
