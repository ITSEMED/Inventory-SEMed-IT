"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import type { AgentDeviceRow } from "@/lib/agent-computers-query";

export function AgentDeviceListTable({ data }: { data: AgentDeviceRow[] }) {
  const router = useRouter();

  const columns: Column<AgentDeviceRow>[] = [
    { key: "hostname", label: "ชื่อเครื่อง", sortable: true, sortValue: (r) => r.hostname, filterText: (r) => r.hostname, render: (r) => <span className="font-medium">{r.hostname}</span> },
    { key: "model", label: "รุ่นเครื่อง", defaultHidden: true, filterText: (r) => `${r.manufacturer ?? ""} ${r.model ?? ""}`, render: (r) => <span className="text-muted-foreground">{r.manufacturer ?? "-"} {r.model ?? ""}</span> },
    { key: "ip", label: "IP", filterText: (r) => r.ipAddress ?? "", render: (r) => r.ipAddress ?? "-" },
    {
      key: "online",
      label: "สถานะ",
      sortable: true,
      sortValue: (r) => (r.online ? 1 : 0),
      render: (r) => (r.online ? <Badge variant="active">ออนไลน์</Badge> : <Badge variant="retired">ออฟไลน์</Badge>),
    },
    {
      key: "os",
      label: "OS",
      filterText: (r) => `${r.osName ?? ""} ${r.osRelease ?? ""}`,
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <span>{r.osName ?? "-"}{r.osRelease ? ` (${r.osRelease})` : ""}</span>
          {r.osGenuine === true && <Badge variant="active">แท้</Badge>}
          {r.osGenuine === false && <Badge variant="destructive">ไม่แท้</Badge>}
        </div>
      ),
    },
    {
      key: "office",
      label: "Office",
      defaultHidden: true,
      render: (r) => {
        if (r.officeGenuine === true) return <Badge variant="active">แท้</Badge>;
        if (r.officeGenuine === false) return <Badge variant="destructive">ไม่แท้</Badge>;
        return <span className="text-muted-foreground">-</span>;
      },
    },
    {
      key: "edr",
      label: "EDR",
      render: (r) => (r.edrInstalled ? <Badge variant="active">ติดตั้งแล้ว</Badge> : <Badge variant="destructive">ไม่มี</Badge>),
    },
    {
      key: "patch",
      label: "แพตช์",
      sortable: true,
      sortValue: (r) => (r.lastPatchAt ? new Date(r.lastPatchAt).getTime() : 0),
      render: (r) => (r.stalePatch ? <Badge variant="destructive">ค้างแพตช์</Badge> : <span className="text-muted-foreground">{r.lastPatchAt ? formatDateTime(r.lastPatchAt) : "-"}</span>),
    },
    {
      key: "flags",
      label: "ข้อควรระวัง",
      sortable: true,
      sortValue: (r) => r.flagCount,
      render: (r) => (r.flagCount > 0 ? <Badge variant="destructive">{r.flagCount} รายการ</Badge> : <Badge variant="secondary">-</Badge>),
    },
    { key: "lastHeartbeat", label: "Heartbeat ล่าสุด", sortable: true, sortValue: (r) => (r.lastHeartbeatAt ? new Date(r.lastHeartbeatAt).getTime() : 0), render: (r) => (r.lastHeartbeatAt ? formatDateTime(r.lastHeartbeatAt) : "-") },
    { key: "lastFullScan", label: "สแกนล่าสุด", defaultHidden: true, sortable: true, sortValue: (r) => (r.lastFullScanAt ? new Date(r.lastFullScanAt).getTime() : 0), render: (r) => (r.lastFullScanAt ? formatDateTime(r.lastFullScanAt) : "-") },
    {
      key: "agentVersion",
      label: "Agent",
      defaultHidden: true,
      filterText: (r) => r.agentVersion ?? "",
      render: (r) => (r.agentOutdated ? <Badge variant="repair">{r.agentVersion} (เก่า)</Badge> : <span className="text-muted-foreground">{r.agentVersion ?? "-"}</span>),
    },
  ];

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.id}
      searchText={(r) => `${r.hostname} ${r.ipAddress ?? ""} ${r.osName ?? ""}`}
      searchPlaceholder="ค้นหาชื่อเครื่อง/IP/OS..."
      onRowClick={(r) => router.push(`/agent-computers/${r.id}`)}
      emptyText="ยังไม่มีเครื่องรายงานเข้ามา — ดาวน์โหลด Agent Installer แล้วติดตั้งที่เครื่องเป้าหมาย"
      tableId="agent-computers"
      urlState
      exportName="agent-computers"
    />
  );
}
