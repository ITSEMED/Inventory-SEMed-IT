"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Merge, Plus, Pencil, Trash2, ShieldCheck, DatabaseBackup, MapPin, MonitorSmartphone, ScrollText, UserCog, HardDrive, Ticket, Coins, Umbrella, FileSpreadsheet, QrCode, KeyRound } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { mergeDepartments, createDepartment, renameDepartment, deleteDepartment } from "@/lib/actions/masterdata";
import { backfillUserEmployees } from "@/lib/actions/users";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { roleLabel } from "@/lib/user-display";
import { PeopleDirectory, type Person } from "./people-directory";
import { KbCategoryTab, type KbCategoryRow } from "./kb-category-tab";
import { PositionTab, type PositionRow } from "./position-tab";
import { CustomFieldsTab } from "./custom-fields-tab";
import type { UserRole } from "@prisma/client";

type AppUser = {
  id: number; email: string; firstName: string | null; lastName: string | null; jobTitle: string | null; phone: string | null;
  photoUrl: string | null; role: UserRole; isActive: boolean; createdAt: string;
  employeeCode: string | null;
  ownedAssets: number | null; disbursed: number | null;
  assets: { id: number; tag: string; type: string; model: string; serial: string }[];
  team: string | null; level: string | null;
};
export type EmpCard = {
  id: number; empId: string; name: string; nickname: string | null; code: string | null; email: string | null; phone: string | null;
  jobTitle: string | null; m365Plan: string | null; currentSystems: string[]; departmentId: number | null; departmentName: string | null;
  photoUrl: string | null; isActive: boolean; assetCount: number; issueCount: number;
  assets: { id: number; tag: string; type: string; model: string; serial: string }[];
};
type NamedItem = { id: number; name: string; sub?: string; code?: string; assetCount?: number; employeeCount?: number };

function Tabs({ tabs, active, onChange }: { tabs: { k: string; l: string }[]; active: string; onChange: (k: string) => void }) {
  return (
    // แท็บมีได้ถึง 7 อัน — จอแคบล้นขอบขวาจนอ่านไม่ครบ ให้เลื่อนแนวนอนได้และห้ามบีบปุ่ม
    // scroll-fade-x บอกใบ้ด้วยภาพว่ายังเลื่อนต่อได้ (เดิมล้นขอบเงียบ ๆ ไม่มีสัญญาณอะไรเลย)
    <div className="flex gap-1.5 overflow-x-auto border-b border-border scroll-fade-x" role="tablist" aria-label="แท็บตั้งค่าระบบ" tabIndex={0}>
      {tabs.map((t) => (
        <button key={t.k} role="tab" aria-selected={active === t.k} onClick={() => onChange(t.k)}
          className={`flex min-h-11 shrink-0 items-center whitespace-nowrap px-4 py-2 text-sm transition-all ${active === t.k ? "neb-tab-active" : "neb-tab"}`}>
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
    id: u.id, code: u.employeeCode ?? u.email.split("@")[0], employeeCode: u.employeeCode, name,
    subtitle: u.jobTitle || roleLabel(u.role), role: u.jobTitle ?? "", dept: "", departmentId: null,
    email: u.email, phone: u.phone ?? "", permLabel: roleLabel(u.role), isAdmin: u.role === "admin", isActive: u.isActive,
    deviceCount: u.ownedAssets ?? 0, disbursed: u.disbursed, photoUrl: u.photoUrl, assets: u.assets,
    userRole: u.role, firstName: u.firstName, lastName: u.lastName, team: u.team, level: u.level,
  };
}
function empToPerson(e: EmpCard): Person {
  return {
    id: e.id, code: e.empId, employeeCode: e.code, name: e.name, nickname: e.nickname,
    subtitle: [e.jobTitle, e.departmentName].filter(Boolean).join(" · "),
    role: e.jobTitle ?? "", dept: e.departmentName ?? "", departmentId: e.departmentId,
    email: e.email ?? "", phone: e.phone ?? "", permLabel: "พนักงาน", isAdmin: false, isActive: e.isActive,
    deviceCount: e.assetCount, disbursed: e.issueCount, photoUrl: e.photoUrl, assets: e.assets,
    firstName: null, lastName: null, m365Plan: e.m365Plan, currentSystems: e.currentSystems,
  };
}

function MergeTab({ items }: { items: NamedItem[] }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [from, setFrom] = useState<NamedItem | null>(null);   // รวม (merge) — ต้นทาง
  const [toId, setToId] = useState("");
  const [edit, setEdit] = useState<NamedItem | null>(null);   // แก้ไข (null = ปิด)
  const [adding, setAdding] = useState(false);                // เพิ่มแผนก
  const [form, setForm] = useState({ name: "", code: "" });
  const [del, setDel] = useState<NamedItem | null>(null);     // ยืนยันลบ
  const filtered = items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase()) || (i.code ?? "").toLowerCase().includes(q.toLowerCase()));

  const openAdd = () => { setForm({ name: "", code: "" }); setAdding(true); };
  const openEdit = (i: NamedItem) => { setForm({ name: i.name, code: i.code ?? "" }); setEdit(i); };
  const closeForm = () => { setAdding(false); setEdit(null); };

  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDeptFormDirty = (adding || !!edit) && (form.name !== (edit?.name ?? "") || form.code !== (edit?.code ?? ""));
  const guardCloseDeptForm = useUnsavedChangesGuard(isDeptFormDirty, confirm);
  const isMergeDirty = !!from && toId !== "";
  const guardCloseMerge = useUnsavedChangesGuard(isMergeDirty, confirm);

  function submitDeptForm(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = edit
        ? await renameDepartment({ id: edit.id, name: form.name, code: form.code })
        : await createDepartment({ name: form.name, code: form.code });
      if (r.ok) { toast.success(edit ? "บันทึกแล้ว" : "เพิ่มแผนกแล้ว"); closeForm(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function submitMerge(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await mergeDepartments({ fromId: from!.id, toId: Number(toId) });
      if (r.ok) { toast.success("รวมเรียบร้อย"); setFrom(null); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">จัดการแผนก: เพิ่ม แก้ไข ลบ หรือรวมแผนกซ้ำ (การรวมจะย้ายอุปกรณ์/ประวัติทั้งหมดให้อัตโนมัติ)</p>
        <Button size="sm" className="shrink-0 gap-1" onClick={openAdd}><Plus className="h-4 w-4" /> เพิ่มแผนก</Button>
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา..." className="max-w-xs" />
      <Card className="max-h-96 overflow-y-auto">
        {/* จอแคบ (มือถือ): ปุ่มแก้ไข/รวม/ลบ 3 ปุ่มพร้อมข้อความกว้างเกินแถวเสมอ เดิมไม่มี overflow-x-auto
            ที่นี่เลย ปุ่ม "ลบ" เลยโดนตัดพ้นขอบจอไปเงียบ ๆ กดไม่ถึง — ครอบด้วย scroll ได้ + ลดเหลือไอคอน
            ล้วนบนจอแคบ (< sm) ตัดข้อความออกเพื่อให้ไม่ต้องเลื่อนเลยในเคสส่วนใหญ่ */}
        <div className="overflow-x-auto scroll-fade-x">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border">
            {filtered.map((i) => (
              <tr key={i.id} className="transition-colors hover:bg-primary/[0.05] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.5)]">
                <td className="px-4 py-2 text-xs">
                  {i.code && <span className="mr-2 font-mono text-xs text-primary">{i.code}</span>}
                  {i.name}{i.sub && <span className="ml-2 text-xs text-muted-foreground">{i.sub}</span>}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  {/* ข้อความ hidden sm:inline ล้วน ๆ ไม่มี aria-label จะเหลือแค่ไอคอนไม่มีชื่อในสาย
                      accessibility บนมือถือ (title ไม่ใช่ accessible name ที่เชื่อถือได้ทุก screen reader) */}
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => openEdit(i)} aria-label="แก้ไข"><Pencil className="h-3 w-3" /> <span className="hidden sm:inline">แก้ไข</span></Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => { setFrom(i); setToId(""); }} aria-label="รวม"><Merge className="h-3 w-3" /> <span className="hidden sm:inline">รวม</span></Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs text-destructive hover:text-destructive" onClick={() => setDel(i)} aria-label="ลบ"><Trash2 className="h-3 w-3" /> <span className="hidden sm:inline">ลบ</span></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </Card>

      {/* เพิ่ม / แก้ไข แผนก */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardCloseDeptForm(o, (v) => { if (!v) closeForm(); }); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit ? `แก้ไขแผนก “${edit.name}”` : "เพิ่มแผนกใหม่"}</DialogTitle></DialogHeader>
          <form onSubmit={submitDeptForm} className="contents">
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">รหัสแผนก</label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="เช่น 10, 21" maxLength={10} className="font-mono" />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">ชื่อแผนก</label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="ชื่อแผนก" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardCloseDeptForm(false, (v) => { if (!v) closeForm(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" disabled={pending || !form.name.trim() || !form.code.trim()}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ยืนยันลบ */}
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>ลบแผนก “{del?.name}”?</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            {del && ((del.assetCount ?? 0) > 0 || (del.employeeCount ?? 0) > 0)
              ? `แผนกนี้มี ${del.assetCount ?? 0} อุปกรณ์ · ${del.employeeCount ?? 0} พนักงาน — ต้องย้าย/รวมออกก่อนจึงจะลบได้`
              : "การลบนี้ย้อนกลับไม่ได้"}
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending} onClick={() => start(async () => {
              const r = await deleteDepartment(del!.id);
              if (r.ok) { toast.success("ลบแล้ว"); setDel(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* รวมแผนกซ้ำ */}
      <Dialog open={!!from} onOpenChange={(o) => { if (!pending) guardCloseMerge(o, (v) => { if (!v) setFrom(null); }); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>รวม “{from?.name}” เข้ากับ</DialogTitle></DialogHeader>
          <form onSubmit={submitMerge} className="contents">
          <Select value={toId} onChange={(e) => setToId(e.target.value)}>
            <option value="">— เลือกปลายทาง —</option>
            {items.filter((i) => i.id !== from?.id).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </Select>
          <p className="text-xs text-muted-foreground">“{from?.name}” จะถูกลบ และทุกอย่างย้ายไปปลายทาง</p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardCloseMerge(false, (v) => { if (!v) setFrom(null); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="destructive" disabled={pending || !toId}>ยืนยันรวม</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}

export function SettingsClient({ role, users, employees, departments, categories, kbCategories, positions }: {
  role: UserRole | null;
  users: AppUser[];
  employees: EmpCard[];
  departments: NamedItem[];
  categories: { code: string; nameTh: string }[];
  kbCategories: KbCategoryRow[];
  positions: PositionRow[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const isAdmin = role === "admin";
  // "vendor" ไม่อยู่ในลิสต์แล้ว — ผู้จำหน่ายย้ายไปหน้า /vendors ทั้งหมด (มี redirect จาก ?tab=vendor ใน next.config)
  const VALID = ["users", "emp", "dept", "position", "kbcat", "customfields", "system"];
  const urlTab = params.get("tab");
  const tab = urlTab && VALID.includes(urlTab) ? urlTab : "users";
  // ผูก tab กับ URL (?tab=) → กดย้อนกลับจากหน้าย่อยระบบแล้วกลับมาแท็บเดิม
  const setTab = (k: string) => router.replace(`/settings?tab=${k}`, { scroll: false });
  const deptOpts = departments.map((d) => ({ id: d.id, name: d.name }));
  const positionNames = positions.map((p) => p.name);

  return (
    <div className="space-y-4">
      <Tabs active={tab} onChange={setTab} tabs={[{ k: "users", l: "ผู้ใช้งาน" }, { k: "emp", l: "พนักงาน" }, { k: "dept", l: "แผนก" }, { k: "position", l: "ตำแหน่งงาน" }, ...(isAdmin ? [{ k: "kbcat", l: "หมวดคลังความรู้" }, { k: "customfields", l: "ช่องเพิ่มเติม" }, { k: "system", l: "ระบบ" }] : [])]} />
      {tab === "users" && (isAdmin
        ? <div className="space-y-3"><BackfillBar /><PeopleDirectory kind="user" people={users.map(userToPerson)} departments={deptOpts} jobTitles={positionNames} /></div>
        : <p className="p-4 text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการผู้ใช้ได้</p>)}
      {tab === "emp" && <PeopleDirectory kind="employee" people={employees.map(empToPerson)} departments={deptOpts} jobTitles={positionNames} />}
      {tab === "dept" && <MergeTab items={departments} />}
      {tab === "position" && <PositionTab positions={positions} />}
      {tab === "kbcat" && isAdmin && <KbCategoryTab categories={kbCategories} />}
      {tab === "customfields" && isAdmin && <CustomFieldsTab categories={categories} />}
      {tab === "system" && isAdmin && <SystemTab />}
    </div>
  );
}

function BackfillBar() {
  const [pending, start] = useTransition();
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <UserCog className="h-4 w-4 text-primary" />
        ผูกผู้ใช้เว็บทุกคนเข้ากับทะเบียนพนักงาน และออกรหัสพนักงาน (EMP-#####) ให้อัตโนมัติ — ทำให้พวกเขาปรากฏในแท็บพนักงานพร้อมรหัส
      </p>
      <Button size="sm" className="shrink-0 gap-1" disabled={pending} onClick={() => start(async () => {
        const r = await backfillUserEmployees();
        if (r.ok) toast.success(`เรียบร้อย — ผูกใหม่ ${r.linked ?? 0} ราย · ออกรหัส ${r.coded ?? 0} รหัส`);
        else toast.error(r.error ?? "ผิดพลาด");
      })}>
        <UserCog className="h-4 w-4" /> ผูกผู้ใช้↔พนักงาน + ออกรหัส
      </Button>
    </Card>
  );
}

const SYSTEM_LINKS: { href: string; label: string; desc: string; icon: typeof ShieldCheck }[] = [
  { href: "/settings/permissions", label: "สิทธิ์การใช้งาน", desc: "กำหนดว่าแต่ละบทบาททำอะไรได้", icon: ShieldCheck },
  { href: "/settings/access-approval", label: "สายอนุมัติสิทธิ์ใช้งานระบบ", desc: "ลำดับผู้อนุมัติ · ระบบที่ขอได้ · เช็คลิสต์งาน IT (FM-IT-01/10)", icon: KeyRound },
  { href: "/settings/ticket-system", label: "ตั้งค่าระบบ Ticket", desc: "SLA · ไฟล์แนบ · การแจ้งเตือน · ป้ายสถานะ", icon: Ticket },
  // ย้ายมาจากเมนูข้าง (กลุ่ม "Ticket Support") ตอนยุบเมนู — เป็นหน้าตั้งค่า ไม่ใช่หน้าทำงานประจำวัน
  { href: "/settings/ticket-form", label: "ตั้งค่าฟอร์ม Ticket", desc: "ฟิลด์ที่ผู้แจ้งต้องกรอกในฟอร์มแจ้งปัญหา", icon: Ticket },
  // ย้ายมาจากเมนูข้าง (กลุ่ม "ภาพรวม") — เป็นหน้า public สำหรับติด QR ไม่ใช่เมนูใช้งานประจำวัน
  { href: "/service", label: "SEMed IT Services (QR)", desc: "หน้ารวมบริการ IT สำหรับติด QR ให้พนักงานสแกน", icon: QrCode },
  { href: "/settings/trash", label: "ถังขยะ (กู้คืน)", desc: "กู้คืนพนักงาน/แผนก/ซอฟต์แวร์ที่ลบ", icon: Trash2 },
  { href: "/settings/backup", label: "สำรองข้อมูล", desc: "สำรอง/กู้คืนฐานข้อมูล + Discord", icon: DatabaseBackup },
  { href: "/settings/sites", label: "พิกัด GPS สาขา", desc: "ตำแหน่งอาคารบนแผนที่", icon: MapPin },
  { href: "/sessions", label: "การจัดการเซสชัน", desc: "ดู/เตะเซสชันผู้ใช้", icon: MonitorSmartphone },
  { href: "/logs", label: "บันทึกการใช้งาน (Log)", desc: "ประวัติการกระทำทั้งระบบ", icon: ScrollText },
  { href: "/settings/storage", label: "พื้นที่จัดเก็บไฟล์", desc: "การใช้พื้นที่ media + backup (โควตา 1 GB)", icon: HardDrive },
  { href: "/settings/lifecycle", label: "อายุใช้งานอุปกรณ์", desc: "กำหนดอายุใช้งานมาตรฐาน (ปี) ต่อหมวด สำหรับคำนวณค่าเสื่อม", icon: Coins },
  { href: "/settings/leave-quota", label: "โควตาวันลา", desc: "กำหนดจำนวนวันลามาตรฐานต่อปี ต่อประเภท สำหรับ IT Performance Board", icon: Umbrella },
  { href: "/settings/bulk-import", label: "ส่งออก/นำเข้าอุปกรณ์+พนักงาน", desc: "ส่งออกเป็น Excel แก้ไขนอกระบบ แล้วนำเข้ากลับเป็นการอัปเดตของเดิม", icon: FileSpreadsheet },
];

function SystemTab() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {SYSTEM_LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="surface surface-interactive group flex items-start gap-3 rounded-2xl p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-gradient-to-br from-primary/25 to-violet/5 text-primary shadow-[0_0_16px_-4px_hsl(var(--primary)/0.5)]">
            <l.icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground group-hover:text-primary">{l.label}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{l.desc}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
