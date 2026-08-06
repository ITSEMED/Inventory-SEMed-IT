"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import type { AgentChangeRow } from "@/lib/agent-computers-query";
import { CHANGE_KIND_LABEL, SEVERITY_LABEL, SEVERITY_BADGE_VARIANT } from "@/lib/agent-computers/labels";
import type { AgentChangeKind } from "@prisma/client";

export function AgentChangesTable({ data }: { data: AgentChangeRow[] }) {
  const router = useRouter();
  const [kindFilter, setKindFilter] = useState<AgentChangeKind | "all">("all");

  const kinds = useMemo(() => Array.from(new Set(data.map((d) => d.kind))).sort(), [data]);
  const filtered = kindFilter === "all" ? data : data.filter((d) => d.kind === kindFilter);

  const statusFilters: StatusFilter[] = [
    { key: "all", label: "ทั้งหมด", count: filtered.length },
    { key: "critical", label: "สำคัญ", count: filtered.filter((d) => d.severity === "critical").length },
    { key: "warning", label: "ควรตรวจสอบ", count: filtered.filter((d) => d.severity === "warning").length },
    { key: "info", label: "ทั่วไป", count: filtered.filter((d) => d.severity === "info").length },
  ];

  const columns: Column<AgentChangeRow>[] = [
    {
      key: "severity",
      label: "ระดับ",
      sortable: true,
      sortValue: (r) => (r.severity === "critical" ? 2 : r.severity === "warning" ? 1 : 0),
      render: (r) => <Badge variant={SEVERITY_BADGE_VARIANT[r.severity]}>{SEVERITY_LABEL[r.severity]}</Badge>,
    },
    {
      key: "hostname",
      label: "เครื่อง",
      sortable: true,
      sortValue: (r) => r.hostname,
      filterText: (r) => r.hostname,
      render: (r) => <span className="font-medium">{r.hostname}</span>,
    },
    { key: "kind", label: "ประเภท", filterText: (r) => CHANGE_KIND_LABEL[r.kind] ?? r.kind, render: (r) => CHANGE_KIND_LABEL[r.kind] ?? r.kind },
    { key: "detail", label: "รายละเอียด", filterText: (r) => r.detail ?? "", render: (r) => <span className="text-muted-foreground">{r.detail ?? "-"}</span> },
    {
      key: "createdAt",
      label: "เวลา",
      sortable: true,
      sortValue: (r) => new Date(r.createdAt).getTime(),
      render: (r) => formatDateTime(r.createdAt),
    },
  ];

  return (
    <DataTable
      data={filtered}
      columns={columns}
      getRowKey={(r) => r.id}
      searchText={(r) => `${r.hostname} ${CHANGE_KIND_LABEL[r.kind] ?? r.kind} ${r.detail ?? ""}`}
      searchPlaceholder="ค้นหาเครื่อง/ประเภท/รายละเอียด..."
      statusOf={(r) => r.severity}
      statusFilters={statusFilters}
      onRowClick={(r) => router.push(`/agent-computers/${r.deviceId}`)}
      emptyText="ยังไม่มีการเปลี่ยนแปลงที่บันทึกไว้"
      tableId="agent-changes"
      urlState
      toolbar={
        <select
          aria-label="กรองตามประเภทการเปลี่ยนแปลง"
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as AgentChangeKind | "all")}
          className="h-9 rounded-xl border border-border bg-card/60 px-3 text-sm text-foreground shadow-sm backdrop-blur-sm focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
        >
          <option value="all">ทุกประเภท</option>
          {kinds.map((k) => (
            <option key={k} value={k}>{CHANGE_KIND_LABEL[k] ?? k}</option>
          ))}
        </select>
      }
    />
  );
}
