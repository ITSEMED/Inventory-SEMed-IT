"use client";

import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDateTime } from "@/lib/utils";

export type LogRow = {
  id: number;
  entity: string;
  entityId: number | null;
  entityRef: string | null;
  action: "create" | "update" | "delete";
  summary: string | null;
  byEmail: string | null;
  createdAt: string;
};

const ACTION: Record<string, { label: string; cls: string }> = {
  create: { label: "เพิ่ม", cls: "bg-emerald-500/15 text-emerald-500" },
  update: { label: "แก้ไข", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  delete: { label: "ลบ", cls: "bg-red-500/15 text-red-500" },
};

const ENTITY: Record<string, string> = {
  asset: "อุปกรณ์", stock_item: "คลังวัสดุ", stock: "คลังวัสดุ", repair: "งานซ่อม",
  user: "ผู้ใช้งาน", employee: "พนักงาน", department: "แผนก", site: "สาขา",
  software: "ซอฟต์แวร์", vendor: "ผู้ขาย", movement: "การเคลื่อนไหว",
};
const entityLabel = (e: string) => ENTITY[e] ?? e;

export function LogsView({ logs }: { logs: LogRow[] }) {
  const columns: Column<LogRow>[] = [
    {
      key: "createdAt", label: "เวลา", sortable: true, fixed: true,
      sortValue: (r) => new Date(r.createdAt).getTime(),
      exportValue: (r) => formatDateTime(r.createdAt),
      render: (r) => <span className="whitespace-nowrap text-[11px] text-muted-foreground">{formatDateTime(r.createdAt)}</span>,
    },
    {
      key: "action", label: "การกระทำ", filterText: (r) => ACTION[r.action]?.label ?? r.action,
      render: (r) => <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${ACTION[r.action]?.cls ?? "bg-muted text-muted-foreground"}`}>{ACTION[r.action]?.label ?? r.action}</span>,
    },
    {
      key: "entity", label: "ประเภท", filterText: (r) => entityLabel(r.entity),
      render: (r) => <span className="text-xs text-foreground">{entityLabel(r.entity)}</span>,
    },
    {
      key: "summary", label: "รายละเอียด", filterText: (r) => r.summary ?? "",
      render: (r) => <span className="text-xs text-foreground">{r.summary ?? "-"}</span>,
    },
    {
      key: "entityRef", label: "อ้างอิง", filterText: (r) => r.entityRef ?? "",
      render: (r) => <span className="font-mono text-[11px] text-primary">{r.entityRef ?? "-"}</span>,
    },
    {
      key: "byEmail", label: "ผู้ใช้", sortable: true, sortValue: (r) => r.byEmail ?? "", filterText: (r) => r.byEmail ?? "",
      render: (r) => <span className="text-[11px] text-muted-foreground">{r.byEmail ?? "ระบบ"}</span>,
    },
  ];

  const counts = (a: string) => logs.filter((l) => l.action === a).length;
  const statusFilters = [
    { key: "all", label: "ทั้งหมด", count: logs.length },
    { key: "create", label: "เพิ่ม", count: counts("create") },
    { key: "update", label: "แก้ไข", count: counts("update") },
    { key: "delete", label: "ลบ", count: counts("delete") },
  ];

  return (
    <DataTable
      data={logs}
      columns={columns}
      getRowKey={(r) => r.id}
      tableId="audit-logs"
      exportName="audit-logs"
      searchText={(r) => [r.summary, r.entityRef, r.byEmail, entityLabel(r.entity)].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหารายละเอียด, อ้างอิง, ผู้ใช้..."
      statusOf={(r) => r.action}
      statusFilters={statusFilters}
      perPage={30}
      emptyText="ยังไม่มีบันทึกการใช้งาน"
    />
  );
}
