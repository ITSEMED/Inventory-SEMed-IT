"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileWarning, Paperclip } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate } from "@/lib/utils";
import { RegisterFormDialog } from "./register-form-dialog";
import { RegisterPrintButton } from "./register-print";
import { deriveRegisterStatus, REGISTER_STATUS_LABEL, type DerivedRegisterStatus } from "@/lib/utils/software-register-status";
import { RegisterStatusBadge } from "./register-status-badge";

export type RegisterRow = {
  id: number;
  registrationNo: string;
  type: "internal" | "external";
  category: "APP" | "UTL" | "SYS";
  name: string;
  description: string | null;
  licenseType: string | null;
  installedDate: string | null;
  installedDateApprox: boolean;
  expiryDate: string | null;
  isPerpetual: boolean;
  priceNote: string | null;
  onPc: boolean;
  onCloud: boolean;
  onServer: boolean;
  status: "active" | "cancelled";
  cancelledAt: string | null;
  cancelledReason: string | null;
  notes: string | null;
  renewalRequested: boolean;
  logoUrl: string | null;
  attachmentCount: number;
  softwareLicenseId: number | null;
  softwareLicenseName: string | null;
  departmentIds: number[];
  departmentNames: string[];
};

// ป้ายหมวด — ตามที่ผู้ใช้ระบุตรงๆ (2569-08-26): APP = แอพพลิเคชั่น, SYS = SYSTEM, UTL = Utility
const CATEGORY_LABEL: Record<RegisterRow["category"], string> = { APP: "แอพพลิเคชั่น", SYS: "SYSTEM", UTL: "Utility" };

export type RegisterLicenseOption = {
  id: number;
  softwareName: string | null;
  totalSeats: number | null;
  expiryDate: string | null;
  installedCount: number;
};

export function RegisterTable({
  rows, departments, licenses, licenseTypes = [], now,
}: {
  rows: RegisterRow[];
  departments: { id: number; name: string }[];
  licenses: RegisterLicenseOption[];
  licenseTypes?: string[];
  now: Date;
}) {
  const router = useRouter();
  const [visibleRows, setVisibleRows] = useState<RegisterRow[]>(rows);

  const searchText = useCallback((r: RegisterRow) => `${r.registrationNo} ${r.name}`, []);
  const statusOf = useCallback((r: RegisterRow): DerivedRegisterStatus =>
    deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, now),
    [now]);
  const statusFilters = useMemo(() => (["active", "nearExpiry", "pendingRenewal", "expired", "cancelled"] as const)
    .filter((s) => rows.some((r) => statusOf(r) === s))
    .map((s) => ({ key: s, label: REGISTER_STATUS_LABEL[s], count: rows.filter((r) => statusOf(r) === s).length })),
    [rows, statusOf]);

  const columns: Column<RegisterRow>[] = useMemo(() => [
    {
      key: "registrationNo", label: "เลขทะเบียน", fixed: true, sortable: true,
      sortValue: (r) => r.registrationNo, filterText: (r) => r.registrationNo,
      render: (r) => (
        <Link href={`/software/register/${encodeURIComponent(r.registrationNo)}`} className="font-mono text-xs hover:underline">
          {r.registrationNo}
        </Link>
      ),
    },
    {
      key: "name", label: "ชื่อโปรแกรม", sortable: true, sortValue: (r) => r.name, filterText: (r) => r.name,
      render: (r) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
            {r.logoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={r.logoUrl} alt="" className="h-full w-full object-contain" />
              : <span className="text-xs font-semibold text-muted-foreground">{r.name.slice(0, 2).toUpperCase()}</span>}
          </div>
          <span className="block min-w-0 truncate">{r.name}</span>
          {r.attachmentCount > 0 && (
            <span title={`มีไฟล์แนบ ${r.attachmentCount} รายการ`} className="flex shrink-0 items-center gap-0.5 text-2xs text-muted-foreground">
              <Paperclip className="h-3 w-3" />{r.attachmentCount}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "type", label: "ประเภท", sortable: true, sortValue: (r) => `${r.type} ${r.category}`,
      filterText: (r) => r.type === "internal" ? "ภายใน" : "ภายนอก",
      render: (r) => <span className="text-xs text-muted-foreground">{r.type === "internal" ? "ภายใน" : "ภายนอก"} · {r.category}</span>,
    },
    {
      // เดิม defaultHidden — คอลัมน์ถูกซ่อนแต่แรก แผงตัวกรองก็ซ่อนตามไปด้วย (ดู DataTable: filterableColumns
      // กรอง !hidden.has(c.key)) ผู้ใช้เลยไม่เห็นตัวกรองหมวด APP/SYS/UTL ทั้งที่ทำไว้แล้ว ต้องโชว์เป็นค่าเริ่มต้น
      key: "category", label: "หมวด", sortable: true, sortValue: (r) => r.category,
      filterText: (r) => CATEGORY_LABEL[r.category],
      render: (r) => <span className="text-xs text-muted-foreground">{CATEGORY_LABEL[r.category]}</span>,
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => statusOf(r),
      render: (r) => <RegisterStatusBadge status={statusOf(r)} />,
    },
    {
      key: "departments", label: "แผนกที่ใช้", sortable: true, sortValue: (r) => r.departmentNames.length,
      // ตัวเลือกในแผงตัวกรองจะโชว์เป็น "ชุดค่าผสม" ของแผนก (เช่น "A, B") ไม่ใช่รายชื่อแผนกเดี่ยว ๆ
      // เพราะ DataTable สร้างตัวเลือกจากค่า filterText ทั้งสตริงที่ไม่ซ้ำกันต่อแถว — แต่การพิมพ์ค้นหาชื่อแผนกตรง ๆ (substring match) ยังกรองถูกต้องปกติ
      filterText: (r) => r.departmentNames.join(", "),
      render: (r) => <span className="tabular-nums">{r.departmentNames.length || "—"}</span>,
    },
    {
      key: "expiryDate", label: "วันหมดอายุ", sortable: true,
      sortValue: (r) => r.isPerpetual ? Infinity : r.expiryDate ? new Date(r.expiryDate).getTime() : -Infinity,
      className: "tabular-nums",
      render: (r) => <span className="tabular-nums">{r.isPerpetual ? "ตลอดชีพ" : formatDate(r.expiryDate)}</span>,
    },
  ], [statusOf]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end gap-2">
        <RegisterPrintButton rows={visibleRows} />
        <RegisterFormDialog departments={departments} licenses={licenses} licenseTypes={licenseTypes} trigger="add" />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowKey={(r) => r.id}
        onRowClick={(r) => router.push(`/software/register/${encodeURIComponent(r.registrationNo)}`)}
        searchText={searchText}
        searchPlaceholder="ค้นหาชื่อโปรแกรม/เลขทะเบียน…"
        statusOf={statusOf}
        statusFilters={statusFilters}
        onFilteredChange={setVisibleRows}
        tableId="software-register"
        urlState
        exportName="software-register"
        emptyText="ไม่พบรายการที่ตรงกับตัวกรอง"
        emptyIcon={<FileWarning className="h-10 w-10 text-primary/35" />}
      />
    </div>
  );
}
