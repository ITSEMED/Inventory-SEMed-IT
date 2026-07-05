"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { UserPlus, Merge, KeyRound } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { createUser, setUserRole, setUserActive, resetUserPassword } from "@/lib/actions/users";
import { mergeEmployees, mergeDepartments } from "@/lib/actions/masterdata";
import type { UserRole } from "@prisma/client";

type AppUser = { id: number; email: string; fullName: string | null; role: UserRole; isActive: boolean };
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

function UsersTab({ users, isAdmin }: { users: AppUser[]; isAdmin: boolean }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [nf, setNf] = useState({ email: "", password: "", fullName: "", role: "staff" as UserRole });
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pw, setPw] = useState("");

  if (!isAdmin) return <p className="p-4 text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการผู้ใช้ได้</p>;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}><UserPlus className="h-3.5 w-3.5" /> เพิ่มผู้ใช้</Button>
      </div>
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border bg-foreground/[0.03] text-[11px] uppercase text-muted-foreground">
            <th className="px-4 py-2 text-left">อีเมล</th><th className="px-4 py-2 text-left">ชื่อ</th>
            <th className="px-4 py-2 text-left">สิทธิ์</th><th className="px-4 py-2 text-left">สถานะ</th><th className="px-4 py-2" />
          </tr></thead>
          <tbody className="divide-y divide-border">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-foreground/[0.02]">
                <td className="px-4 py-2 text-xs">{u.email}</td>
                <td className="px-4 py-2 text-xs">{u.fullName ?? "-"}</td>
                <td className="px-4 py-2">
                  <Select value={u.role} className="h-8 w-32 text-xs" disabled={pending}
                    onChange={(e) => start(async () => { const r = await setUserRole({ id: u.id, role: e.target.value as UserRole }); r.ok ? toast.success("เปลี่ยนสิทธิ์แล้ว") : toast.error(r.error ?? "ผิดพลาด"); })}>
                    {(["admin", "staff", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </Select>
                </td>
                <td className="px-4 py-2">
                  <button className={`text-xs ${u.isActive ? "text-emerald-500" : "text-muted-foreground"}`} disabled={pending}
                    onClick={() => start(async () => { const r = await setUserActive({ id: u.id, isActive: !u.isActive }); if (!r.ok) toast.error(r.error ?? "ผิดพลาด"); })}>
                    {u.isActive ? "ใช้งาน" : "ปิด"}
                  </button>
                </td>
                <td className="px-4 py-2 text-right">
                  <Button variant="ghost" size="sm" className="gap-1 text-[11px]" onClick={() => { setPwFor(u.email); setPw(""); }}><KeyRound className="h-3 w-3" /> รีเซ็ตรหัส</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>เพิ่มผู้ใช้ใหม่</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5"><Label>อีเมล</Label><Input type="email" value={nf.email} onChange={(e) => setNf({ ...nf, email: e.target.value })} placeholder="name@semed.co.th" /></div>
            <div className="grid gap-1.5"><Label>ชื่อ</Label><Input value={nf.fullName} onChange={(e) => setNf({ ...nf, fullName: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label>รหัสผ่านเริ่มต้น</Label><Input value={nf.password} onChange={(e) => setNf({ ...nf, password: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label>สิทธิ์</Label>
                <Select value={nf.role} onChange={(e) => setNf({ ...nf, role: e.target.value as UserRole })}>
                  {(["staff", "admin", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending} onClick={() => start(async () => {
              const r = await createUser(nf); if (r.ok) { toast.success("เพิ่มผู้ใช้แล้ว"); setOpen(false); setNf({ email: "", password: "", fullName: "", role: "staff" }); } else toast.error(r.error ?? "ผิดพลาด");
            })}>เพิ่ม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
