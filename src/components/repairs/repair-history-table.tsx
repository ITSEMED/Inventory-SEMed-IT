"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate, formatCurrency } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT, REPAIR_TYPE_BADGE_CLASS } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import type { RepairType } from "@prisma/client";

export type RepairHistoryRow = {
  key: string;
  no: string;
  href: string;
  date: Date;
  assetId: string;
  assetLabel: string;
  assignedUser: string | null;
  /** ชนิดงาน — RepairType (ภายใน/ส่งซ่อมนอก/เคลม) หรือ "visit" (ช่างเข้าหน้างาน on-site) */
  kind: RepairType | "visit";
  detail: string | null;
  vendorName: string | null;
  cost: number | null;
  status: string;
  createdByEmail: string | null;
  createdByName: string | null;
};

const KIND_LABEL: Record<string, string> = { ...REPAIR_TYPE_LABEL_SHORT, visit: "ช่างเข้าหน้างาน" };
const KIND_BADGE: Record<string, string> = { ...REPAIR_TYPE_BADGE_CLASS, visit: "border-violet-500/30 bg-violet-500/15 text-violet-500" };

// แถวในตารางนี้ผสมทั้ง RepairTicket.status (RepairStatus) และ MaintenanceVisit.status (MaintenanceStatus)
// เข้าคอลัมน์เดียว — ยึดป้ายจาก REPAIR_STATUS_LABEL (แหล่งเดียวกับทั้งระบบ) แล้วเติม "completed" ของ visit เพิ่ม
const STATUS_LABEL: Record<string, string> = { ...REPAIR_STATUS_LABEL, completed: "เสร็จสิ้น" };

export function RepairHistoryTable({ data }: { data: RepairHistoryRow[] }) {
  const columns: Column<RepairHistoryRow>[] = [
    {
      key: "no", label: "เลขที่ใบ", fixed: true, sortable: true, sortValue: (r) => r.no, filterText: (r) => r.no,
      render: (r) => <Link href={r.href} className="font-mono text-xs font-medium text-primary hover:underline">{r.no}</Link>,
    },
    {
      key: "date", label: "วันที่", sortable: true, sortValue: (r) => r.date.getTime(), filterText: (r) => formatDate(r.date),
      render: (r) => <span className="text-xs text-muted-foreground">{formatDate(r.date)}</span>,
    },
    {
      key: "asset", label: "อุปกรณ์ / ผู้ใช้", sortable: true, sortValue: (r) => r.assetLabel,
      filterText: (r) => [r.assetId, r.assetLabel, r.assignedUser].filter(Boolean).join(" "),
      render: (r) => (
        <div className="min-w-0">
          <Link href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</Link>
          <p className="max-w-[180px] truncate text-xs text-muted-foreground">{r.assetLabel}{r.assignedUser ? ` · ${r.assignedUser}` : ""}</p>
        </div>
      ),
    },
    {
      key: "kind", label: "ชนิดงาน", sortable: true, sortValue: (r) => KIND_LABEL[r.kind] ?? r.kind, filterText: (r) => KIND_LABEL[r.kind] ?? r.kind,
      render: (r) => <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${KIND_BADGE[r.kind] ?? ""}`}>{KIND_LABEL[r.kind] ?? r.kind}</span>,
    },
    {
      key: "detail", label: "อาการ / สรุปงาน", filterText: (r) => r.detail ?? "",
      render: (r) => <span className="block max-w-[220px] truncate text-xs text-muted-foreground">{r.detail ?? "-"}</span>,
    },
    {
      key: "vendorName", label: "ร้าน/ผู้ดำเนินการ", sortable: true, sortValue: (r) => r.vendorName ?? "", filterText: (r) => r.vendorName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.vendorName ?? "-"}</span>,
    },
    {
      key: "cost", label: "ค่าใช้จ่าย", sortable: true, sortValue: (r) => r.cost ?? 0, filterText: (r) => (r.cost != null && r.cost > 0 ? formatCurrency(r.cost) : ""),
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.cost != null && r.cost > 0 ? formatCurrency(r.cost) : "-"}</span>,
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => STATUS_LABEL[r.status] ?? r.status, filterText: (r) => STATUS_LABEL[r.status] ?? r.status,
      render: (r) => <span className="text-xs text-foreground">{STATUS_LABEL[r.status] ?? r.status}</span>,
    },
    {
      key: "createdBy", label: "ผู้สร้างรายการ", sortable: true,
      sortValue: (r) => r.createdByName ?? "", filterText: (r) => r.createdByName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground" title={r.createdByEmail ?? undefined}>{r.createdByName ?? "-"}</span>,
    },
  ];

  const router = useRouter();
  const isActive = (r: RepairHistoryRow) => r.status === "open" || r.status === "in_progress";

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.key}
      tableId="repair-history"
      urlState
      exportName="repair-history"
      searchText={(r) => [r.no, r.assetId, r.assetLabel, r.assignedUser, r.detail, r.vendorName, r.createdByName].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหาเลขที่ใบ, อุปกรณ์, ร้าน…"
      onRowClick={(r) => router.push(r.href)}
      statusOf={(r) => (isActive(r) ? "active" : "done")}
      statusFilters={[
        { key: "all", label: "ทั้งหมด", count: data.length },
        { key: "active", label: "ยังไม่จบงาน", count: data.filter(isActive).length },
        { key: "done", label: "จบแล้ว", count: data.filter((r) => !isActive(r)).length },
      ]}
      dateRange={{ key: "date", label: "ช่วงวันที่", valueOf: (r) => r.date }}
    />
  );
}
