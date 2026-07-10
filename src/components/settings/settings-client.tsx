"use client";

import { useState, useRef, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, Merge, KeyRound, Pencil, Trash2, Camera, Loader2, BadgeCheck, ShieldCheck, CircleDot, CalendarDays, Boxes, ArrowUpFromLine, Upload, Download, Search, Power, History, Phone, Building2, List, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Avatar } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { createUser, updateUser, deleteUser, setUserRole, setUserActive, resetUserPassword } from "@/lib/actions/users";
import { uploadUserPhoto, uploadEmployeePhoto } from "@/lib/actions/media";
import { mergeEmployees, mergeDepartments, createEmployee, updateEmployee, deleteEmployee, setEmployeeActive, importEmployees, getEmployeeHistory } from "@/lib/actions/masterdata";
import { formatDate } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

type AppUser = { id: number; email: string; firstName: string | null; lastName: string | null; jobTitle: string | null; photoUrl: string | null; role: UserRole; isActive: boolean; createdAt: string; ownedAssets: number | null; disbursed: number | null };
type EmpAsset = { tag: string; type: string; model: string; serial: string };
export type EmpCard = {
  id: number; empId: string; name: string; code: string | null; email: string | null; phone: string | null;
  jobTitle: string | null; departmentId: number | null; departmentName: string | null;
  photoUrl: string | null; isActive: boolean; assetCount: number; issueCount: number; assets: EmpAsset[];
};
type NamedItem = { id: number; name: string; sub?: string };

const ROLE_LABEL: Record<UserRole, string> = { admin: "ผู้ดูแล", staff: "เจ้าหน้าที่", viewer: "ดูอย่างเดียว" };

function Tabs({ tabs, active, onChange }: { tabs: { k: string; l: string }[]; active: string; onChange: (k: string) => void }) {
  return (
    <div className="flex gap-1.5 border-b border-border">
      {tabs.map((t) => (
        <button key={t.k} onClick={() => onChange(t.k)}
          className={`px-4 py-2 text-sm transition-all ${active === t.k ? "border-b-2 border-primary font-semibold text-primary" : "text-muted-foreground hover:text-foreground"}`}>
          {t.l}
        </button>
      ))}
    </div>
  );
}

const EMPTY_ADD = { email: "", password: "", firstName: "", lastName: "", jobTitle: "", role: "staff" as UserRole };

function UsersTab({ users, isAdmin }: { users: AppUser[]; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [nf, setNf] = useState(EMPTY_ADD);
  const [editUser, setEditUser] = useState<AppUser | null>(null);
  const [ef, setEf] = useState({ firstName: "", lastName: "", jobTitle: "", role: "staff" as UserRole });
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pw, setPw] = useState("");

  if (!isAdmin) return <p className="p-4 text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการผู้ใช้ได้</p>;

  const openEdit = (u: AppUser) => {
    setEditUser(u);
    setEf({ firstName: u.firstName ?? "", lastName: u.lastName ?? "", jobTitle: u.jobTitle ?? "", role: u.role });
  };
  const del = (u: AppUser) => {
    if (!confirm(`ลบผู้ใช้ "${u.email}"? การลบจะเอาบัญชีออกจากระบบถาวร`)) return;
    start(async () => { const r = await deleteUser({ id: u.id }); if (r.ok) { toast.success("ลบผู้ใช้แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}><UserPlus className="h-3.5 w-3.5" /> เพิ่มผู้ใช้</Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {users.map((u) => (
          <UserCard key={u.id} u={u} pending={pending} start={start}
            onEdit={() => openEdit(u)} onResetPw={() => { setPwFor(u.email); setPw(""); }} onDelete={() => del(u)} />
        ))}
        {users.length === 0 && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">ยังไม่มีผู้ใช้งาน</p>}
      </div>

      {/* เพิ่มผู้ใช้ */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>เพิ่มผู้ใช้ใหม่</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5"><Label>อีเมล</Label><Input type="email" value={nf.email} onChange={(e) => setNf({ ...nf, email: e.target.value })} placeholder="name@semed.co.th" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label>ชื่อจริง</Label><Input value={nf.firstName} onChange={(e) => setNf({ ...nf, firstName: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label>นามสกุล</Label><Input value={nf.lastName} onChange={(e) => setNf({ ...nf, lastName: e.target.value })} /></div>
            </div>
            <div className="grid gap-1.5"><Label>ตำแหน่งงาน</Label><Input value={nf.jobTitle} onChange={(e) => setNf({ ...nf, jobTitle: e.target.value })} placeholder="เช่น เจ้าหน้าที่เทคโนโลยีสารสนเทศ" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label>รหัสผ่านเริ่มต้น</Label><Input value={nf.password} onChange={(e) => setNf({ ...nf, password: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label>สิทธิ์</Label>
                <Select value={nf.role} onChange={(e) => setNf({ ...nf, role: e.target.value as UserRole })}>
                  {(["staff", "admin", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </Select>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">เพิ่มรูปบุคคลได้หลังสร้างผู้ใช้ (กดปุ่มกล้องบนการ์ด)</p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending} onClick={() => start(async () => {
              const r = await createUser(nf); if (r.ok) { toast.success("เพิ่มผู้ใช้แล้ว"); setOpen(false); setNf(EMPTY_ADD); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
            })}>เพิ่ม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* แก้ไขผู้ใช้ */}
      <Dialog open={!!editUser} onOpenChange={(o) => !o && setEditUser(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>แก้ไขผู้ใช้ — {editUser?.email}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label>ชื่อจริง</Label><Input value={ef.firstName} onChange={(e) => setEf({ ...ef, firstName: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label>นามสกุล</Label><Input value={ef.lastName} onChange={(e) => setEf({ ...ef, lastName: e.target.value })} /></div>
            </div>
            <div className="grid gap-1.5"><Label>ตำแหน่งงาน</Label><Input value={ef.jobTitle} onChange={(e) => setEf({ ...ef, jobTitle: e.target.value })} /></div>
            <div className="grid gap-1.5"><Label>สิทธิ์</Label>
              <Select value={ef.role} onChange={(e) => setEf({ ...ef, role: e.target.value as UserRole })}>
                {(["staff", "admin", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditUser(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending} onClick={() => editUser && start(async () => {
              const r = await updateUser({ id: editUser.id, ...ef }); if (r.ok) { toast.success("บันทึกแล้ว"); setEditUser(null); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
            })}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* รีเซ็ตรหัส */}
      <Dialog open={!!pwFor} onOpenChange={(o) => !o && setPwFor(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>รีเซ็ตรหัสผ่าน — {pwFor}</DialogTitle></DialogHeader>
          <div className="grid gap-1.5"><Label>รหัสผ่านใหม่</Label><Input value={pw} onChange={(e) => setPw(e.target.value)} /></div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPwFor(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending || pw.length < 6} onClick={() => start(async () => {
              const r = await resetUserPassword({ email: pwFor!, password: pw }); if (r.ok) { toast.success("รีเซ็ตรหัสแล้ว"); setPwFor(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ icon: Icon, label, value, valueClass }: { icon: typeof ShieldCheck; label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-0.5 px-2 py-2.5 text-center">
      <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      <span className={`truncate text-[11px] font-semibold ${valueClass ?? "text-foreground"}`}>{value}</span>
      <span className="text-[9px] uppercase tracking-wider text-muted-foreground">{label}</span>
    </div>
  );
}

function UserCard({ u, pending, start, onEdit, onResetPw, onDelete }: {
  u: AppUser; pending: boolean; start: (fn: () => Promise<void>) => void;
  onEdit: () => void; onResetPw: () => void; onDelete: () => void;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email.split("@")[0];

  function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    setUploading(true);
    (async () => {
      const r = await uploadUserPhoto(u.id, fd);
      if (r.ok) { toast.success("อัปโหลดรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "อัปโหลดไม่สำเร็จ");
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    })();
  }

  return (
    <Card className="surface-interactive flex flex-col overflow-hidden p-0">
      {/* hero */}
      <div className="flex items-start gap-3 border-b border-border bg-gradient-to-br from-primary/[0.07] via-card to-card p-4">
        <div className="relative shrink-0">
          <Avatar src={u.photoUrl} name={name} email={u.email} size={56} className="text-base" />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
            className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            title="อัปโหลดรูป" aria-label="อัปโหลดรูปผู้ใช้">
            {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Camera className="h-3 w-3" />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-semibold text-foreground">{name}</p>
            <BadgeCheck className={`h-4 w-4 shrink-0 ${u.role === "admin" ? "text-primary" : "text-muted-foreground/60"}`} aria-hidden="true" />
          </div>
          {u.jobTitle && <p className="truncate text-[11px] text-primary/80">{u.jobTitle}</p>}
          <p className="truncate text-[11px] text-muted-foreground">{u.email}</p>
        </div>
      </div>

      {/* stat row */}
      <div className="grid grid-cols-3 divide-x divide-border border-b border-border">
        <Stat icon={ShieldCheck} label="สิทธิ์" value={ROLE_LABEL[u.role]} valueClass={u.role === "admin" ? "text-primary" : undefined} />
        <Stat icon={CircleDot} label="สถานะ" value={u.isActive ? "ใช้งาน" : "ปิด"} valueClass={u.isActive ? "text-emerald-500" : "text-muted-foreground"} />
        <Stat icon={CalendarDays} label="เข้าร่วม" value={formatDate(u.createdAt)} />
      </div>

      {/* อุปกรณ์/การเบิก (ถ้าผูกกับพนักงาน email เดียวกัน) */}
      {u.ownedAssets != null && (
        <div className="flex items-center gap-4 border-b border-border bg-foreground/[0.015] px-4 py-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Boxes className="h-3.5 w-3.5 text-primary/70" /> ถืออุปกรณ์ <b className="text-foreground">{u.ownedAssets}</b> ชิ้น</span>
          <span className="inline-flex items-center gap-1.5"><ArrowUpFromLine className="h-3.5 w-3.5 text-primary/70" /> เบิก <b className="text-foreground">{u.disbursed ?? 0}</b> ครั้ง</span>
        </div>
      )}

      {/* controls */}
      <div className="flex flex-col gap-2 p-4">
        <div className="flex items-center gap-2">
          <Select value={u.role} className="h-8 flex-1 text-xs" disabled={pending}
            onChange={(e) => start(async () => { const r = await setUserRole({ id: u.id, role: e.target.value as UserRole }); r.ok ? toast.success("เปลี่ยนสิทธิ์แล้ว") : toast.error(r.error ?? "ผิดพลาด"); })}>
            {(["admin", "staff", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
          <button className={`shrink-0 rounded-lg border px-2 py-1.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${u.isActive ? "border-emerald-500/30 text-emerald-500" : "border-border text-muted-foreground"}`} disabled={pending}
            aria-pressed={u.isActive}
            onClick={() => start(async () => { const r = await setUserActive({ id: u.id, isActive: !u.isActive }); if (!r.ok) toast.error(r.error ?? "ผิดพลาด"); })}>
            {u.isActive ? "ใช้งาน" : "ปิด"}
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" className="flex-1 gap-1 text-[11px]" onClick={onEdit}><Pencil className="h-3 w-3" /> แก้ไข</Button>
          <Button variant="ghost" size="sm" className="gap-1 text-[11px]" onClick={onResetPw}><KeyRound className="h-3 w-3" /> รหัส</Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:bg-destructive/10" onClick={onDelete} title="ลบผู้ใช้"><Trash2 className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
    </Card>
  );
}

function MergeTab({ items, kind }: { items: NamedItem[]; kind: "employee" | "department" }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [from, setFrom] = useState<NamedItem | null>(null);
  const [toId, setToId] = useState("");
  const filtered = items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">รวมรายการซ้ำ: เลือกตัวที่ต้องการยุบ แล้วเลือกปลายทางที่จะรวมเข้าไป (ย้ายอุปกรณ์/ประวัติทั้งหมดให้อัตโนมัติ)</p>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา..." className="max-w-xs" />
      <Card className="max-h-96 overflow-y-auto">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border">
            {filtered.map((i) => (
              <tr key={i.id} className="hover:bg-foreground/[0.02]">
                <td className="px-4 py-2 text-xs">{i.name}{i.sub && <span className="ml-2 text-[11px] text-muted-foreground">{i.sub}</span>}</td>
                <td className="px-4 py-2 text-right">
                  <Button variant="ghost" size="sm" className="gap-1 text-[11px]" onClick={() => { setFrom(i); setToId(""); }}><Merge className="h-3 w-3" /> รวม</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Dialog open={!!from} onOpenChange={(o) => !o && setFrom(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>รวม “{from?.name}” เข้ากับ</DialogTitle></DialogHeader>
          <Select value={toId} onChange={(e) => setToId(e.target.value)}>
            <option value="">— เลือกปลายทาง —</option>
            {items.filter((i) => i.id !== from?.id).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </Select>
          <p className="text-[11px] text-muted-foreground">“{from?.name}” จะถูกลบ และทุกอย่างย้ายไปปลายทาง</p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFrom(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending || !toId} onClick={() => start(async () => {
              const fn = kind === "employee" ? mergeEmployees : mergeDepartments;
              const r = await fn({ fromId: from!.id, toId: Number(toId) });
              if (r.ok) { toast.success("รวมเรียบร้อย"); setFrom(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันรวม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ══════════ Employees Tab ══════════
const EMP_EMPTY = { id: 0, name: "", code: "", email: "", phone: "", jobTitle: "", departmentId: "" };

function EmployeesTab({ employees, departments }: { employees: EmpCard[]; departments: NamedItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<typeof EMP_EMPTY | null>(null);
  const [detail, setDetail] = useState<EmpCard | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = employees.filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [e.name, e.code, e.email, e.departmentName, e.jobTitle].some((v) => (v ?? "").toLowerCase().includes(q));
  });

  const save = () => {
    if (!form) return;
    const payload = {
      fullName: form.name, employeeCode: form.code || null, email: form.email || null,
      phone: form.phone || null, jobTitle: form.jobTitle || null,
      departmentId: form.departmentId ? Number(form.departmentId) : null,
    };
    start(async () => {
      const r = form.id ? await updateEmployee({ id: form.id, ...payload }) : await createEmployee(payload);
      if (r.ok) { toast.success(form.id ? "บันทึกแล้ว" : "เพิ่มพนักงานแล้ว"); setForm(null); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const del = (e: EmpCard) => {
    if (!confirm(`ลบ "${e.name}"?`)) return;
    start(async () => { const r = await deleteEmployee(e.id); if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด"); });
  };

  const onFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const XLSX = await import("xlsx");
        const wb = XLSX.read(e.target?.result, { type: "array" });
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
        const pick = (row: Record<string, unknown>, keys: string[]) => {
          for (const k of Object.keys(row)) { const kk = k.trim().toLowerCase(); if (keys.some((t) => kk === t || kk.includes(t))) { const v = String(row[k]).trim(); if (v) return v; } }
          return "";
        };
        const rows = json.map((r) => ({
          fullName: pick(r, ["ชื่อ", "fullname", "name", "ชื่อ-สกุล", "ชื่อสกุล"]),
          employeeCode: pick(r, ["รหัส", "code", "employeecode", "empcode", "รหัสพนักงาน"]),
          email: pick(r, ["email", "อีเมล", "e-mail"]),
          department: pick(r, ["แผนก", "department", "dept", "หน่วยงาน"]),
        })).filter((r) => r.fullName);
        if (rows.length === 0) { toast.error("ไม่พบข้อมูลชื่อในไฟล์"); return; }
        start(async () => {
          const res = await importEmployees(rows);
          if (res.ok) { toast.success(`นำเข้า ${res.created} คน · ข้าม ${res.skipped}`); router.refresh(); }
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
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "employees");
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
        <span className="text-xs text-muted-foreground">{filtered.length} คน</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onFile} />
          <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={downloadTemplate}><Download className="h-3.5 w-3.5" /> เทมเพลต</Button>
          <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={pending} onClick={() => fileRef.current?.click()}><Upload className="h-3.5 w-3.5" /> นำเข้า Excel</Button>
          <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setForm({ ...EMP_EMPTY })}><UserPlus className="h-3.5 w-3.5" /> เพิ่มพนักงาน</Button>
        </div>
      </div>

      {/* cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((e) => (
          <EmployeeCard key={e.id} e={e} pending={pending} start={start}
            onEdit={() => setForm({ id: e.id, name: e.name, code: e.code ?? "", email: e.email ?? "", phone: e.phone ?? "", jobTitle: e.jobTitle ?? "", departmentId: e.departmentId ? String(e.departmentId) : "" })}
            onDetail={() => setDetail(e)} onDelete={() => del(e)} />
        ))}
        {filtered.length === 0 && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">ไม่พบพนักงาน</p>}
      </div>

      {/* add/edit dialog */}
      <Dialog open={form != null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "แก้ไขพนักงาน" : "เพิ่มพนักงานใหม่"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3">
              <div className="grid gap-1.5"><Label>ชื่อ-สกุล *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="เช่น รัชชานนท์ เสือสิงห์" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5"><Label>รหัสพนักงาน</Label><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
                <div className="grid gap-1.5"><Label>เบอร์โทร</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              </div>
              <div className="grid gap-1.5"><Label>อีเมล</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@semed.co.th" /></div>
              <div className="grid gap-1.5"><Label>ตำแหน่งงาน</Label><Input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} placeholder="เช่น เจ้าหน้าที่เทคโนโลยีสารสนเทศ" /></div>
              <div className="grid gap-1.5"><Label>แผนก</Label>
                <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
              <p className="text-[11px] text-muted-foreground">เพิ่มรูปพนักงานได้หลังบันทึก (กดปุ่มกล้องบนการ์ด)</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setForm(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={save} disabled={pending || !form?.name.trim()}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* details dialog */}
      <EmployeeDetailDialog emp={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

function EmployeeCard({ e, pending, start, onEdit, onDetail, onDelete }: {
  e: EmpCard; pending: boolean; start: (fn: () => Promise<void>) => void;
  onEdit: () => void; onDetail: () => void; onDelete: () => void;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  function onPickPhoto(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    setUploading(true);
    (async () => {
      const r = await uploadEmployeePhoto(e.id, fd);
      if (r.ok) { toast.success("อัปโหลดรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "อัปโหลดไม่สำเร็จ");
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    })();
  }

  return (
    <Card className={`surface-interactive flex flex-col overflow-hidden p-0 ${!e.isActive ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-3 border-b border-border bg-gradient-to-br from-primary/[0.07] via-card to-card p-4">
        <div className="relative shrink-0">
          <Avatar src={e.photoUrl} name={e.name} email={e.email} size={56} className="text-base" />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
            className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow transition-colors hover:text-primary"
            title="อัปโหลดรูป" aria-label="อัปโหลดรูปพนักงาน">
            {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Camera className="h-3 w-3" />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{e.name}</p>
          <p className="font-mono text-[10px] text-muted-foreground">{e.empId}</p>
          {e.jobTitle && <p className="truncate text-[11px] text-primary/80">{e.jobTitle}</p>}
          <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground"><Building2 className="h-3 w-3" /> {e.departmentName ?? "-"}{e.phone ? <><span className="mx-1">·</span><Phone className="h-3 w-3" /> {e.phone}</> : null}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-border border-b border-border">
        <Stat icon={Boxes} label="ถืออุปกรณ์" value={`${e.assetCount}`} valueClass={e.assetCount > 0 ? "text-foreground" : "text-muted-foreground"} />
        <Stat icon={ArrowUpFromLine} label="เบิก" value={`${e.issueCount}`} />
        <Stat icon={CircleDot} label="สถานะ" value={e.isActive ? "ใช้งาน" : "ปิด"} valueClass={e.isActive ? "text-emerald-500" : "text-muted-foreground"} />
      </div>

      <div className="flex items-center gap-1.5 p-3">
        <Button variant="outline" size="sm" className="flex-1 gap-1 text-[11px]" onClick={onDetail}><List className="h-3 w-3" /> รายละเอียด</Button>
        <Button variant="ghost" size="sm" className="gap-1 text-[11px]" onClick={onEdit}><Pencil className="h-3 w-3" /> แก้ไข</Button>
        <button className="rounded-lg p-1.5 text-muted-foreground hover:text-amber-500" disabled={pending} title={e.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
          onClick={() => start(async () => { const r = await setEmployeeActive(e.id, !e.isActive); if (!r.ok) toast.error(r.error ?? "ผิดพลาด"); else router.refresh(); })}>
          <Power className="h-3.5 w-3.5" />
        </button>
        <button className="rounded-lg p-1.5 text-muted-foreground hover:text-destructive" onClick={onDelete} title="ลบ"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </Card>
  );
}

function EmployeeDetailDialog({ emp, onClose }: { emp: EmpCard | null; onClose: () => void }) {
  const [history, setHistory] = useState<{ action: string; item: string; date: string }[] | null>(null);
  const [loading, setLoading] = useState(false);
  // โหลดประวัติเมื่อเปิด
  const currentId = emp?.id;
  useEffect(() => {
    if (currentId == null) { setHistory(null); return; }
    let active = true;
    setLoading(true);
    getEmployeeHistory(currentId).then((h) => { if (active) { setHistory(h); setLoading(false); } }).catch(() => { if (active) { setHistory([]); setLoading(false); } });
    return () => { active = false; };
  }, [currentId]);

  return (
    <Dialog open={emp != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Avatar src={emp?.photoUrl} name={emp?.name} email={emp?.email} size={32} className="text-[11px]" /> {emp?.name}</DialogTitle></DialogHeader>
        {emp && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-border p-2"><p className="font-manrope text-lg font-bold text-primary">{emp.assetCount}</p><p className="text-[10px] text-muted-foreground">ถืออุปกรณ์</p></div>
              <div className="rounded-lg border border-border p-2"><p className="font-manrope text-lg font-bold text-primary">{emp.issueCount}</p><p className="text-[10px] text-muted-foreground">เบิกไปแล้ว</p></div>
              <div className="rounded-lg border border-border p-2"><p className="font-manrope text-sm font-bold">{emp.departmentName ?? "-"}</p><p className="text-[10px] text-muted-foreground">แผนก</p></div>
            </div>

            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold"><Boxes className="h-3.5 w-3.5 text-primary" /> อุปกรณ์ที่ถือครอง ({emp.assets.length})</p>
              {emp.assets.length === 0 ? <p className="text-[11px] text-muted-foreground">ไม่มีอุปกรณ์ที่ถือครอง</p> : (
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {emp.assets.map((a) => (
                    <div key={a.tag} className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-[11px]">
                      <span className="min-w-0"><span className="font-mono text-primary">{a.tag}</span> <span className="text-muted-foreground">{a.type} · {a.model}</span></span>
                      <span className="shrink-0 font-mono text-muted-foreground/70">{a.serial}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold"><History className="h-3.5 w-3.5 text-primary" /> ประวัติล่าสุด</p>
              {loading ? <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> กำลังโหลด...</p>
                : !history || history.length === 0 ? <p className="text-[11px] text-muted-foreground">ไม่มีประวัติ</p> : (
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {history.map((h, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-[11px]">
                      <span className="min-w-0 truncate"><b className="text-foreground">{h.action}</b> <span className="text-muted-foreground">{h.item}</span></span>
                      <span className="shrink-0 text-muted-foreground/70">{h.date}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        <DialogFooter><Button variant="ghost" onClick={onClose}><X className="mr-1 h-3.5 w-3.5" /> ปิด</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SettingsClient({ role, users, employees, departments }: {
  role: UserRole | null;
  users: AppUser[];
  employees: EmpCard[];
  departments: NamedItem[];
}) {
  const [tab, setTab] = useState("users");
  const isAdmin = role === "admin";
  return (
    <div className="space-y-4">
      <Tabs active={tab} onChange={setTab} tabs={[{ k: "users", l: "ผู้ใช้งาน" }, { k: "emp", l: "พนักงาน" }, { k: "dept", l: "แผนก" }]} />
      {tab === "users" && <UsersTab users={users} isAdmin={isAdmin} />}
      {tab === "emp" && <EmployeesTab employees={employees} departments={departments} />}
      {tab === "dept" && <MergeTab items={departments} kind="department" />}
    </div>
  );
}
