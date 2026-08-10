"use client";

import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate, cn } from "@/lib/utils";

export type InspectionRow = {
  id: number;
  assetId: string;
  deviceName: string | null;
  departmentName: string | null;
  inspectionDate: Date | null;
  inspectorName: string | null;
  result: string | null;
  notes: string | null;
};

export function PmInspectionsTable({
  rows, passCount, failCount,
}: {
  rows: InspectionRow[]; passCount: number; failCount: number;
}) {
  const columns: Column<InspectionRow>[] = [
    {
      key: "assetId", label: "Asset ID", fixed: true, sortable: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
      render: (r) => <a href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</a>,
    },
    {
      key: "deviceName", label: "อุปกรณ์", sortable: true, sortValue: (r) => r.deviceName ?? "", filterText: (r) => r.deviceName ?? "",
      render: (r) => <span className="text-foreground">{r.deviceName ?? "-"}</span>,
    },
    {
      key: "departmentName", label: "แผนก", sortable: true, sortValue: (r) => r.departmentName ?? "", filterText: (r) => r.departmentName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.departmentName ?? "ไม่ระบุแผนก"}</span>,
    },
    {
      key: "inspectionDate", label: "วันที่ตรวจ", sortable: true, sortValue: (r) => r.inspectionDate?.getTime() ?? 0,
      render: (r) => <span className="text-xs text-muted-foreground">{r.inspectionDate ? formatDate(r.inspectionDate.toISOString()) : "-"}</span>,
    },
    {
      key: "inspectorName", label: "ผู้ตรวจ", sortable: true, sortValue: (r) => r.inspectorName ?? "", filterText: (r) => r.inspectorName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.inspectorName ?? "-"}</span>,
    },
    {
      key: "result", label: "ผลตรวจ", sortable: true, sortValue: (r) => r.result ?? "",
      filterText: (r) => r.result ?? "",
      render: (r) => (
        <span className={cn(
          "rounded-md px-1.5 py-0.5 text-2xs font-medium",
          r.result === "ไม่ผ่าน" ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        )}>
          {r.result ?? "-"}
        </span>
      ),
    },
    {
      key: "notes", label: "หมายเหตุ", defaultHidden: true, filterText: (r) => r.notes ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.notes ?? "-"}</span>,
    },
  ];

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowKey={(r) => r.id}
      searchText={(r) => [r.assetId, r.deviceName, r.departmentName, r.inspectorName].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหา Asset ID / อุปกรณ์ / แผนก / ผู้ตรวจ…"
      statusOf={(r) => r.result ?? "unknown"}
      statusFilters={[
        { key: "ผ่าน", label: "ผ่าน", count: passCount },
        { key: "ไม่ผ่าน", label: "ไม่ผ่าน", count: failCount },
      ]}
      tableId="reports-pm-inspections"
      perPage={25}
      emptyText="ไม่มีผลตรวจในช่วงที่เลือก"
    />
  );
}
