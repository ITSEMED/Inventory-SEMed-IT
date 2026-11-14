"use client";

import Link from "@/components/ui/link";
import { NxOpsTable, type OpsCol } from "@/components/reports/nx-ops-table";
import { Tag } from "@/components/settings/nx-data-parts";
import { formatDate } from "@/lib/utils";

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
  const columns: OpsCol<InspectionRow>[] = [
    {
      key: "assetId", label: "Asset ID", fixed: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
      render: (r) => <Link href={`/assets/item/${r.assetId}`} className="nxrt-mono">{r.assetId}</Link>,
    },
    {
      key: "deviceName", label: "อุปกรณ์", sortValue: (r) => r.deviceName ?? "", filterText: (r) => r.deviceName ?? "",
      isNil: (r) => !r.deviceName,
      render: (r) => r.deviceName ?? "-",
    },
    {
      key: "departmentName", label: "แผนก", sortValue: (r) => r.departmentName ?? "", filterText: (r) => r.departmentName ?? "",
      render: (r) => <span className="nxrt-muted">{r.departmentName ?? "ไม่ระบุแผนก"}</span>,
    },
    {
      key: "inspectionDate", label: "วันที่ตรวจ", cls: "nw", sortValue: (r) => r.inspectionDate?.getTime() ?? 0,
      isNil: (r) => !r.inspectionDate,
      render: (r) => <span className="nxrt-muted">{r.inspectionDate ? formatDate(r.inspectionDate.toISOString()) : "-"}</span>,
    },
    {
      key: "inspectorName", label: "ผู้ตรวจ", sortValue: (r) => r.inspectorName ?? "", filterText: (r) => r.inspectorName ?? "",
      isNil: (r) => !r.inspectorName,
      render: (r) => <span className="nxrt-muted">{r.inspectorName ?? "-"}</span>,
    },
    {
      key: "result", label: "ผลตรวจ", sortValue: (r) => r.result ?? "",
      filterText: (r) => r.result ?? "",
      render: (r) => <Tag tone={r.result === "ไม่ผ่าน" ? "bad" : r.result === "ผ่าน" ? "ok" : undefined}>{r.result ?? "-"}</Tag>,
    },
    {
      key: "notes", label: "หมายเหตุ", defaultHidden: true, filterText: (r) => r.notes ?? "",
      isNil: (r) => !r.notes,
      render: (r) => <span className="nxrt-muted">{r.notes ?? "-"}</span>,
    },
  ];

  return (
    <NxOpsTable
      rows={rows}
      columns={columns}
      getRowKey={(r) => r.id}
      searchText={(r) => [r.assetId, r.deviceName, r.departmentName, r.inspectorName].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหา Asset ID / อุปกรณ์ / แผนก / ผู้ตรวจ…"
      statusOf={(r) => r.result ?? "unknown"}
      statusLabel="กรองตามผลตรวจ"
      statusChips={[
        { key: "ผ่าน", label: "ผ่าน", count: passCount },
        { key: "ไม่ผ่าน", label: "ไม่ผ่าน", count: failCount, tone: "crit" },
      ]}
      tableId="reports-pm-inspections"
      perPage={25}
      emptyText="ไม่มีผลตรวจในช่วงที่เลือก"
    />
  );
}
