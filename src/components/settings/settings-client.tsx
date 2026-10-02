"use client";

import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Merge, Plus, Pencil, Trash2, ShieldCheck, DatabaseBackup, MapPin, MonitorSmartphone, ScrollText, UserCog, HardDrive, Ticket, Coins, Umbrella, FileSpreadsheet, QrCode, KeyRound, Building2, PackageSearch, Crown, LayoutDashboard, LayoutGrid, ExternalLink, Send, Bot, CalendarOff, Target, Cloud, Layers, Palette } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { mergeDepartments, createDepartment, renameDepartment, deleteDepartment } from "@/lib/actions/masterdata";
import { backfillUserEmployees } from "@/lib/actions/users";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { roleLabel } from "@/lib/user-display";
import { PeopleDirectory, type Person } from "./people-directory";
import type { RoleOption } from "./role-picker";
import { KbCategoryTab, type KbCategoryRow } from "./kb-category-tab";
import { PositionTab, type PositionRow } from "./position-tab";
import { CustomFieldsTab } from "./custom-fields-tab";
import type { UserRole } from "@prisma/client";

type AppUser = {
  id: number; email: string; firstName: string | null; lastName: string | null; jobTitle: string | null; phone: string | null;
  photoUrl: string | null; role: UserRole; roleIds: number[]; roleNames: string[]; isSystemAdmin: boolean; isActive: boolean; createdAt: string;
  employeeCode: string | null;
  ownedAssets: number | null; disbursed: number | null;
  assets: { id: number; tag: string; type: string; model: string; serial: string }[];
  team: string | null; level: string | null;
};
export type EmpCard = {
  id: number; empId: string; name: string; nickname: string | null; code: string | null; email: string | null; phone: string | null;
  jobTitle: string | null; m365Plan: string | null; currentSystems: string[]; departmentId: number | null; departmentName: string | null;
  photoUrl: string | null; isActive: boolean; assetCount: number; issueCount: number;
  hireDate: string | null; resignDate: string | null;
  m365PlanManualOverride: boolean; m365LastSyncAt: string | null;
  assets: { id: number; tag: string; type: string; model: string; serial: string }[];
};
type NamedItem = { id: number; name: string; sub?: string; code?: string; assetCount?: number; employeeCount?: number };

function Tabs({ tabs, active, onChange }: { tabs: { k: string; l: string }[]; active: string; onChange: (k: string) => void }) {
  return (
    // แท็บมีได้ถึง 7 อัน — จอแคบล้นขอบขวาจนอ่านไม่ครบ ให้เลื่อนแนวนอนได้และห้ามบีบปุ่ม
    // scroll-fade-x บอกใบ้ด้วยภาพว่ายังเลื่อนต่อได้ (เดิมล้นขอบเงียบ ๆ ไม่มีสัญญาณอะไรเลย)
    <div className="flex gap-1.5 overflow-x-auto border-b border-border scroll-fade-x" role="tablist" aria-label="แท็บตั้งค่าระบบ" tabIndex={0}>
      {tabs.map((t) => (
        <button key={t.k} type="button" role="tab" aria-selected={active === t.k} onClick={() => onChange(t.k)}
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
    subtitle: u.jobTitle || (u.roleNames.join(" + ") || roleLabel(u.role)), role: u.jobTitle ?? "", dept: "", departmentId: null,
    email: u.email, phone: u.phone ?? "", permLabel: u.roleNames.join(" + ") || roleLabel(u.role), isAdmin: u.isSystemAdmin, isActive: u.isActive,
    deviceCount: u.ownedAssets ?? 0, disbursed: u.disbursed, photoUrl: u.photoUrl, assets: u.assets,
    roleIds: u.roleIds, roleNames: u.roleNames, firstName: u.firstName, lastName: u.lastName, team: u.team, level: u.level,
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
    // ⚠️ ต้องส่งต่อเสมอ — ถ้าตกหล่น ฟอร์มแก้ไขจะ seed ด้วย "" แล้ว save ทับเป็น null ทุกครั้งที่กดบันทึก
    // (วันเริ่มงาน/พ้นสภาพหายเงียบ ๆ) TypeScript จับไม่ได้เพราะ empCards ส่งมาเป็นตัวแปร ไม่ใช่ object literal
    hireDate: e.hireDate, resignDate: e.resignDate,
    m365PlanManualOverride: e.m365PlanManualOverride, m365LastSyncAt: e.m365LastSyncAt,
  };
}

function MergeTab({ items }: { items: NamedItem[] }) {
  const [pending, start] = useTransition();
  const [from, setFrom] = useState<NamedItem | null>(null);   // รวม (merge) — ต้นทาง
  const [toId, setToId] = useState("");
  const [edit, setEdit] = useState<NamedItem | null>(null);   // แก้ไข (null = ปิด)
  const [adding, setAdding] = useState(false);                // เพิ่มแผนก
  const [form, setForm] = useState({ name: "", code: "" });
  const [del, setDel] = useState<NamedItem | null>(null);     // ยืนยันลบ

  // แผนกที่ไม่มีทั้งอุปกรณ์และคนผูกอยู่เลย — สัญญาณว่าอาจเป็นแผนกร้าง/ซ้ำที่ควรรวมหรือลบ
  // (เกี่ยวโยงกับงานเก็บกวาดข้อมูลแผนกที่ทำมาแล้ว 62→25 แผนก — เดิมหน้านี้ไม่มีทางเห็นภาพรวมนี้เลย
  // ต้องไล่นับเองทีละแถวในกล่อง max-h-96 ที่ scroll ซ่อนแถวส่วนใหญ่ไว้)
  const emptyDepts = items.filter((i) => !(i.assetCount ?? 0) && !(i.employeeCount ?? 0));
  const busiest = items.reduce<NamedItem | null>((top, i) => {
    const score = (i.assetCount ?? 0) + (i.employeeCount ?? 0);
    const topScore = top ? (top.assetCount ?? 0) + (top.employeeCount ?? 0) : -1;
    return score > topScore ? i : top;
  }, null);

  const columns: Column<NamedItem>[] = [
    {
      key: "code", label: "รหัส", sortable: true, sortValue: (i) => i.code ?? "", filterText: (i) => i.code ?? "",
      render: (i) => <span className="font-mono text-xs text-primary">{i.code || "-"}</span>,
    },
    {
      key: "name", label: "ชื่อแผนก", sortable: true, sortValue: (i) => i.name, filterText: (i) => i.name,
      render: (i) => <span className="text-sm">{i.name}</span>,
    },
    {
      key: "assetCount", label: "อุปกรณ์", sortable: true, sortValue: (i) => i.assetCount ?? 0, className: "tabular-nums", thClassName: "text-right",
      render: (i) => <span className="tabular-nums text-xs text-muted-foreground">{i.assetCount ?? 0} ชิ้น</span>,
    },
    {
      key: "employeeCount", label: "พนักงาน", sortable: true, sortValue: (i) => i.employeeCount ?? 0, className: "tabular-nums", thClassName: "text-right",
      render: (i) => <span className="tabular-nums text-xs text-muted-foreground">{i.employeeCount ?? 0} คน</span>,
    },
    {
      key: "actions", label: "", fixed: true, thClassName: "text-right",
      render: (i) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => openEdit(i)} aria-label="แก้ไข"><Pencil className="h-3 w-3" /> <span className="hidden sm:inline">แก้ไข</span></Button>
          <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => { setFrom(i); setToId(""); }} aria-label="รวม"><Merge className="h-3 w-3" /> <span className="hidden sm:inline">รวม</span></Button>
          <Button variant="ghost" size="sm" className="gap-1 text-xs text-destructive hover:text-destructive" onClick={() => setDel(i)} aria-label="ลบ"><Trash2 className="h-3 w-3" /> <span className="hidden sm:inline">ลบ</span></Button>
        </div>
      ),
    },
  ];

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
    <div className="space-y-4">
      {/* การ์ดสรุป — เดิมหน้านี้มีแค่หัวข้อ + กล่องรายชื่อสูงจำกัด (max-h-96) ลอยอยู่บนพื้นที่ว่างเปล่า
          ส่วนที่เหลือของจอ ใช้ <StatTile> ชุดเดียวกับหน้ายืม-คืน/คำขอสิทธิ์ (ธีมเดิม ไม่มีสี/เอฟเฟกต์ใหม่)
          "แผนกว่าง" ช่วยสะดุดตาแผนกที่น่าจะเป็นตัวเก็บกวาดต่อ (งานรวมแผนกที่ทำมาแล้ว 62→25 แผนก) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile label="แผนกทั้งหมด" value={`${items.length}`} sub="รายการในระบบ" icon={Building2} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile
          label="แผนกว่าง"
          value={`${emptyDepts.length}`}
          sub={emptyDepts.length > 0 ? "ไม่มีคน/อุปกรณ์ผูกเลย — พิจารณารวม/ลบ" : "ไม่มีแผนกว่าง"}
          icon={PackageSearch}
          accent={emptyDepts.length > 0 ? STAT_TILE_ACCENTS.amber : STAT_TILE_ACCENTS.primary}
        />
        <StatTile
          label="แผนกใหญ่ที่สุด"
          value={busiest ? `${(busiest.assetCount ?? 0) + (busiest.employeeCount ?? 0)}` : "0"}
          sub={busiest ? busiest.name : "-"}
          icon={Crown}
          accent={STAT_TILE_ACCENTS.violet}
        />
      </div>

      <DataTable
        data={items}
        columns={columns}
        getRowKey={(i) => i.id}
        searchText={(i) => `${i.name} ${i.code ?? ""}`}
        searchPlaceholder="ค้นหาชื่อ/รหัสแผนก..."
        tableId="settings-departments"
        emptyText="ไม่พบแผนกที่ค้นหา"
        emptyIcon={<Building2 className="h-10 w-10 text-primary/35" />}
        toolbar={<Button size="sm" className="h-9 gap-1" onClick={openAdd}><Plus className="h-4 w-4" /> เพิ่มแผนก</Button>}
      />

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
            <Button type="submit" variant="primary" disabled={pending || !form.name.trim() || !form.code.trim()}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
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

export function SettingsClient({ role, roleOptions, users, employees, departments, categories, kbCategories, positions }: {
  roleOptions: RoleOption[];
  role: UserRole | null;
  users: AppUser[];
  employees: EmpCard[];
  departments: NamedItem[];
  categories: { code: string; nameTh: string }[];
  kbCategories: KbCategoryRow[];
  positions: PositionRow[];
}) {
  const params = useSearchParams();
  const isAdmin = role === "admin";
  // "vendor" ไม่อยู่ในลิสต์แล้ว — ผู้จำหน่ายย้ายไปหน้า /vendors ทั้งหมด (มี redirect จาก ?tab=vendor ใน next.config)
  const VALID = ["users", "emp", "dept", "position", "kbcat", "customfields", "system"];
  // ผูก tab กับ URL (?tab=) → กดย้อนกลับจากหน้าย่อยระบบแล้วกลับมาแท็บเดิม แต่ /settings เป็น
  // force-dynamic — เดิมสลับแท็บผ่าน router.replace() สั่งให้ Server Component ทั้งหน้ารันใหม่ทุกครั้ง
  // (ผู้ใช้/พนักงาน/แผนก/... ทุก query) ทั้งที่ข้อมูลทุกแท็บโหลดมาเป็น props ครบอยู่แล้ว — ใช้ state
  // ในเครื่องเป็นแหล่งความจริง แล้ว sync URL ด้วย history.replaceState ตรงๆ แทน (ไม่ยิง navigation จริง)
  const [tab, setTabState] = useState(() => {
    const urlTab = params.get("tab");
    return urlTab && VALID.includes(urlTab) ? urlTab : "users";
  });
  const setTab = (k: string) => {
    setTabState(k);
    window.history.replaceState(null, "", `/settings?tab=${k}`);
  };
  const deptOpts = departments.map((d) => ({ id: d.id, name: d.name }));
  const positionNames = positions.map((p) => p.name);

  return (
    <div className="space-y-4">
      <Tabs active={tab} onChange={setTab} tabs={[{ k: "users", l: "ผู้ใช้งาน" }, { k: "emp", l: "พนักงาน" }, { k: "dept", l: "แผนก" }, { k: "position", l: "ตำแหน่งงาน" }, ...(isAdmin ? [{ k: "kbcat", l: "หมวดคลังความรู้" }, { k: "customfields", l: "ช่องเพิ่มเติม" }, { k: "system", l: "ระบบ" }] : [])]} />
      {tab === "users" && (isAdmin
        ? <div className="space-y-3"><BackfillBar /><PeopleDirectory kind="user" roleOptions={roleOptions} people={users.map(userToPerson)} departments={deptOpts} jobTitles={positionNames} /></div>
        : <p className="p-4 text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการผู้ใช้ได้</p>)}
      {tab === "emp" && (
        <div className="space-y-3">
          <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <LayoutDashboard className="h-4 w-4 text-primary" />
              สรุปจำนวนพนักงานแยกตามแผนก พร้อมรายชื่อทั้งหมดในแต่ละแผนก
            </p>
            <Link href="/settings/employees/dashboard">
              <Button size="sm" variant="secondary" className="shrink-0 gap-1">
                <LayoutDashboard className="h-4 w-4" /> ภาพรวมตามแผนก
              </Button>
            </Link>
          </Card>
          <PeopleDirectory kind="employee" people={employees.map(empToPerson)} departments={deptOpts} jobTitles={positionNames} />
        </div>
      )}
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

// จัดกลุ่ม 13 รายการ (เดิม flat grid เดียว สแกนยากขึ้นเรื่อยๆ ตอนเพิ่มลิงก์ใหม่ — ดูรีวิว UX 2569-08-28)
// ห้ามเปลี่ยนเป็น tab ย่อยซ้อนอีกชั้น แค่หัวข้อกลุ่ม (section heading) พอ ไม่งั้นลึกเกินจำเป็น
type SystemLinkCategory = "security" | "ticket" | "notify" | "data" | "asset" | "people";

const SYSTEM_CATEGORY_LABEL: Record<SystemLinkCategory, string> = {
  security: "ความปลอดภัยและสิทธิ์",
  ticket: "Ticket และบริการ IT",
  notify: "การแจ้งเตือนและเชื่อมต่อ",
  data: "ข้อมูลและการสำรอง",
  asset: "ทรัพย์สินและสาขา",
  people: "บุคคล",
};

const SYSTEM_LINKS: { href: string; label: string; desc: string; icon: typeof ShieldCheck; category: SystemLinkCategory; external?: boolean }[] = [
  { href: "/settings/permissions", label: "สิทธิ์การใช้งาน", desc: "กำหนดว่าแต่ละบทบาททำอะไรได้", icon: ShieldCheck, category: "security" },
  { href: "/settings/access-approval", label: "สายอนุมัติสิทธิ์ใช้งานระบบ", desc: "ลำดับผู้อนุมัติ · ระบบที่ขอได้ · เช็คลิสต์งาน IT (FM-IT-01/10)", icon: KeyRound, category: "security" },
  { href: "/sessions", label: "การจัดการเซสชัน", desc: "ดู/เตะเซสชันผู้ใช้", icon: MonitorSmartphone, category: "security" },
  { href: "/logs", label: "บันทึกการใช้งาน (Log)", desc: "ประวัติการกระทำทั้งระบบ", icon: ScrollText, category: "security" },

  { href: "/settings/ticket-system", label: "ตั้งค่าระบบ Ticket", desc: "SLA · ไฟล์แนบ · การแจ้งเตือน · ป้ายสถานะ", icon: Ticket, category: "ticket" },
  // แยกจาก "ตั้งค่าระบบ Ticket" เพราะใช้ทั้งระบบ ไม่ใช่เฉพาะ Ticket — นาฬิกา SLA เดินเฉพาะเวลาทำการ
  // ค่านี้จึงกระทบทั้งเส้นตายคำร้องและการคำนวณ KPI พร้อมกัน
  { href: "/settings/holidays", label: "เวลาทำการและวันหยุดองค์กร", desc: "ใช้คิดเส้นตาย SLA ของคำร้อง และตัวชี้วัด KPI", icon: CalendarOff, category: "ticket" },
  // นิยาม KPI ทุกข้อ (ชื่อ/เป้าหมาย/ข้อความหัวใบ ISO/ช่วงบังคับใช้) อยู่ใน DB — หน้านี้แก้ได้โดยไม่ต้องแตะโค้ด
  { href: "/kpi/settings", label: "ตั้งค่า KPI แผนก IT", desc: "แก้เป้าหมาย/ชื่อ/ข้อความหัวใบ ISO/ช่วงที่บังคับใช้ ของ KPI แต่ละข้อ", icon: Target, category: "ticket" },
  // ย้ายมาจากเมนูข้าง (กลุ่ม "Ticket Support") ตอนยุบเมนู — เป็นหน้าตั้งค่า ไม่ใช่หน้าทำงานประจำวัน
  { href: "/settings/ticket-form", label: "ตั้งค่าฟอร์ม Ticket", desc: "ฟิลด์ที่ผู้แจ้งต้องกรอกในฟอร์มแจ้งปัญหา", icon: Ticket, category: "ticket" },
  // แยกคำร้อง IT/HIS/CRM/กราฟิก ฯลฯ ออกจากกัน — แต่ละประเภทมี SLA/ผู้รับเรื่องเริ่มต้น/ตัวชี้วัด KPI
  // เป็นของตัวเอง ไม่ถูกนับปนกัน (2569-09-04)
  { href: "/settings/request-streams", label: "ประเภทคำร้อง", desc: "แยกคำร้อง IT/HIS/CRM/กราฟิก ฯลฯ พร้อม SLA และผู้รับเรื่องเริ่มต้นของแต่ละประเภท", icon: Layers, category: "ticket" },
  // ตัวเลือก dropdown "ลักษณะงาน" ของฟอร์ม /design-request — เก็บใน AppSetting แก้ได้โดยไม่ต้อง deploy
  { href: "/settings/design-work-types", label: "ลักษณะงานกราฟิก", desc: "ตัวเลือกลักษณะงานในฟอร์มขอผลิตงานกราฟิก (ป้ายไวนิล/อินโฟกราฟิค/โปสเตอร์ ฯลฯ)", icon: Palette, category: "ticket" },
  // ย้ายมาจากเมนูข้าง (กลุ่ม "ภาพรวม") — เป็นหน้า public สำหรับติด QR ไม่ใช่เมนูใช้งานประจำวัน · เปิดแท็บ
  // ใหม่ (external) เพราะเป็นหน้าคนละบริบท (สาธารณะ ไม่ต้องล็อกอิน) กับแดชบอร์ดที่กำลังดูอยู่ (2569-08-28)
  { href: "/service", label: "SEMed IT Services (QR)", desc: "หน้ารวมบริการ IT สำหรับติด QR ให้พนักงานสแกน", icon: QrCode, category: "ticket", external: true },
  // เดิมชื่อ/คำอธิบายบนการ์ดหน้า /service hardcode ไว้ในโค้ดล้วนๆ ผู้ใช้ถามว่าแก้เองได้ไหม (2569-09-07)
  // → เก็บ override ใน AppSetting แก้ได้จากหน้านี้โดยไม่ต้อง deploy
  { href: "/settings/service-hub", label: "ข้อความหน้ารวมบริการ", desc: "แก้ชื่อ/คำอธิบายบนการ์ดหน้า /service เอง (แจ้งซ่อม IT/HIS/CRM/กราฟิก/ขอเบิก/ขอยืม/ขอสิทธิ์)", icon: LayoutGrid, category: "ticket" },

  { href: "/settings/trash", label: "ถังขยะ (กู้คืน)", desc: "กู้คืนพนักงาน/แผนก/ซอฟต์แวร์ที่ลบ", icon: Trash2, category: "data" },
  { href: "/settings/backup", label: "สำรองข้อมูล", desc: "สำรอง/กู้คืนฐานข้อมูล + ซ้อมกู้คืน", icon: DatabaseBackup, category: "data" },
  // แยกจากหน้าสำรองข้อมูลแล้ว (2569-08-28) — Discord/Telegram/LINE ไม่ใช่เรื่องเดียวกับ backup
  { href: "/settings/notify-channels", label: "การแจ้งเตือนและเชื่อมต่อ", desc: "Discord · Telegram · LINE — แจ้งเตือนประจำวัน + อนุมัติสิทธิ์ใช้งานระบบ", icon: Send, category: "notify" },
  // เดิมหน้านี้เข้าได้ทางเดียวคือลิงก์ในหมวดแจ้งเตือน M365 ที่ /alerts — ซึ่งพังตรรกะเพราะเป็น "หน้าตั้งค่า"
  // ที่ต้องเข้าไปจับคู่ SKU ให้เสร็จ *ก่อน* ระบบจะสร้างแจ้งเตือนอะไรได้เลย ไม่มี alert = ไม่มีทางเข้า
  // (ผู้ใช้เจอเองตอนตั้งค่า Azure เสร็จแล้วหาหน้านี้ไม่เจอ ต้องพิมพ์ URL เอง — 2569-09-03)
  { href: "/settings/m365-sync", label: "เชื่อม Microsoft 365", desc: "จับคู่ license M365 กับแพ็กเกจในระบบ · ดึงสถานะ seat อัตโนมัติแทนการกรอกมือ", icon: Cloud, category: "notify" },
  { href: "/settings/api-keys", label: "API Key สำหรับระบบภายนอก", desc: "ออก/เพิกถอน key ให้ระบบอื่นดึงข้อมูลอ่านอย่างเดียว (พนักงาน/แผนก/สาขา)", icon: KeyRound, category: "notify" },
  { href: "/settings/storage", label: "พื้นที่จัดเก็บไฟล์", desc: "การใช้พื้นที่ media + backup (โควตา 1 GB)", icon: HardDrive, category: "data" },
  { href: "/settings/bulk-import", label: "ส่งออก/นำเข้าอุปกรณ์+พนักงาน", desc: "ส่งออกเป็น Excel แก้ไขนอกระบบ แล้วนำเข้ากลับเป็นการอัปเดตของเดิม", icon: FileSpreadsheet, category: "data" },

  { href: "/settings/lifecycle", label: "อายุใช้งานอุปกรณ์", desc: "กำหนดอายุใช้งานมาตรฐาน (ปี) ต่อหมวด สำหรับคำนวณค่าเสื่อม", icon: Coins, category: "asset" },
  { href: "/settings/sites", label: "พิกัด GPS สาขา", desc: "ตำแหน่งอาคารบนแผนที่", icon: MapPin, category: "asset" },
  { href: "/settings/pm-auto-check", label: "เกณฑ์ auto-check งาน PM", desc: "ให้ Agent ติ๊กเช็คลิสต์ PM ให้อัตโนมัติจากข้อมูลเครื่องจริง (ดิสก์เหลือ/แพตช์/EDR/สุขภาพฮาร์ดแวร์)", icon: Bot, category: "asset" },
  { href: "/settings/rca", label: "ตั้งค่า RCA/CAPA", desc: "หมวดก้างปลา และเกณฑ์แนะนำให้เปิดเรื่อง RCA (เสียซ้ำกี่ครั้งใน N วัน)", icon: Target, category: "asset" },

  { href: "/settings/leave-quota", label: "โควตาวันลา", desc: "กำหนดจำนวนวันลามาตรฐานต่อปี ต่อประเภท สำหรับ IT Performance Board", icon: Umbrella, category: "people" },
];

const SYSTEM_CATEGORY_ORDER: SystemLinkCategory[] = ["security", "ticket", "notify", "data", "asset", "people"];

function SystemTab() {
  return (
    <div className="space-y-6">
      {SYSTEM_CATEGORY_ORDER.map((cat) => {
        const links = SYSTEM_LINKS.filter((l) => l.category === cat);
        if (links.length === 0) return null;
        return (
          <div key={cat} className="space-y-3">
            <h3 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">{SYSTEM_CATEGORY_LABEL[cat]}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="surface surface-interactive group flex items-start gap-3 rounded-2xl p-4"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary dark:bg-transparent dark:bg-gradient-to-br dark:from-primary/25 dark:to-violet/5 dark:shadow-[0_0_16px_-4px_hsl(var(--primary)/0.5)]">
                    <l.icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground group-hover:text-primary">
                      <span className="truncate">{l.label}</span>
                      {/* เปิดแท็บใหม่ต้องเตือนก่อนคลิก ไม่ใช่ให้ผู้ใช้เจอเซอร์ไพรส์หลังคลิกไปแล้ว */}
                      {l.external && <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="เปิดแท็บใหม่" />}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{l.desc}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
