"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import type { RolloutCoverageRow } from "@/lib/agent-computers-query";

const STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", repair: "ส่งซ่อม" };

export function RolloutCoverageTable({ data }: { data: RolloutCoverageRow[] }) {
  const router = useRouter();

  const columns: Column<RolloutCoverageRow>[] = [
    { key: "assetId", label: "รหัสทรัพย์สิน", sortable: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId, render: (r) => <span className="font-medium">{r.assetId}</span> },
    { key: "deviceName", label: "ชื่อเครื่อง", filterText: (r) => r.deviceName ?? "", render: (r) => r.deviceName ?? "-" },
    { key: "serialNo", label: "Serial", defaultHidden: true, filterText: (r) => r.serialNo ?? "", render: (r) => r.serialNo ?? "-" },
    { key: "department", label: "แผนก", filterText: (r) => r.departmentName ?? "", render: (r) => r.departmentName ?? "-" },
    { key: "site", label: "สาขา", filterText: (r) => r.siteName ?? "", render: (r) => r.siteName ?? "-" },
    { key: "assignee", label: "ผู้ใช้งาน", filterText: (r) => r.assignedEmployeeName ?? "", render: (r) => r.assignedEmployeeName ?? "-" },
    {
      key: "status",
      label: "สถานะ",
      render: (r) => <Badge variant={r.status === "active" ? "active" : "secondary"}>{STATUS_LABEL[r.status] ?? r.status}</Badge>,
    },
  ];

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.id}
      searchText={(r) => `${r.assetId} ${r.deviceName ?? ""} ${r.serialNo ?? ""} ${r.assignedEmployeeName ?? ""}`}
      searchPlaceholder="ค้นหารหัสทรัพย์สิน/ชื่อเครื่อง/ผู้ใช้งาน..."
      onRowClick={(r) => router.push(`/assets/item/${r.assetId}`)}
      emptyText="ทุกเครื่องคอมพิวเตอร์ในระบบลง agent ครบแล้ว"
      tableId="agent-rollout-coverage"
      urlState
      exportName="agent-rollout-coverage"
    />
  );
}
