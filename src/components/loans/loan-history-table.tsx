"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate } from "@/lib/utils";
import type { LoanConditionGrade } from "@/lib/actions/loans";
import { CUSTODY_LABELS } from "@/lib/loans/custody-labels";

export type LoanHistoryRow = {
  key: string;
  loanNo: string;
  assetId: string;
  assetLabel: string;
  borrowerFullName: string;
  departmentName: string | null;
  status: "returned" | "cancelled";
  handoverAt: Date | null;
  returnedAt: Date | null;
  returnedCondition: LoanConditionGrade | null;
  handoverByName: string | null;
  returnedByName: string | null;
};

const CONDITION_LABEL: Record<LoanConditionGrade, string> = {
  good: "สมบูรณ์", minor_flaw: "มีตำหนิเล็กน้อย", damaged: "ชำรุด",
};

const CONDITION_BADGE: Record<LoanConditionGrade, string> = {
  good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  minor_flaw: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  damaged: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
};

export function LoanHistoryTable({ data }: { data: LoanHistoryRow[] }) {
  const columns: Column<LoanHistoryRow>[] = [
    {
      key: "loanNo", label: "เลขที่", fixed: true, sortable: true, sortValue: (r) => r.loanNo, filterText: (r) => r.loanNo,
      render: (r) => <Link href={`/loans/${r.loanNo}`} className="font-mono text-xs font-medium text-primary hover:underline">{r.loanNo}</Link>,
    },
    {
      key: "asset", label: "อุปกรณ์", sortable: true, sortValue: (r) => r.assetLabel, filterText: (r) => `${r.assetId} ${r.assetLabel}`,
      render: (r) => (
        <div className="min-w-0">
          <Link href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</Link>
          <p className="max-w-[180px] truncate text-xs text-muted-foreground">{r.assetLabel}</p>
        </div>
      ),
    },
    {
      key: "borrower", label: "ผู้ยืม / แผนก", sortable: true, sortValue: (r) => r.borrowerFullName,
      filterText: (r) => [r.borrowerFullName, r.departmentName].filter(Boolean).join(" "),
      render: (r) => (
        <div className="min-w-0">
          <p className="text-xs text-foreground">{r.borrowerFullName}</p>
          {r.departmentName && <p className="text-2xs text-muted-foreground">{r.departmentName}</p>}
        </div>
      ),
    },
    {
      key: "handoverAt", label: "วันส่งมอบจริง", sortable: true, sortValue: (r) => r.handoverAt?.getTime() ?? 0, filterText: (r) => r.handoverAt ? formatDate(r.handoverAt) : "",
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.handoverAt ? formatDate(r.handoverAt) : "-"}</span>,
    },
    {
      key: "returnedAt", label: "วันรับคืนจริง", sortable: true, sortValue: (r) => r.returnedAt?.getTime() ?? 0, filterText: (r) => r.returnedAt ? formatDate(r.returnedAt) : "",
      render: (r) => <span className="text-xs tabular-nums text-muted-foreground">{r.returnedAt ? formatDate(r.returnedAt) : "-"}</span>,
    },
    {
      key: "condition", label: "สภาพตอนคืน", sortable: true,
      sortValue: (r) => (r.returnedCondition ? CONDITION_LABEL[r.returnedCondition] : ""),
      filterText: (r) => (r.returnedCondition ? CONDITION_LABEL[r.returnedCondition] : ""),
      render: (r) => r.returnedCondition
        ? <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${CONDITION_BADGE[r.returnedCondition]}`}>{CONDITION_LABEL[r.returnedCondition]}</span>
        : <span className="text-xs text-muted-foreground">-</span>,
    },
    {
      key: "handoverBy", label: CUSTODY_LABELS.handover.by, sortable: true, sortValue: (r) => r.handoverByName ?? "", filterText: (r) => r.handoverByName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.handoverByName ?? "-"}</span>,
    },
    {
      key: "returnedBy", label: CUSTODY_LABELS.returned.by, sortable: true, sortValue: (r) => r.returnedByName ?? "", filterText: (r) => r.returnedByName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.returnedByName ?? "-"}</span>,
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => r.status, filterText: (r) => (r.status === "returned" ? "คืนแล้ว" : "ยกเลิก"),
      render: (r) => (
        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-2xs font-semibold ${r.status === "returned" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-muted-foreground/30 bg-muted text-muted-foreground"}`}>
          {r.status === "returned" ? "คืนแล้ว" : "ยกเลิก"}
        </span>
      ),
    },
  ];

  const router = useRouter();

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => r.key}
      tableId="loan-history"
      urlState
      exportName="loan-history"
      searchText={(r) => [r.loanNo, r.assetId, r.assetLabel, r.borrowerFullName, r.departmentName].filter(Boolean).join(" ")}
      searchPlaceholder="ค้นหาเลขที่ใบ, อุปกรณ์, ผู้ยืม…"
      onRowClick={(r) => router.push(`/loans/${r.loanNo}`)}
      statusOf={(r) => r.status}
      statusFilters={[
        { key: "all", label: "ทั้งหมด", count: data.length },
        { key: "returned", label: "คืนแล้ว", count: data.filter((r) => r.status === "returned").length },
        { key: "cancelled", label: "ยกเลิก", count: data.filter((r) => r.status === "cancelled").length },
      ]}
      dateRange={{ key: "returnedAt", label: "ช่วงวันที่คืน", valueOf: (r) => r.returnedAt }}
    />
  );
}
