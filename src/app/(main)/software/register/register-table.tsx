"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { RegisterFormDialog } from "./register-form-dialog";
import { RegisterPrintButton } from "./register-print";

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
  rows, departments, licenses,
}: {
  rows: RegisterRow[];
  departments: { id: number; name: string }[];
  licenses: RegisterLicenseOption[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [type, setType] = useState(params.get("type") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [category, setCategory] = useState(params.get("category") ?? "");
  const [dept, setDept] = useState(params.get("dept") ?? "");

  function updateParams(next: { q?: string; type?: string; status?: string; category?: string; dept?: string }) {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v); else p.delete(k);
    }
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  const filtered = useMemo(() => rows.filter((r) => {
    if (type && r.type !== type) return false;
    if (status && r.status !== status) return false;
    if (category && r.category !== category) return false;
    if (dept && !r.departmentIds.includes(Number(dept))) return false;
    if (q && !`${r.registrationNo} ${r.name}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  }), [rows, q, type, status, category, dept]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-64"
          placeholder="ค้นหาชื่อโปรแกรม/เลขทะเบียน…"
          value={q}
          onChange={(e) => { setQ(e.target.value); updateParams({ q: e.target.value }); }}
        />
        <Select value={type} onChange={(e) => { setType(e.target.value); updateParams({ type: e.target.value }); }}>
          <option value="">ทุกประเภท</option>
          <option value="internal">ภายใน</option>
          <option value="external">ภายนอก</option>
        </Select>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); updateParams({ status: e.target.value }); }}>
          <option value="">ทุกสถานะ</option>
          <option value="active">ใช้งานอยู่</option>
          <option value="cancelled">ยกเลิกใช้งาน</option>
        </Select>
        <Select value={category} onChange={(e) => { setCategory(e.target.value); updateParams({ category: e.target.value }); }}>
          <option value="">ทุกหมวด</option>
          <option value="APP">Application</option>
          <option value="UTL">Utility</option>
          <option value="SYS">System</option>
        </Select>
        <Select value={dept} onChange={(e) => { setDept(e.target.value); updateParams({ dept: e.target.value }); }}>
          <option value="">ทุกแผนก</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
        <div className="ml-auto flex gap-2">
          <RegisterPrintButton rows={filtered} />
          <RegisterFormDialog departments={departments} licenses={licenses} trigger="add" />
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">เลขทะเบียน</th>
              <th className="px-3 py-2 font-medium">ชื่อโปรแกรม</th>
              <th className="px-3 py-2 font-medium">ประเภท</th>
              <th className="px-3 py-2 font-medium">สถานะ</th>
              <th className="px-3 py-2 font-medium">แผนกที่ใช้</th>
              <th className="px-3 py-2 font-medium tabular-nums">วันหมดอายุ</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-t hover:bg-muted/30">
                <td className="px-3 py-2 font-mono text-xs">
                  <RegisterFormDialog departments={departments} licenses={licenses} init={r} trigger="edit"
                    triggerContent={<span className="hover:underline">{r.registrationNo}</span>} />
                </td>
                <td className="max-w-xs truncate px-3 py-2">{r.name}</td>
                <td className="px-3 py-2">{r.type === "internal" ? "ภายใน" : "ภายนอก"} · {r.category}</td>
                <td className="px-3 py-2">
                  <Badge variant={r.status === "active" ? "default" : "secondary"}>
                    {r.status === "active" ? "ใช้งานอยู่" : "ยกเลิกใช้งาน"}
                  </Badge>
                </td>
                <td className="px-3 py-2">{r.departmentNames.length || "—"}</td>
                <td className="px-3 py-2 tabular-nums">
                  {r.isPerpetual ? "ตลอดชีพ" : r.expiryDate ? new Date(r.expiryDate).toLocaleDateString("th-TH") : "—"}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">ไม่พบรายการที่ตรงกับตัวกรอง</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
