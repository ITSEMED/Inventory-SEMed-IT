"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { createAccessRequest, getEmployeeCurrentSystems } from "@/lib/actions/access-requests";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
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
  const [nationalId, setNationalId] = useState("");
  const [requestedUsername, setRequestedUsername] = useState("");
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
    // แก้ไข/ยกเลิกสิทธิ์ — ดึง "ระบบที่มีสิทธิ์อยู่ตอนนี้จริง" มาติ๊กให้ ไม่ต้องนั่งนึกเอง
    if ((kind === "revoke" || kind === "modify") && emp) {
      getEmployeeCurrentSystems(emp.id).then((r) => {
        if (r.ok) setSystemIds(new Set(r.systemIds));
      });
    }
  }

  const relevantSystems = systemOptions.filter((s) => (kind === "grant" ? s.forGrant : kind === "modify" ? s.forModify : s.forRevoke));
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
    if (systemIds.size === 0) {
      setError(kind === "modify" ? "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ — ถ้าจะถอดสิทธิ์ออกทั้งหมด ให้ใช้ใบยกเลิกสิทธิ์แทน" : "กรุณาเลือกระบบที่ต้องการอย่างน้อย 1 รายการ");
      return;
    }
    if (kind === "modify" && !employeeId) { setError("ใบแก้ไขสิทธิ์ต้องเลือกพนักงานจากทะเบียนเท่านั้น"); return; }
    if (kind === "modify" && !reason.trim()) { setError("กรุณาระบุวัตถุประสงค์ของการแก้ไขสิทธิ์"); return; }
    start(async () => {
      const r = await createAccessRequest({
        kind,
        employeeId,
        titlePrefix,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        jobTitle: jobTitle.trim() || null,
        departmentId: Number(departmentId),
        nationalId: nationalId.trim() || null,
        requestedUsername: kind === "grant" ? requestedUsername.trim() || null : null,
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
      <div className="grid grid-cols-3 gap-2">
        {(["grant", "modify", "revoke"] as const).map((k) => (
          <button
            key={k} type="button" onClick={() => { setKind(k); setSystemIds(new Set()); }}
            aria-pressed={kind === k}
            className={`min-h-[44px] rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors sm:text-sm ${kind === k ? "border-primary/40 bg-primary/10 text-foreground" : "border-border bg-background/60 text-muted-foreground"}`}
          >
            {accessRequestKindLabel(k)}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="new-access-employee" className="block text-sm font-medium text-foreground">
          พนักงาน{kind === "modify" ? " (ต้องเลือกจากทะเบียนเท่านั้น)" : " (ถ้ามีในทะเบียน)"}
        </label>
        <Combobox
          id="new-access-employee"
          value={firstName ? `${firstName} ${lastName}`.trim() : ""} onChange={pickEmployee} options={employeeNames}
          allowCreate={kind !== "modify"} placeholder="เลือกหรือพิมพ์ชื่อ…" openDirection="down"
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Select aria-label="คำนำหน้า" value={titlePrefix} onChange={(e) => setTitlePrefix(e.target.value)} disabled={kind === "modify"} className="rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm disabled:opacity-60">
          {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
        <input aria-label="ชื่อ" value={firstName} onChange={(e) => setFirstName(e.target.value)} readOnly={kind === "modify"} placeholder="ชื่อ" className="col-span-1 rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm read-only:opacity-60" />
        <input aria-label="นามสกุล" value={lastName} onChange={(e) => setLastName(e.target.value)} readOnly={kind === "modify"} placeholder="นามสกุล" className="col-span-1 rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm read-only:opacity-60" />
      </div>

      <input aria-label="ตำแหน่ง" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} readOnly={kind === "modify"} placeholder="ตำแหน่ง" className="w-full rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm read-only:opacity-60" />

      <Select aria-label="แผนก" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm">
        <option value="">{DEPARTMENT_PLACEHOLDER}</option>
        {departments.map((d) => <option key={d.id} value={String(d.id)}>{departmentLabel(d)}</option>)}
      </Select>

      <input
        aria-label="เลขบัตรประจำตัวประชาชน"
        value={nationalId} onChange={(e) => setNationalId(e.target.value.replace(/[^0-9]/g, ""))}
        inputMode="numeric" maxLength={13} placeholder="เลขบัตรประจำตัวประชาชน 13 หลัก (ไม่บังคับ)"
        className="w-full rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm"
      />

      {kind === "grant" && (
        <input
          aria-label="ชื่อผู้ใช้งานที่ต้องการ"
          value={requestedUsername} onChange={(e) => setRequestedUsername(e.target.value)}
          placeholder="ชื่อผู้ใช้งานที่ต้องการ (ไม่บังคับ — ภาษาอังกฤษตามด้วยอักษรตัวแรกของนามสกุล)"
          className="w-full rounded-xl border border-border bg-background/60 px-3 py-2.5 text-sm"
        />
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">ระบบที่ต้องการ</p>
        {relevantSystems.map((s) => (
          <label key={s.id} className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm">
            <input type="checkbox" checked={systemIds.has(s.id)} onChange={() => toggleSystem(s.id)} className="h-4 w-4 rounded border-border accent-primary" />
            {s.nameTh}
          </label>
        ))}
        {otherOption && systemIds.has(otherOption.id) && (
          <input aria-label="ระบุระบบอื่น ๆ" value={otherText} onChange={(e) => setOtherText(e.target.value)} placeholder="ระบุระบบอื่น ๆ" className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm" />
        )}
      </div>

      <textarea
        aria-label={kind === "modify" ? "วัตถุประสงค์ของการแก้ไขสิทธิ์" : "เหตุผล"}
        value={reason} onChange={(e) => setReason(e.target.value)} rows={2}
        placeholder={kind === "modify" ? "วัตถุประสงค์ของการแก้ไขสิทธิ์" : "เหตุผล (ไม่บังคับ)"}
        className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm"
      />

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <Button onClick={submit} disabled={pending}>{pending ? "กำลังสร้าง…" : "สร้างคำขอ"}</Button>
    </Card>
  );
}
