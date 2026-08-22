"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { createAccessRequest } from "@/lib/actions/access-requests";
import { departmentLabel, departmentIdForEmployee, DEPARTMENT_PLACEHOLDER, type DepartmentOption } from "@/lib/public-form-options";
import type { AccessRequestKind, AccessSystemOption } from "@prisma/client";

type EmployeeOption = { id: number; fullName: string; jobTitle: string | null; department: { id: number; name: string } | null };

const TITLE_PREFIXES = ["นาย", "นาง", "นางสาว"] as const;

export function NewAccessRequestForm({ departments, systemOptions, employees }: {
  departments: DepartmentOption[];
  systemOptions: AccessSystemOption[];
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<AccessRequestKind>("grant");
  const [titlePrefix, setTitlePrefix] = useState<string>("นาย");
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [systemIds, setSystemIds] = useState<Set<number>>(new Set());
  const [otherText, setOtherText] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const employeeNames = employees.map((e) => e.fullName);
  function pickEmployee(name: string) {
    const emp = employees.find((e) => e.fullName === name);
    setEmployeeId(emp?.id ?? null);
    setFirstName(name.split(" ")[0] ?? name);
    setLastName(name.split(" ").slice(1).join(" "));
    setJobTitle(emp?.jobTitle ?? "");
    const deptId = departmentIdForEmployee(emp ? { id: emp.id, fullName: emp.fullName, department: emp.department?.name ?? null } : undefined, departments);
    if (deptId) setDepartmentId(deptId);
  }

  const relevantSystems = systemOptions.filter((s) => (kind === "grant" ? s.forGrant : s.forRevoke));
  const otherOption = relevantSystems.find((s) => s.isOther);

  function toggleSystem(id: number) {
    setSystemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function submit() {
    setError("");
    if (!firstName.trim() || !lastName.trim()) { setError("กรุณาระบุชื่อ-นามสกุล"); return; }
    if (!departmentId) { setError("กรุณาเลือกแผนก"); return; }
    if (systemIds.size === 0) { setError("กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ"); return; }
    start(async () => {
      const r = await createAccessRequest({
        kind,
        employeeId,
        titlePrefix,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        jobTitle: jobTitle.trim() || null,
        departmentId: Number(departmentId),
        systemOptionIds: [...systemIds],
        otherSystemText: otherText.trim() || null,
        reason: reason.trim() || null,
      });
      if (r.ok && r.id) { toast.success(`สร้างคำขอ ${r.requestNo} แล้ว`); router.push(`/access-requests/${r.id}`); }
      else setError(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <Card className="max-w-xl space-y-4 p-5">
      <div className="grid grid-cols-2 gap-2">
        {(["grant", "revoke"] as const).map((k) => (
          <button
            key={k} type="button" onClick={() => setKind(k)}
            className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${kind === k ? "border-primary/40 bg-primary/10 text-foreground" : "border-border bg-background/60 text-muted-foreground"}`}
          >
            {k === "grant" ? "ขอสิทธิ์ (FM-IT-01)" : "ยกเลิกสิทธิ์ (FM-IT-10)"}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-foreground">พนักงาน (ถ้ามีในทะเบียน)</label>
        <Combobox value={firstName ? `${firstName} ${lastName}`.trim() : ""} onChange={pickEmployee} options={employeeNames} allowCreate placeholder="เลือกหรือพิมพ์ชื่อ…" openDirection="down" />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Select aria-label="คำนำหน้า" value={titlePrefix} onChange={(e) => setTitlePrefix(e.target.value)} className="rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm">
          {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
        <input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="ชื่อ" className="col-span-1 rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm" />
        <input value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="นามสกุล" className="col-span-1 rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm" />
      </div>

      <input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="ตำแหน่ง" className="w-full rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm" />

      <Select aria-label="แผนก" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm">
        <option value="">{DEPARTMENT_PLACEHOLDER}</option>
        {departments.map((d) => <option key={d.id} value={String(d.id)}>{departmentLabel(d)}</option>)}
      </Select>

      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">ระบบที่ต้องการ</p>
        {relevantSystems.map((s) => (
          <label key={s.id} className="flex items-center gap-2.5 rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm">
            <input type="checkbox" checked={systemIds.has(s.id)} onChange={() => toggleSystem(s.id)} className="h-4 w-4 rounded border-border accent-primary" />
            {s.nameTh}
          </label>
        ))}
        {otherOption && systemIds.has(otherOption.id) && (
          <input value={otherText} onChange={(e) => setOtherText(e.target.value)} placeholder="ระบุระบบอื่น ๆ" className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm" />
        )}
      </div>

      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="เหตุผล (ไม่บังคับ)" className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm" />

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button onClick={submit} disabled={pending}>{pending ? "กำลังสร้าง…" : "สร้างคำขอ"}</Button>
    </Card>
  );
}
