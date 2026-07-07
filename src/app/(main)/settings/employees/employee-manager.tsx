"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, Upload, Pencil, Trash2, Search, Check, X, Power, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createEmployee, updateEmployee, deleteEmployee, setEmployeeActive, importEmployees } from "@/lib/actions/masterdata";

type Dept = { id: number; name: string };
export type EmpRow = {
  id: number; fullName: string; employeeCode: string | null; email: string | null;
  departmentId: number | null; departmentName: string | null; isActive: boolean;
  assetCount: number; issueCount: number;
};

const EMPTY = { id: 0, fullName: "", employeeCode: "", email: "", departmentId: "" as string | number };

export function EmployeeManager({ employees, departments }: { employees: EmpRow[]; departments: Dept[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<typeof EMPTY | null>(null); // null=closed, id=0 add, id>0 edit
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((e) => [e.fullName, e.employeeCode, e.email, e.departmentName].some((v) => (v ?? "").toLowerCase().includes(q)));
  }, [employees, search]);

  const save = () => {
    if (!form) return;
    const payload = {
      fullName: form.fullName, employeeCode: String(form.employeeCode) || null, email: form.email || null,
      departmentId: form.departmentId ? Number(form.departmentId) : null,
    };
    start(async () => {
      const r = form.id ? await updateEmployee({ id: form.id, ...payload }) : await createEmployee(payload);
      if (r.ok) { toast.success(form.id ? "บันทึกแล้ว" : "เพิ่มพนักงานแล้ว"); setForm(null); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  const del = (e: EmpRow) => {
    if (!confirm(`ลบ "${e.fullName}"?`)) return;
    start(async () => { const r = await deleteEmployee(e.id); if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  };
  const toggle = (e: EmpRow) => start(async () => { const r = await setEmployeeActive(e.id, !e.isActive); if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด"); });

  const onFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const XLSX = await import("xlsx");
        const wb = XLSX.read(e.target?.result, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        // จับคอลัมน์แบบยืดหยุ่น (ไทย/อังกฤษ)
        const pick = (row: Record<string, unknown>, keys: string[]) => {
          for (const k of Object.keys(row)) {
            const kk = k.trim().toLowerCase();
            if (keys.some((t) => kk === t || kk.includes(t))) { const v = String(row[k]).trim(); if (v) return v; }
          }
          return "";
        };
        const rows = json.map((r) => ({
          fullName: pick(r, ["ชื่อ", "fullname", "name", "ชื่อ-สกุล", "ชื่อสกุล"]),
          employeeCode: pick(r, ["รหัส", "code", "employeecode", "empcode", "รหัสพนักงาน"]),
          email: pick(r, ["email", "อีเมล", "e-mail"]),
          department: pick(r, ["แผนก", "department", "dept", "หน่วยงาน"]),
        })).filter((r) => r.fullName);
        if (rows.length === 0) { toast.error("ไม่พบข้อมูลชื่อในไฟล์ (ต้องมีคอลัมน์ชื่อ/fullname)"); return; }
        start(async () => {
          const res = await importEmployees(rows);
          if (res.ok) { toast.success(`นำเข้า ${res.created} คน · ข้าม ${res.skipped} (ซ้ำ/ไม่มีชื่อ)`); router.refresh(); }
          else toast.error(res.error ?? "นำเข้าไม่สำเร็จ");
        });
      } catch (err) { toast.error("อ่านไฟล์ไม่ได้: " + (err as Error).message); }
      if (fileRef.current) fileRef.current.value = "";
    };
    reader.readAsArrayBuffer(file);
  };

  const downloadTemplate = async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet([{ "ชื่อ-สกุล": "สมชาย ใจดี", "รหัสพนักงาน": "EMP001", "email": "somchai@semed.co.th", "แผนก": "สารสนเทศ" }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "employees");
    XLSX.writeFile(wb, "employee-template.xlsx");
  };

  return (
    <div className="space-y-4">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อ, รหัส, แผนก..."
            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-[13px] focus:outline-none focus:ring-1 focus:ring-primary/50" />
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onFile} />
          <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={downloadTemplate}><Download className="h-3.5 w-3.5" /> เทมเพลต</Button>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={pending} onClick={() => fileRef.current?.click()}><Upload className="h-3.5 w-3.5" /> นำเข้า Excel</Button>
          <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setForm({ ...EMPTY })}><UserPlus className="h-3.5 w-3.5" /> เพิ่มพนักงาน</Button>
        </div>
      </div>

      {/* table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3">ชื่อ-สกุล</th>
              <th className="px-4 py-3">รหัส</th>
              <th className="px-4 py-3">แผนก</th>
              <th className="hidden px-4 py-3 md:table-cell">อุปกรณ์/เบิก</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">ไม่พบพนักงาน</td></tr>
            ) : filtered.map((e) => (
              <tr key={e.id} className={`border-b border-border/50 hover:bg-foreground/[0.02] ${!e.isActive ? "opacity-50" : ""}`}>
                <td className="px-4 py-2.5 font-medium text-foreground">{e.fullName}{e.email && <div className="text-[11px] text-muted-foreground">{e.email}</div>}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{e.employeeCode ?? "-"}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{e.departmentName ?? "-"}</td>
                <td className="hidden px-4 py-2.5 text-xs text-muted-foreground md:table-cell">{e.assetCount} ชิ้น · เบิก {e.issueCount}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-md px-2 py-0.5 text-[11px] ${e.isActive ? "bg-emerald-500/15 text-emerald-500" : "bg-muted text-muted-foreground"}`}>{e.isActive ? "ใช้งาน" : "ปิด"}</span>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center justify-end gap-0.5">
                    <button onClick={() => setForm({ id: e.id, fullName: e.fullName, employeeCode: e.employeeCode ?? "", email: e.email ?? "", departmentId: e.departmentId ?? "" })}
                      className="rounded p-1.5 text-muted-foreground hover:text-foreground" title="แก้ไข"><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => toggle(e)} className="rounded p-1.5 text-muted-foreground hover:text-amber-500" title={e.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}><Power className="h-3.5 w-3.5" /></button>
                    <button onClick={() => del(e)} className="rounded p-1.5 text-muted-foreground hover:text-destructive" title="ลบ"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* add/edit dialog */}
      <Dialog open={form != null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "แก้ไขพนักงาน" : "เพิ่มพนักงาน"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3">
              <div className="grid gap-1.5"><Label>ชื่อ-สกุล *</Label><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5"><Label>รหัสพนักงาน</Label><Input value={String(form.employeeCode)} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} /></div>
                <div className="grid gap-1.5"><Label>Email</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              </div>
              <div className="grid gap-1.5">
                <Label>แผนก</Label>
                <Select value={String(form.departmentId)} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setForm(null)} disabled={pending}><X className="mr-1 h-3.5 w-3.5" /> ยกเลิก</Button>
            <Button variant="primary" onClick={save} disabled={pending || !form?.fullName.trim()}><Check className="mr-1 h-3.5 w-3.5" /> บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
