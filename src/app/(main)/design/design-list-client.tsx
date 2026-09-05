"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { DataTable, type Column, type StatusFilter } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/ui/section-card";
import { formatDate } from "@/lib/utils";
import { DESIGN_STATUS_META, DESIGN_STATUS_ORDER } from "@/lib/design/status";
import type { DesignRequestStatus } from "@prisma/client";
import { Palette } from "lucide-react";

export type DesignListRow = {
  id: number;
  requestNo: string;
  title: string;
  workType: string;
  requesterName: string;
  department: string | null;
  status: DesignRequestStatus;
  assignedToEmail: string | null;
  requestedDueDate: Date;
  committedDueDate: Date | null;
  createdAt: Date;
  hasOpenPause: boolean;
};

const COLUMNS: Column<DesignListRow>[] = [
  { key: "requestNo", label: "เลขที่", sortable: true, sortValue: (r) => r.requestNo, filterText: (r) => r.requestNo, render: (r) => <span className="font-mono text-xs">{r.requestNo}</span> },
  {
    key: "title", label: "งาน", sortable: true, sortValue: (r) => r.title, filterText: (r) => `${r.title} ${r.workType}`,
    render: (r) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{r.title}</p>
        <p className="truncate text-xs text-muted-foreground">{r.workType}</p>
      </div>
    ),
  },
  {
    key: "requester", label: "ผู้ขอ", sortable: true, sortValue: (r) => r.requesterName, filterText: (r) => `${r.requesterName} ${r.department ?? ""}`,
    render: (r) => (
      <div className="min-w-0">
        <p className="truncate">{r.requesterName}</p>
        {r.department && <p className="truncate text-xs text-muted-foreground">{r.department}</p>}
      </div>
    ),
  },
  {
    key: "dueDate", label: "กำหนดส่ง", sortable: true,
    sortValue: (r) => (r.committedDueDate ?? r.requestedDueDate).getTime(),
    filterText: (r) => formatDate(r.committedDueDate ?? r.requestedDueDate),
    render: (r) => r.committedDueDate ? (
      <span>{formatDate(r.committedDueDate)}</span>
    ) : (
      <span className="text-xs text-muted-foreground">ยังไม่ยืนยัน (ขอ {formatDate(r.requestedDueDate)})</span>
    ),
  },
  { key: "assignedTo", label: "ผู้รับผิดชอบ", filterText: (r) => r.assignedToEmail ?? "", render: (r) => r.assignedToEmail ?? <span className="text-muted-foreground">-</span> },
  {
    key: "status", label: "สถานะ", filterText: (r) => DESIGN_STATUS_META[r.status].label,
    render: (r) => (
      <div className="flex items-center gap-1.5">
        <Badge variant={DESIGN_STATUS_META[r.status].badge}>{DESIGN_STATUS_META[r.status].label}</Badge>
        {r.hasOpenPause && <span className="text-xs text-warm">⏸</span>}
      </div>
    ),
  },
];

/** นับตามข้อมูลจริงเสมอ — ก่อนหน้านี้ตั้ง count: 0 ตายตัวระดับโมดูล ทำให้ชิปกรองสถานะโชว์ 0 ทุกอัน
 *  แม้ตารางจะมีแถวจริงอยู่ (บั๊กที่เจอตอน mockup ทดสอบ 2569-09-05 — ทุกหน้าอื่นในระบบใช้แพทเทิร์นนี้
 *  อยู่แล้ว เช่น buildStatusFilters ของ asset-table-shared.tsx) */
function buildStatusFilters(rows: DesignListRow[]): StatusFilter[] {
  return DESIGN_STATUS_ORDER.map((s) => ({ key: s, label: DESIGN_STATUS_META[s].label, count: rows.filter((r) => r.status === s).length }));
}

export function DesignListClient({ rows }: { rows: DesignListRow[] }) {
  const router = useRouter();
  const statusFilters = useMemo(() => buildStatusFilters(rows), [rows]);

  return (
    <SectionCard title="รายการงาน" icon={<Palette className="h-4 w-4" />}>
      <DataTable
        data={rows}
        columns={COLUMNS}
        getRowKey={(r) => r.id}
        searchText={(r) => `${r.requestNo} ${r.title} ${r.workType} ${r.requesterName} ${r.department ?? ""} ${r.assignedToEmail ?? ""}`}
        searchPlaceholder="ค้นหาเลขที่/ชื่องาน/ผู้ขอ…"
        statusOf={(r) => r.status}
        statusFilters={statusFilters}
        onRowClick={(r) => router.push(`/design/${r.id}`)}
        emptyText="ยังไม่มีคำร้องงานกราฟิก"
        tableId="design-requests"
        urlState
      />
    </SectionCard>
  );
}
