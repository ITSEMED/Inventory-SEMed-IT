"use client";

import { NxOpsTable, type OpsCol } from "@/components/reports/nx-ops-table";
import type { MttrGroup } from "@/lib/utils/mttr";

const fmt = (v: number | null) => (v == null ? "—" : `${v.toFixed(1)} วัน`);

export function MttrTable({ rows, tableId, groupLabel }: { rows: MttrGroup[]; tableId: string; groupLabel: string }) {
  const columns: OpsCol<MttrGroup>[] = [
    {
      key: "label", label: groupLabel, fixed: true,
      sortValue: (r) => r.label, filterText: (r) => r.label,
      render: (r) => <b>{r.label}</b>,
    },
    {
      key: "count", label: "ใบที่ปิดแล้ว", cls: "r",
      sortValue: (r) => r.count, exportValue: (r) => r.count,
      render: (r) => <span className="nxrt-muted">{r.count}</span>,
    },
    {
      key: "median", label: "กลาง (median)", cls: "r",
      sortValue: (r) => r.median ?? 0, exportValue: (r) => r.median ?? "",
      // median ขึ้นก่อน mean โดยตั้งใจ — เป็นตัวเลขที่สะท้อน "ใบทั่วไป" ได้ตรงกว่า
      render: (r) => <b>{fmt(r.median)}</b>,
    },
    {
      key: "mean", label: "เฉลี่ย (mean)", cls: "r",
      sortValue: (r) => r.mean ?? 0, exportValue: (r) => r.mean ?? "",
      render: (r) => <span className="nxrt-muted">{fmt(r.mean)}</span>,
    },
    {
      key: "p90", label: "ช้าสุด 10% (p90)", cls: "r",
      sortValue: (r) => r.p90 ?? 0, exportValue: (r) => r.p90 ?? "",
      render: (r) => <span className="nxrt-muted">{fmt(r.p90)}</span>,
    },
  ];

  return (
    <NxOpsTable
      rows={rows}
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
