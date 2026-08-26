"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Inbox } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDateTime } from "@/lib/utils";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import type { AccessRequestKind, AccessRequestStatus } from "@prisma/client";

export type AccessRequestRow = {
  id: number;
  requestNo: string;
  kind: AccessRequestKind;
  status: AccessRequestStatus;
  fullName: string;
  departmentName: string | null;
  createdAt: string;
  stepsTotal: number;
  stepsDone: number;
};

const STATUS_TH: Record<AccessRequestStatus, string> = {
  draft: "ร่าง", pending: "รออนุมัติ", rejected: "ไม่อนุมัติ", approved: "อนุมัติแล้ว",
  provisioning: "IT กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิกแล้ว",
};

const STATUS_CLASS: Record<AccessRequestStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  pending: "bg-sky/15 text-sky",
  rejected: "bg-destructive/15 text-destructive",
  approved: "bg-primary/15 text-primary",
  provisioning: "bg-warm/15 text-warm",
  completed: "bg-primary/15 text-primary",
  cancelled: "bg-muted text-muted-foreground",
};

export function AccessRequestsTable({ rows }: { rows: AccessRequestRow[] }) {
  const router = useRouter();

  const statusFilters = useMemo(
    () => (Object.keys(STATUS_TH) as AccessRequestStatus[])
      .filter((s) => rows.some((r) => r.status === s))
      .map((s) => ({ key: s, label: STATUS_TH[s], count: rows.filter((r) => r.status === s).length })),
    [rows],
  );

  const columns: Column<AccessRequestRow>[] = useMemo(() => [
    {
      key: "requestNo", label: "เลขที่คำขอ", fixed: true, sortable: true,
      sortValue: (r) => r.requestNo, filterText: (r) => r.requestNo,
      render: (r) => <Link href={`/access-requests/${r.id}`} className="font-mono text-xs hover:underline">{r.requestNo}</Link>,
    },
    {
      // ย้ายมาไว้คอลัมน์ที่ 2 (เดิมอยู่หลัง แผนก) — บนมือถือตารางกว้างเกินจอต้องเลื่อนแนวนอน
      // ไม่มี fade/indicator ให้เห็นว่ามีคอลัมน์ต่อ ผู้ใช้จึงมักไม่รู้ว่าต้องเลื่อนไปดู "สถานะ"
      // ซึ่งเป็นข้อมูลที่สำคัญที่สุดของหน้านี้ (คนอนุมัติต้องเห็นก่อนอย่างอื่น) — ขยับมาให้เห็นได้
      // โดยไม่ต้องเลื่อนเลย (ยืนยันด้วย screenshot มือถือจริง 390px)
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => r.status,
      render: (r) => (
        <span className={`rounded-full px-2 py-0.5 text-2xs font-medium ${STATUS_CLASS[r.status]}`}>
          {STATUS_TH[r.status]}{r.status === "pending" ? ` (${r.stepsDone}/${r.stepsTotal})` : ""}
        </span>
      ),
    },
    {
      key: "kind", label: "ประเภท", sortable: true, sortValue: (r) => r.kind, filterText: (r) => accessRequestKindLabel(r.kind),
      render: (r) => <span className="text-xs text-muted-foreground">{accessRequestKindLabel(r.kind)}</span>,
    },
    {
      key: "fullName", label: "ผู้ขอ", sortable: true, sortValue: (r) => r.fullName, filterText: (r) => r.fullName,
      render: (r) => <span>{r.fullName}</span>,
    },
    {
      key: "departmentName", label: "แผนก", sortable: true, sortValue: (r) => r.departmentName ?? "", filterText: (r) => r.departmentName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.departmentName ?? "-"}</span>,
    },
    {
      key: "createdAt", label: "ยื่นเมื่อ", sortable: true, sortValue: (r) => new Date(r.createdAt).getTime(), className: "tabular-nums",
      render: (r) => <span className="tabular-nums text-xs text-muted-foreground">{formatDateTime(new Date(r.createdAt))}</span>,
    },
  ], []);

  const statusOf = (r: AccessRequestRow) => r.status;

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowKey={(r) => r.id}
      onRowClick={(r) => router.push(`/access-requests/${r.id}`)}
      searchText={(r) => `${r.requestNo} ${r.fullName}`}
      searchPlaceholder="ค้นหาเลขที่คำขอ/ชื่อผู้ขอ…"
      statusOf={statusOf}
      statusFilters={statusFilters}
      tableId="access-requests"
      urlState
      emptyText="ยังไม่มีคำขอสิทธิ์ใช้งานระบบ"
      emptyIcon={<Inbox className="h-10 w-10 text-primary/35" />}
    />
  );
}
