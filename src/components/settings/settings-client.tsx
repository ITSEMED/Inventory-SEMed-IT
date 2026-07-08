"use client";

import { useState, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus, Merge, KeyRound, Pencil, Trash2, Camera, Loader2, BadgeCheck, ShieldCheck, CircleDot, CalendarDays } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Avatar } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { createUser, updateUser, deleteUser, setUserRole, setUserActive, resetUserPassword } from "@/lib/actions/users";
import { uploadUserPhoto } from "@/lib/actions/media";
import { mergeEmployees, mergeDepartments } from "@/lib/actions/masterdata";
import { formatDate } from "@/lib/utils";
import type { UserRole } from "@prisma/client";

type AppUser = { id: number; email: string; firstName: string | null; lastName: string | null; jobTitle: string | null; photoUrl: string | null; role: UserRole; isActive: boolean; createdAt: string };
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

export function SettingsClient({ role, users, employees, departments }: {
  role: UserRole | null;
  users: AppUser[];
  employees: NamedItem[];
  departments: NamedItem[];
}) {
  const [tab, setTab] = useState("users");
  const isAdmin = role === "admin";
  return (
    <div className="space-y-4">
      <Tabs active={tab} onChange={setTab} tabs={[{ k: "users", l: "ผู้ใช้งาน" }, { k: "emp", l: "พนักงาน" }, { k: "dept", l: "แผนก" }]} />
      {tab === "users" && <UsersTab users={users} isAdmin={isAdmin} />}
      {tab === "emp" && <MergeTab items={employees} kind="employee" />}
      {tab === "dept" && <MergeTab items={departments} kind="department" />}
    </div>
  );
}
