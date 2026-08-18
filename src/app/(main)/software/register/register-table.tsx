"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FileWarning } from "lucide-react";
import { Select } from "@/components/ui/select";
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
  softwareLicenseId: number | null;
  softwareLicenseName: string | null;
  departmentIds: number[];
  departmentNames: string[];
};

export type RegisterLicenseOption = {
  id: number;
  softwareName: string | null;
  totalSeats: number | null;
  expiryDate: string | null;
  installedCount: number;
};

export function RegisterTable({
  rows, departments, licenses, now,
}: {
  rows: RegisterRow[];
  departments: { id: number; name: string }[];
  licenses: RegisterLicenseOption[];
  now: Date;
}) {
  const router = useRouter();
  const params = useSearchParams();
  // เหลือแค่ type/category/dept — q กับ status ยกให้ DataTable จัดการเอง (searchText/statusOf ด้านล่าง)
  const [type, setType] = useState(params.get("type") ?? "");
  const [category, setCategory] = useState(params.get("category") ?? "");
  const [dept, setDept] = useState(params.get("dept") ?? "");

  function updateParams(next: { type?: string; category?: string; dept?: string }) {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v); else p.delete(k);
    }
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  // ตัวกรอง type/category/dept ของหน้านี้เอง (DataTable ไม่มี dropdown filter ทั่วไปแบบนี้ในตัว) —
  // กรองก่อนส่งเข้า DataTable แล้วให้ค้นหา/สถานะ/เรียง/แบ่งหน้าของ DataTable ทำงานทับอีกชั้นหนึ่ง
  const filtered = useMemo(() => rows.filter((r) => {
    if (type && r.type !== type) return false;
    if (category && r.category !== category) return false;
    if (dept && !r.departmentIds.includes(Number(dept))) return false;
    return true;
  }), [rows, type, category, dept]);

  const searchText = useCallback((r: RegisterRow) => `${r.registrationNo} ${r.name}`, []);
  const statusOf = useCallback((r: RegisterRow): DerivedRegisterStatus =>
    deriveRegisterStatus({ status: r.status, expiryDate: r.expiryDate ? new Date(r.expiryDate) : null, isPerpetual: r.isPerpetual, renewalRequested: r.renewalRequested }, now),
    [now]);
  const statusFilters = useMemo(() => (["active", "nearExpiry", "pendingRenewal", "expired", "cancelled"] as const)
    .filter((s) => filtered.some((r) => statusOf(r) === s))
    .map((s) => ({ key: s, label: REGISTER_STATUS_LABEL[s], count: filtered.filter((r) => statusOf(r) === s).length })),
    [filtered, statusOf]);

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
        </div>
      ),
    },
    {
      key: "type", label: "ประเภท", sortable: true, sortValue: (r) => `${r.type} ${r.category}`,
      filterText: (r) => `${r.type === "internal" ? "ภายใน" : "ภายนอก"} ${r.category}`,
      render: (r) => <span className="text-xs text-muted-foreground">{r.type === "internal" ? "ภายใน" : "ภายนอก"} · {r.category}</span>,
    },
    {
      key: "status", label: "สถานะ", sortable: true, sortValue: (r) => statusOf(r),
      render: (r) => <RegisterStatusBadge status={statusOf(r)} />,
    },
    {
      key: "departments", label: "แผนกที่ใช้", sortable: true, sortValue: (r) => r.departmentNames.length,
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
      {/* แถวตัวกรอง type/category/dept + ปุ่มพิมพ์/เพิ่ม — แยกออกมาจาก toolbar ของ DataTable เอง
          (เดิมยัดรวมกับ search/ตัวกรอง/Export/คอลัมน์ของ DataTable ในแถวเดียว ล้นจนเละ) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={type} onChange={(e) => { setType(e.target.value); updateParams({ type: e.target.value }); }} aria-label="ประเภท">
            <option value="">ทุกประเภท</option>
            <option value="internal">ภายใน</option>
            <option value="external">ภายนอก</option>
          </Select>
          <Select value={category} onChange={(e) => { setCategory(e.target.value); updateParams({ category: e.target.value }); }} aria-label="หมวด">
            <option value="">ทุกหมวด</option>
            <option value="APP">Application</option>
            <option value="UTL">Utility</option>
            <option value="SYS">System</option>
          </Select>
          <Select value={dept} onChange={(e) => { setDept(e.target.value); updateParams({ dept: e.target.value }); }} aria-label="แผนก">
            <option value="">ทุกแผนก</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* พิมพ์ทะเบียน = ชุด type/category/dept ที่กรองอยู่ (ก่อนค้นหา/สถานะ/เรียงของ DataTable)
              ตั้งใจ: ทะเบียน ISO เอกสารพิมพ์ควรอิงตัวกรองเชิงโครงสร้าง (ประเภท/หมวด/แผนก) ไม่ผูกกับ
              คำค้นชั่วคราวในกล่องค้นหาของตาราง */}
          <RegisterPrintButton rows={filtered} />
          <RegisterFormDialog departments={departments} licenses={licenses} trigger="add" />
        </div>
      </div>
      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(r) => r.id}
        onRowClick={(r) => router.push(`/software/register/${encodeURIComponent(r.registrationNo)}`)}
        searchText={searchText}
        searchPlaceholder="ค้นหาชื่อโปรแกรม/เลขทะเบียน…"
        statusOf={statusOf}
        statusFilters={statusFilters}
        tableId="software-register"
        urlState
        exportName="software-register"
        emptyText="ไม่พบรายการที่ตรงกับตัวกรอง"
        emptyIcon={<FileWarning className="h-10 w-10 text-primary/35" />}
      />
    </div>
  );
}
