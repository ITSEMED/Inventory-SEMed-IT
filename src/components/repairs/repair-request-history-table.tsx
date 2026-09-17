"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate } from "@/lib/utils";

export type RepairRequestHistoryRow = {
  key: string;
  id: number;
  requestNo: string;
  reporterFullName: string;
  departmentName: string | null;
  description: string;
  priority: string;
  priorityLabel: string;
  location: string;
  createdAt: Date;
  closedAt: Date | null;
  convertedTicketNo: string | null;
  rating: number | null;
  ratingComment: string | null;
};

const PRIORITY_BADGE: Record<string, string> = {
  urgent: "border-destructive/30 bg-destructive/10 text-destructive",
  high: "border-warm/30 bg-warm/10 text-warm",
  medium: "border-primary/30 bg-primary/10 text-primary",
  low: "border-border bg-muted text-muted-foreground",
};

/** ประวัติคำร้องที่ปิดแล้วทั้งหมด — แยกจากหน้า /repairs/requests หลักซึ่งดึงมาแค่ retentionDays ล่าสุด (ดู page.tsx) */
export function RepairRequestHistoryTable({ data }: { data: RepairRequestHistoryRow[] }) {
  const router = useRouter();

  const columns: Column<RepairRequestHistoryRow>[] = [
    {
      key: "requestNo", label: "เลขคำร้อง", fixed: true, sortable: true, sortValue: (r) => r.requestNo, filterText: (r) => r.requestNo,
      render: (r) => <Link href={`/repairs/requests/${r.id}`} className="font-mono text-xs font-medium text-primary hover:underline">{r.requestNo}</Link>,
    },
    {
      key: "reporter", label: "ผู้แจ้ง / แผนก", sortable: true, sortValue: (r) => r.reporterFullName,
      filterText: (r) => [r.reporterFullName, r.departmentName].filter(Boolean).join(" "),
      render: (r) => (
        <div className="min-w-0">
          <p className="text-xs text-foreground">{r.reporterFullName}</p>
          {r.departmentName && <p className="text-2xs text-muted-foreground">{r.departmentName}</p>}
        </div>
      ),
    },
    {
      key: "description", label: "รายละเอียด / สถานที่", sortable: true, sortValue: (r) => r.description, filterText: (r) => `${r.description} ${r.location}`,
      render: (r) => (
        <div className="min-w-0">
          <p className="max-w-[220px] truncate text-xs text-foreground">{r.description}</p>
          <p className="text-2xs text-muted-foreground">{r.location}</p>
        </div>
      ),
    },
    {
      key: "priority", label: "ความเร่งด่วน", sortable: true, sortValue: (r) => r.priority, filterText: (r) => r.priorityLabel,
      render: (r) => (
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${PRIORITY_BADGE[r.priority] ?? "border-border bg-muted text-muted-foreground"}`}>
          {r.priorityLabel}
        </span>
      ),
    },
    {
      key: "createdAt", label: "วันที่แจ้ง", sortable: true, sortValue: (r) => r.createdAt.getTime(), filterText: (r) => formatDate(r.createdAt),
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{formatDate(r.createdAt)}</span>,
    },
    {
      key: "closedAt", label: "วันที่ปิด", sortable: true, sortValue: (r) => r.closedAt?.getTime() ?? 0, filterText: (r) => r.closedAt ? formatDate(r.closedAt) : "",
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.closedAt ? formatDate(r.closedAt) : "-"}</span>,
    },
    {
      key: "convertedTicket", label: "ใบซ่อมที่เปิด", sortable: true, sortValue: (r) => r.convertedTicketNo ?? "", filterText: (r) => r.convertedTicketNo ?? "",
      render: (r) => r.convertedTicketNo
        ? <Link href={`/repairs/${r.convertedTicketNo}`} className="font-mono text-xs text-primary hover:underline">{r.convertedTicketNo}</Link>
        : <span className="text-xs text-muted-foreground">-</span>,
    },
    {
      key: "rating", label: "คะแนน / ความเห็น", sortable: true, sortValue: (r) => r.rating ?? -1, filterText: (r) => r.ratingComment ?? "",
      render: (r) => (
        <div className="min-w-0">
          <span className="text-xs tabular-nums text-foreground">{r.rating != null ? `${r.rating} / 5` : "-"}</span>
          {/* ratingComment เดิมเก็บไว้ตั้งแต่ /track/[token] แต่ฝั่ง IT ไม่เคยเห็นข้อความจริงเลย
              (เห็นแค่ค่าเฉลี่ยตัวเลข) — ดู B5 ใน vectorized-marinating-thimble.md */}
          {r.ratingComment && (
            <p className="max-w-[180px] truncate text-2xs text-muted-foreground" title={r.ratingComment}>{r.ratingComment}</p>
          )}
        </div>
      ),
    },
  ];

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.key}
      tableId="repair-request-history"
      urlState
      exportName="repair-request-history"
      searchText={(r) => [r.requestNo, r.reporterFullName, r.departmentName, r.description, r.location, r.convertedTicketNo].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหาเลขคำร้อง, ผู้แจ้ง, รายละเอียด…"
      onRowClick={(r) => router.push(`/repairs/requests/${r.id}`)}
      dateRange={{ key: "closedAt", label: "ช่วงวันที่ปิด", valueOf: (r) => r.closedAt }}
    />
  );
}
