"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate } from "@/lib/utils";
import { PRIORITY_META } from "@/app/(main)/repairs/requests/shared";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";

export type ProgrammerHistoryRow = {
  key: string;
  id: number;
  requestNo: string;
  reporterFullName: string;
  departmentName: string | null;
  description: string;
  priority: string;
  priorityLabel: string;
  createdAt: Date;
  closedAt: Date | null;
  /** เวลาตอบรับ (นาทีทำการ) — null = ไม่เคยกดรับเรื่อง */
  respondMinutes: number | null;
  /** เวลาปิดงานรวม (นาทีทำการ) — null = ไม่มี closedAt */
  resolveMinutes: number | null;
  /** ตอบรับทันเส้นตาย SLA ไหม — null = ยังไม่เคยตอบรับ */
  respondOnTime: boolean | null;
  rating: number | null;
};

/**
 * ประวัติคำร้องของบอร์ดโปรแกรมเมอร์ (HIS/CRM) — คนละตารางกับของ IT
 * (RepairRequestHistoryTable) โดยเจตนา: งานซอฟต์แวร์ไม่มี "สถานที่"/"ใบซ่อมที่เปิด" แต่มีเวลาตอบรับ
 * ซึ่งเป็นตัวชี้วัดจริงของทีมนี้ (KPI P1) — ดู src/lib/kpi/compute.ts
 */
export function ProgrammerRequestHistoryTable({ data, tableId, showRating }: {
  data: ProgrammerHistoryRow[]; tableId: string; showRating: boolean;
}) {
  const router = useRouter();

  const columns: Column<ProgrammerHistoryRow>[] = [
    {
      key: "requestNo", label: "เลขคำร้อง", fixed: true, sortable: true, sortValue: (r) => r.requestNo, filterText: (r) => r.requestNo,
      render: (r) => <Link href={`/repairs/requests/${r.id}`} className="font-mono text-xs font-medium text-primary hover:underline">{r.requestNo}</Link>,
    },
    {
      key: "reporter", label: "ผู้แจ้ง / แผนก", sortable: true, sortValue: (r) => r.reporterFullName,
      filterText: (r) => [r.reporterFullName, r.departmentName].filter(Boolean).join(" "),
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate text-xs text-foreground">{r.reporterFullName}</p>
          {r.departmentName && <p className="truncate text-2xs text-muted-foreground">{r.departmentName}</p>}
        </div>
      ),
    },
    {
      key: "description", label: "อาการ / รายละเอียด", sortable: true, sortValue: (r) => r.description, filterText: (r) => r.description,
      render: (r) => <p className="max-w-[260px] truncate text-xs text-foreground">{r.description}</p>,
    },
    {
      key: "priority", label: "ความเร่งด่วน", sortable: true, sortValue: (r) => r.priority, filterText: (r) => r.priorityLabel,
      render: (r) => (
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${(PRIORITY_META[r.priority] ?? PRIORITY_META.medium).className}`}>
          {r.priorityLabel}
        </span>
      ),
    },
    {
      key: "createdAt", label: "วันที่แจ้ง", sortable: true, sortValue: (r) => r.createdAt.getTime(), filterText: (r) => formatDate(r.createdAt),
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{formatDate(r.createdAt)}</span>,
    },
    {
      key: "respond", label: "ตอบรับใน", sortable: true, sortValue: (r) => r.respondMinutes ?? Number.MAX_SAFE_INTEGER,
      // สถานะ "ทัน/ไม่ทัน SLA" ต้องมีข้อความกำกับ ไม่ใช่สีอย่างเดียว
      render: (r) => r.respondMinutes === null
        ? <span className="text-xs text-muted-foreground">ไม่ได้กดรับเรื่อง</span>
        : (
          <span className={`text-xs tabular-nums ${r.respondOnTime === false ? "font-medium text-destructive" : "text-foreground"}`}>
            {fmtBusinessMinutes(r.respondMinutes)}{r.respondOnTime === false ? " · เกิน SLA" : ""}
          </span>
        ),
    },
    {
      key: "closedAt", label: "วันที่ปิด", sortable: true, sortValue: (r) => r.closedAt?.getTime() ?? 0, filterText: (r) => (r.closedAt ? formatDate(r.closedAt) : ""),
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.closedAt ? formatDate(r.closedAt) : "-"}</span>,
    },
    {
      key: "resolve", label: "ใช้เวลารวม", sortable: true, sortValue: (r) => r.resolveMinutes ?? Number.MAX_SAFE_INTEGER,
      render: (r) => <span className="text-xs tabular-nums text-foreground">{r.resolveMinutes === null ? "-" : fmtBusinessMinutes(r.resolveMinutes)}</span>,
    },
    ...(showRating
      ? [{
        key: "rating", label: "คะแนน", sortable: true, sortValue: (r: ProgrammerHistoryRow) => r.rating ?? -1,
        render: (r: ProgrammerHistoryRow) => <span className="text-xs tabular-nums text-foreground">{r.rating != null ? `${r.rating} / 5` : "-"}</span>,
      } satisfies Column<ProgrammerHistoryRow>]
      : []),
  ];

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.key}
      tableId={tableId}
      urlState
      exportName={tableId}
      searchText={(r) => [r.requestNo, r.reporterFullName, r.departmentName, r.description].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหาเลขคำร้อง, ผู้แจ้ง, รายละเอียด…"
      onRowClick={(r) => router.push(`/repairs/requests/${r.id}`)}
      dateRange={{ key: "closedAt", label: "ช่วงวันที่ปิด", valueOf: (r) => r.closedAt }}
    />
  );
}
