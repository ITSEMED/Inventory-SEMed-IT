"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Merge } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { mergeDepartments } from "@/lib/actions/masterdata";
import { roleLabel } from "@/lib/user-display";
import { PeopleDirectory, type Person } from "./people-directory";
import type { UserRole } from "@prisma/client";

type AppUser = {
  id: number; email: string; firstName: string | null; lastName: string | null; jobTitle: string | null; phone: string | null;
  photoUrl: string | null; role: UserRole; isActive: boolean; createdAt: string;
  ownedAssets: number | null; disbursed: number | null;
};
export type EmpCard = {
  id: number; empId: string; name: string; code: string | null; email: string | null; phone: string | null;
  jobTitle: string | null; departmentId: number | null; departmentName: string | null;
  photoUrl: string | null; isActive: boolean; assetCount: number; issueCount: number;
  assets: { tag: string; type: string; model: string; serial: string }[];
};
type NamedItem = { id: number; name: string; sub?: string };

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

// ── mappers → Person (ดีไซน์การ์ดรูปเต็ม) ──
function userToPerson(u: AppUser): Person {
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email.split("@")[0];
  return {
    id: u.id, code: u.email.split("@")[0], name,
    subtitle: u.jobTitle || roleLabel(u.role), role: u.jobTitle ?? "", dept: "", departmentId: null,
    email: u.email, phone: u.phone ?? "", permLabel: roleLabel(u.role), isAdmin: u.role === "admin", isActive: u.isActive,
    deviceCount: u.ownedAssets ?? 0, disbursed: u.disbursed, photoUrl: u.photoUrl, assets: [],
    userRole: u.role, firstName: u.firstName, lastName: u.lastName,
  };
}
function empToPerson(e: EmpCard): Person {
  return {
    id: e.id, code: e.empId, name: e.name,
    subtitle: [e.jobTitle, e.departmentName].filter(Boolean).join(" · "),
    role: e.jobTitle ?? "", dept: e.departmentName ?? "", departmentId: e.departmentId,
    email: e.email ?? "", phone: e.phone ?? "", permLabel: "พนักงาน", isAdmin: false, isActive: e.isActive,
    deviceCount: e.assetCount, disbursed: e.issueCount, photoUrl: e.photoUrl, assets: e.assets,
    firstName: null, lastName: null,
  };
}

function MergeTab({ items }: { items: NamedItem[] }) {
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
              const r = await mergeDepartments({ fromId: from!.id, toId: Number(toId) });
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
  employees: EmpCard[];
  departments: NamedItem[];
}) {
  const [tab, setTab] = useState("users");
  const isAdmin = role === "admin";
  const deptOpts = departments.map((d) => ({ id: d.id, name: d.name }));

  return (
    <div className="space-y-4">
      <Tabs active={tab} onChange={setTab} tabs={[{ k: "users", l: "ผู้ใช้งาน" }, { k: "emp", l: "พนักงาน" }, { k: "dept", l: "แผนก" }]} />
      {tab === "users" && (isAdmin
        ? <PeopleDirectory kind="user" people={users.map(userToPerson)} departments={deptOpts} />
        : <p className="p-4 text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการผู้ใช้ได้</p>)}
      {tab === "emp" && <PeopleDirectory kind="employee" people={employees.map(empToPerson)} departments={deptOpts} />}
      {tab === "dept" && <MergeTab items={departments} />}
    </div>
  );
}
