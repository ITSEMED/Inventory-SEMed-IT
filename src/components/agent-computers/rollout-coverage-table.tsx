"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutGrid, MapPin, MonitorCheck, MonitorX, Circle } from "lucide-react";
import { DataTable, type Column, type StatusFilter, type ViewCtx } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import type { RolloutCoverageRow } from "@/lib/agent-computers-query";

const ASSET_STATUS_LABEL: Record<string, string> = { active: "ใช้งานอยู่", spare: "สำรอง", repair: "ส่งซ่อม" };

/** ป้ายสถานะ "ติดตั้งแล้ว/ยังไม่ติดตั้ง" — สีตรงข้ามกันชัดเจน (เขียว = ดี, แดง = ต้องดำเนินการ)
 *  ให้ตรงกับความหมายของสีที่ใช้ทั้งแอปอยู่แล้ว (active=เขียว, destructive=แดง) */
function InstallBadge({ installed }: { installed: boolean }) {
  return installed
    ? <Badge variant="active" className="gap-1"><MonitorCheck className="h-3 w-3" aria-hidden /> ติดตั้งแล้ว</Badge>
    : <Badge variant="destructive" className="gap-1"><MonitorX className="h-3 w-3" aria-hidden /> ยังไม่ติดตั้ง</Badge>;
}

function targetHref(r: RolloutCoverageRow): string {
  return r.installed && r.deviceId ? `/agent-computers/${r.deviceId}` : `/assets/item/${r.assetId}`;
}

function RolloutCardGrid({ rows }: { rows: RolloutCoverageRow[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {rows.map((r) => (
        <Link
          key={r.id}
          href={targetHref(r)}
          className={
            "motion-safe:hover:-translate-y-0.5 group block overflow-hidden rounded-xl border bg-card p-4 shadow-sm ring-1 ring-foreground/[0.04] transition-all hover:shadow-lg " +
            (r.installed
              ? "border-primary/25 hover:border-primary/50 hover:ring-primary/20"
              : "border-destructive/25 hover:border-destructive/50 hover:ring-destructive/20")
          }
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{r.deviceName ?? r.assetId}</p>
              <p className="font-mono text-xs font-medium text-primary">{r.assetId}</p>
            </div>
            {r.installed ? (
              <MonitorCheck className="h-8 w-8 shrink-0 text-primary/70" aria-hidden />
            ) : (
              <MonitorX className="h-8 w-8 shrink-0 text-destructive/60" aria-hidden />
            )}
          </div>

          <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
            {(r.departmentName || r.siteName) && (
              <div className="flex min-w-0 items-center gap-1.5">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{[r.departmentName, r.siteName].filter(Boolean).join(" · ")}</span>
              </div>
            )}
            {r.assignedEmployeeName && <p className="truncate">ผู้ใช้งาน: {r.assignedEmployeeName}</p>}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
            <InstallBadge installed={r.installed} />
            {r.installed ? (
              <span className="flex items-center gap-1 text-2xs text-muted-foreground">
                <Circle className={`h-2 w-2 shrink-0 fill-current ${r.online ? "text-primary" : "text-muted-foreground/50"}`} aria-hidden />
                {r.online ? "ออนไลน์" : r.lastHeartbeatAt ? formatDateTime(r.lastHeartbeatAt) : "ออฟไลน์"}
              </span>
            ) : (
              <span className="text-2xs text-muted-foreground">{ASSET_STATUS_LABEL[r.status] ?? r.status}</span>
            )}
          </div>
        </Link>
      ))}
      {rows.length === 0 && (
        <p className="col-span-full py-12 text-center text-sm text-muted-foreground">ไม่มีรายการ</p>
      )}
    </div>
  );
}

export function RolloutCoverageTable({ data }: { data: RolloutCoverageRow[] }) {
  const router = useRouter();

  const columns: Column<RolloutCoverageRow>[] = [
    { key: "installed", label: "สถานะติดตั้ง", sortable: true, sortValue: (r) => (r.installed ? 1 : 0), render: (r) => <InstallBadge installed={r.installed} /> },
    { key: "assetId", label: "รหัสทรัพย์สิน", sortable: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId, render: (r) => <span className="font-medium">{r.assetId}</span> },
    { key: "deviceName", label: "ชื่อเครื่อง", filterText: (r) => r.deviceName ?? "", render: (r) => r.deviceName ?? "-" },
    { key: "serialNo", label: "Serial", defaultHidden: true, filterText: (r) => r.serialNo ?? "", render: (r) => r.serialNo ?? "-" },
    { key: "department", label: "แผนก", filterText: (r) => r.departmentName ?? "", render: (r) => r.departmentName ?? "-" },
    { key: "site", label: "สาขา", filterText: (r) => r.siteName ?? "", render: (r) => r.siteName ?? "-" },
    { key: "assignee", label: "ผู้ใช้งาน", filterText: (r) => r.assignedEmployeeName ?? "", render: (r) => r.assignedEmployeeName ?? "-" },
    {
      key: "lastSeen",
      label: "ล่าสุด",
      sortable: true,
      sortValue: (r) => (r.lastHeartbeatAt ? new Date(r.lastHeartbeatAt).getTime() : 0),
      render: (r) => {
        if (!r.installed) return <span className="text-muted-foreground">-</span>;
        return r.online
          ? <Badge variant="active">ออนไลน์</Badge>
          : <span className="text-muted-foreground">{r.lastHeartbeatAt ? formatDateTime(r.lastHeartbeatAt) : "-"}</span>;
      },
    },
    {
      key: "status",
      label: "สถานะทรัพย์สิน",
      defaultHidden: true,
      render: (r) => <Badge variant={r.status === "active" ? "active" : "secondary"}>{ASSET_STATUS_LABEL[r.status] ?? r.status}</Badge>,
    },
  ];

  const statusFilters: StatusFilter[] = [
    { key: "all", label: "ทั้งหมด", count: data.length },
    { key: "missing", label: "ยังไม่ติดตั้ง", count: data.filter((r) => !r.installed).length },
    { key: "installed", label: "ติดตั้งแล้ว", count: data.filter((r) => r.installed).length },
  ];

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.id}
      searchText={(r) => `${r.assetId} ${r.deviceName ?? ""} ${r.serialNo ?? ""} ${r.assignedEmployeeName ?? ""}`}
      searchPlaceholder="ค้นหารหัสทรัพย์สิน/ชื่อเครื่อง/ผู้ใช้งาน…"
      statusOf={(r) => (r.installed ? "installed" : "missing")}
      statusFilters={statusFilters}
      onRowClick={(r) => router.push(targetHref(r))}
      emptyText="ยังไม่มีเครื่องคอมพิวเตอร์ในทะเบียน"
      tableId="agent-rollout-coverage"
      urlState
      exportName="agent-rollout-coverage"
      views={[
        {
          key: "grid",
          label: "การ์ด",
          icon: <LayoutGrid className="h-3.5 w-3.5" />,
          render: (rows: RolloutCoverageRow[], _ctx: ViewCtx<RolloutCoverageRow>) => <RolloutCardGrid rows={rows} />,
        },
      ]}
    />
  );
}
