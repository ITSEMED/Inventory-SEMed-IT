"use client";

import { useEffect, useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Merge, Plus, Pencil, Trash2, ShieldCheck, DatabaseBackup, MapPin, MonitorSmartphone, ScrollText, UserCog, HardDrive, Ticket, Coins, Umbrella, FileSpreadsheet, QrCode, KeyRound, LayoutDashboard, LayoutGrid, ExternalLink, Send, Bot, Target, Cloud, Palette, BellRing, Search, ChevronRight, SearchCheck, BadgeCheck, GitPullRequestArrow, PenLine, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { mergeDepartments, createDepartment, renameDepartment, deleteDepartment } from "@/lib/actions/masterdata";
import { backfillUserEmployees } from "@/lib/actions/users";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { roleLabel } from "@/lib/user-display";
import { NxFx } from "@/components/nx/nx-fx";
import { cn, employeeDisplayName } from "@/lib/utils";
import { PeopleDirectory, personMatches, type Person, type Protection } from "./people-directory";
import type { RoleOption } from "./role-picker";
import { KbCategoryTab, type KbCategoryRow } from "./kb-category-tab";
import { StockGroupTab, type StockGroupRow } from "./stock-group-tab";
import { PositionTab, type PositionMember, type PositionRow } from "./position-tab";
import { CustomFieldsTab } from "./custom-fields-tab";
import { SignupKeysButton } from "./signup-keys-dialog";
import { NX_DLG } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-settings.css";

type AppUser = {
  id: number; email: string; firstName: string | null; lastName: string | null; jobTitle: string | null; phone: string | null;
  photoUrl: string | null; roleIds: number[]; roleNames: string[]; isSystemAdmin: boolean; isActive: boolean; createdAt: string;
  employeeCode: string | null;
  ownedAssets: number | null; disbursed: number | null;
  assets: { id: number; tag: string; type: string; model: string; serial: string }[];
  team: string | null; level: string | null;
  protection: Protection;
};
export type EmpCard = {
  id: number; empId: string; name: string; nickname: string | null; code: string | null; email: string | null; phone: string | null;
  jobTitle: string | null; m365Plan: string | null; currentSystems: string[]; departmentId: number | null; departmentName: string | null;
  photoUrl: string | null; isActive: boolean; assetCount: number; issueCount: number;
  hireDate: string | null; resignDate: string | null;
  m365PlanManualOverride: boolean; m365LastSyncAt: string | null;
  protection: Protection;
  assets: { id: number; tag: string; type: string; model: string; serial: string }[];
};
type NamedItem = { id: number; name: string; sub?: string; code?: string; assetCount?: number; employeeCount?: number };

// ── mappers → Person (ดีไซน์การ์ดรูปเต็ม) ──
function userToPerson(u: AppUser): Person {
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email.split("@")[0];
  return {
    id: u.id, code: u.employeeCode ?? u.email.split("@")[0], employeeCode: u.employeeCode, name,
    subtitle: u.jobTitle || roleLabel(u.roleNames), role: u.jobTitle ?? "", dept: "", departmentId: null,
    email: u.email, phone: u.phone ?? "", permLabel: roleLabel(u.roleNames), isAdmin: u.isSystemAdmin, isActive: u.isActive,
    deviceCount: u.ownedAssets ?? 0, disbursed: u.disbursed, photoUrl: u.photoUrl, assets: u.assets,
    roleIds: u.roleIds, roleNames: u.roleNames, firstName: u.firstName, lastName: u.lastName, team: u.team, level: u.level,
    protection: u.protection,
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
    protection: e.protection,
  };
}

const deptMatches = (d: NamedItem, query: string) => {
  const s = query.trim().toLowerCase();
  return !s || `${d.name} ${d.code ?? ""}`.toLowerCase().includes(s);
};

type DeptSort = "emp" | "name" | "code" | "asset";

/**
 * แท็บแผนก — กดชื่อแผนกเพื่อกางรายชื่อพนักงานของแผนกนั้น (ผู้ใช้ขอ 2569-10-09) · แถบสัดส่วน = จำนวนพนักงานเทียบแผนกที่มากที่สุด
 * จำนวนพนักงานนับจากรายชื่อที่ส่งมา (ไม่รวมคนที่ลบแล้ว) ให้ตรงกับรายชื่อที่กางออกเสมอ
 * `search` ส่งมา = โหมดผลค้นหารวม: แสดงเฉพาะแถวที่ตรง ไม่มีแถบเครื่องมือ
 */
function DepartmentsTab({ items, employees, search, onOpenEmployees }: {
  items: NamedItem[]; employees: EmpCard[]; search?: string; onOpenEmployees: (deptName: string) => void;
}) {
  const embedded = search !== undefined;
  const [pending, start] = useTransition();
  const [from, setFrom] = useState<NamedItem | null>(null);   // รวม (merge) — ต้นทาง
  const [toId, setToId] = useState("");
  const [edit, setEdit] = useState<NamedItem | null>(null);   // แก้ไข (null = ปิด)
  const [adding, setAdding] = useState(false);                // เพิ่มแผนก
  const [form, setForm] = useState({ name: "", code: "" });
  const [del, setDel] = useState<NamedItem | null>(null);     // ยืนยันลบ
  const [query, setQuery] = useState("");
  const [flt, setFlt] = useState<"all" | "noemp" | "empty">("all");
  const [sort, setSort] = useState<DeptSort>("emp");
  const [openId, setOpenId] = useState<number | null>(null);

  const empByDept = useMemo(() => {
    const map = new Map<number, EmpCard[]>();
    for (const e of employees) {
      if (e.departmentId == null) continue;
      const list = map.get(e.departmentId) ?? [];
      list.push(e);
      map.set(e.departmentId, list);
    }
    return map;
  }, [employees]);
  const empCount = (d: NamedItem) => empByDept.get(d.id)?.length ?? 0;
  const maxEmp = Math.max(1, ...items.map(empCount));
  // แผนกที่ไม่มีทั้งอุปกรณ์และคนผูกอยู่เลย — สัญญาณว่าอาจเป็นแผนกร้าง/ซ้ำที่ควรรวมหรือลบ
  const isEmpty = (d: NamedItem) => !(d.assetCount ?? 0) && empCount(d) === 0;

  const rows = items
    .filter((d) => deptMatches(d, embedded ? search : query))
    .filter((d) => embedded || flt === "all" || (flt === "noemp" ? empCount(d) === 0 : isEmpty(d)))
    .sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name, "th")
        : sort === "code" ? (a.code ?? "").localeCompare(b.code ?? "")
        : sort === "asset" ? (b.assetCount ?? 0) - (a.assetCount ?? 0)
        : empCount(b) - empCount(a) || a.name.localeCompare(b.name, "th"));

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

  const chip = (label: string, n: number, key: typeof flt) => (
    <button type="button" className="nxset-chip" aria-pressed={flt === key} onClick={() => setFlt(flt === key ? "all" : key)}><b>{n}</b>{label}</button>
  );

  return (
    <div className="nxset-main">
      {!embedded && (
        <>
          <div className="nxset-head">
            <div className="nxset-sum" role="group" aria-label="กรองแผนก">
              {chip("ทั้งหมด", items.length, "all")}
              {chip("ไม่มีพนักงาน", items.filter((d) => empCount(d) === 0).length, "noemp")}
              {chip("ว่าง ไม่มีคนและอุปกรณ์", items.filter(isEmpty).length, "empty")}
            </div>
            <div className="nxset-acts">
              <button type="button" className="nxr-btn pri" onClick={openAdd}><Plus aria-hidden="true" />เพิ่มแผนก</button>
            </div>
          </div>
          <div className="nxset-tools">
            <label className="nxr-search">
              <Search aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อหรือรหัสแผนก" aria-label="ค้นหาชื่อหรือรหัสแผนก" />
            </label>
            <Select className="nxset-sel" aria-label="เรียงตาม" value={sort} onChange={(e) => setSort(e.target.value as DeptSort)}>
              <option value="emp">เรียง: พนักงานมากสุด</option>
              <option value="asset">เรียง: อุปกรณ์มากสุด</option>
              <option value="name">เรียง: ชื่อแผนก</option>
              <option value="code">เรียง: รหัส</option>
            </Select>
          </div>
        </>
      )}

      {embedded && rows.length > 0 && <p className="nxset-gh">แผนก · {rows.length}</p>}

      {rows.length > 0 ? (
        <section className="nx-card nx-still nxset-list">
          {rows.map((d) => {
            const list = [...(empByDept.get(d.id) ?? [])].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "th"));
            const isOpen = openId === d.id;
            return (
              <div key={d.id} className="nxset-dwrap">
                <div className="nxset-drow">
                  <button type="button" className="nxset-dbt" aria-expanded={isOpen} aria-controls={`dept-emps-${d.id}`} onClick={() => setOpenId(isOpen ? null : d.id)}>
                    <ChevronRight aria-hidden="true" />
                    <span><b>{d.name}</b><small>{d.code || "-"}</small></span>
                  </button>
                  <div className="nxset-bar"><i style={{ "--p": `${Math.round((list.length / maxEmp) * 100)}%` } as CSSProperties} />{list.length} คน</div>
                  <span className="num">{d.assetCount ?? 0} ชิ้น</span>
                  <div className="nxset-ra">
                    <button type="button" className="nxset-ic" aria-label={`แก้ไข ${d.name}`} title="แก้ไข" onClick={() => openEdit(d)}><Pencil aria-hidden="true" /></button>
                    <button type="button" className="nxset-ic" aria-label={`รวม ${d.name} เข้ากับแผนกอื่น`} title="รวมเข้ากับแผนกอื่น" onClick={() => { setFrom(d); setToId(""); }}><Merge aria-hidden="true" /></button>
                    <button type="button" className="nxset-ic dng" aria-label={`ลบ ${d.name}`} title="ลบ" onClick={() => setDel(d)}><Trash2 aria-hidden="true" /></button>
                  </div>
                </div>
                {isOpen && (
                  <div className="nxset-dem" id={`dept-emps-${d.id}`}>
                    <div className="nxset-demh">
                      <span>พนักงานในแผนก {d.name} · {list.length} คน</span>
                      {list.length > 0 && <button type="button" className="nxr-btn" onClick={() => onOpenEmployees(d.name)}>เปิดในหน้าพนักงาน<ChevronRight aria-hidden="true" /></button>}
                    </div>
                    {list.length > 0 ? (
                      <ul>
                        {list.map((e) => (
                          <li key={e.id} className={cn(!e.isActive && "off")}>
                            <i aria-hidden="true">{e.name.trim().charAt(0)}</i>
                            <b>{employeeDisplayName(e.name, e.nickname)}</b>
                            <small>{[e.jobTitle || "ไม่ระบุตำแหน่ง", e.isActive ? null : "ปิดใช้งาน"].filter(Boolean).join(" · ")}</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="nxset-empty" style={{ padding: "8px 0" }}>ยังไม่มีพนักงานในแผนกนี้</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ) : !embedded && (
        <section className="nx-card nx-still"><p className="nxset-empty">ไม่พบแผนกที่ค้นหา<br />ลองแก้คำค้น หรือกด “ทั้งหมด” เพื่อล้างตัวกรอง</p></section>
      )}

      {/* เพิ่ม / แก้ไข แผนก */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardCloseDeptForm(o, (v) => { if (!v) closeForm(); }); }}>
        <DialogContent className={NX_DLG}>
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
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>ลบแผนก “{del?.name}”?</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            {del && ((del.assetCount ?? 0) > 0 || empCount(del) > 0)
              ? `แผนกนี้มี ${del.assetCount ?? 0} อุปกรณ์ · ${empCount(del)} พนักงาน — ต้องย้าย/รวมออกก่อนจึงจะลบได้`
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
        <DialogContent className={NX_DLG}>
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

function BackfillButton() {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="nxr-btn" disabled={pending}
      title="ผูกผู้ใช้เว็บทุกคนเข้ากับทะเบียนพนักงาน และออกรหัสพนักงาน (EMP-#####) ให้อัตโนมัติ — ทำให้พวกเขาปรากฏในแท็บพนักงานพร้อมรหัส"
      onClick={() => start(async () => {
        const r = await backfillUserEmployees();
        if (r.ok) toast.success(`เรียบร้อย — ผูกใหม่ ${r.linked ?? 0} ราย · ออกรหัส ${r.coded ?? 0} รหัส`);
        else toast.error(r.error ?? "ผิดพลาด");
      })}>
      <UserCog aria-hidden="true" />ผูกกับทะเบียนพนักงาน + ออกรหัส
    </button>
  );
}

// จัดกลุ่มหน้าตั้งค่าระบบเป็น 6 หมวดตามงานที่ผู้ดูแลมาทำ (จัดใหม่ 2569-10-03 — เดิม 6 หมวดที่กระจัดกระจาย:
// API Key/M365 อยู่ใน "แจ้งเตือน", KPI/RCA/โควตาวันลาแยกอยู่คนละหมวด) · SLA/เวลาทำการ/วันหยุด/ประเภทคำร้อง
// รวมเป็นการ์ด "ตั้งค่า Service Desk" ใบเดียว (ADR 0023)
// ห้ามเปลี่ยนเป็น tab ย่อยซ้อนอีกชั้น แค่หัวข้อกลุ่ม + ตัวกรองกลุ่มพอ ไม่งั้นลึกเกินจำเป็น
// 2569-10-11 เพิ่มหมวด "ซ่อมบำรุงและ PM": เกณฑ์ PM เคยอยู่ใต้ทรัพย์สิน และ RCA อยู่ใต้ตัวชี้วัด ทั้งที่เป็นกติกาของงานซ่อม/PM
type SystemLinkCategory = "access" | "servicedesk" | "maintenance" | "notify" | "data" | "asset" | "metrics";

const SYSTEM_CATEGORY_LABEL: Record<SystemLinkCategory, string> = {
  access: "ผู้ใช้และความปลอดภัย",
  servicedesk: "Service Desk",
  maintenance: "ซ่อมบำรุงและ PM",
  notify: "แจ้งเตือนและเชื่อมต่อ",
  data: "ข้อมูลและสำรอง",
  asset: "ทรัพย์สินและสาขา",
  metrics: "ตัวชี้วัดและวิเคราะห์",
};

type SystemLink = { href: string; label: string; desc: string; icon: typeof ShieldCheck; category: SystemLinkCategory; external?: boolean };

const SYSTEM_LINKS: SystemLink[] = [
  { href: "/settings/permissions", label: "สิทธิ์การใช้งาน", desc: "กำหนดว่าแต่ละบทบาททำอะไรได้", icon: ShieldCheck, category: "access" },
  { href: "/settings/access-approval", label: "สายอนุมัติสิทธิ์ใช้งานระบบ", desc: "ลำดับผู้อนุมัติ · ระบบที่ขอได้ · เช็คลิสต์งาน IT (FM-IT-01/10)", icon: KeyRound, category: "access" },
  { href: "/settings/change-approval", label: "สายอนุมัติการเปลี่ยนแปลงระบบ", desc: "หัวหน้า IT · ผู้อำนวยการ · เจ้าของระบบ HIS/CRM/Inventory/Checkpoint", icon: GitPullRequestArrow, category: "access" },
  { href: "/sessions", label: "การจัดการเซสชัน", desc: "ดู/เตะเซสชันผู้ใช้", icon: MonitorSmartphone, category: "access" },
  { href: "/logs", label: "บันทึกการใช้งาน (Log)", desc: "ประวัติการกระทำทั้งระบบ", icon: ScrollText, category: "access" },

  // รวม 3 หน้าเดิม (ตั้งค่าระบบ Ticket · ประเภทคำร้อง · เวลาทำการ/วันหยุดองค์กร) — ค่าพวกนี้กระทบเส้นตาย SLA
  // ของคำร้องทุกใบและ KPI ทุกข้อพร้อมกัน จึงตั้งที่เดียว ผู้ดูแลระบบเท่านั้น
  { href: "/settings/service-desk", label: "ตั้งค่า Service Desk", desc: "SLA (นาที) · เวลาทำการ · ประเภทคำร้อง · วันหยุดองค์กร · ไฟล์แนบ · ป้ายสถานะ", icon: Ticket, category: "servicedesk" },
  // ย้ายมาจากเมนูข้าง (กลุ่ม "Ticket Support") ตอนยุบเมนู — เป็นหน้าตั้งค่า ไม่ใช่หน้าทำงานประจำวัน
  { href: "/settings/ticket-form", label: "ตั้งค่าฟอร์ม Ticket", desc: "ฟิลด์ที่ผู้แจ้งต้องกรอกในฟอร์มแจ้งปัญหา", icon: Ticket, category: "servicedesk" },
  // ตัวเลือก dropdown "ลักษณะงาน" ของฟอร์ม /design-request — เก็บใน AppSetting แก้ได้โดยไม่ต้อง deploy
  { href: "/settings/design-work-types", label: "ฟอร์มงานกราฟิก", desc: "ตัวเลือกลักษณะงานในฟอร์มขอผลิตงานกราฟิก (ป้ายไวนิล/อินโฟกราฟิค/โปสเตอร์ ฯลฯ) และผู้รับเรื่องเริ่มต้น", icon: Palette, category: "servicedesk" },
  // เดิมชื่อ/คำอธิบายบนการ์ดหน้า /service hardcode ไว้ในโค้ดล้วนๆ ผู้ใช้ถามว่าแก้เองได้ไหม (2569-09-07)
  // → เก็บ override ใน AppSetting แก้ได้จากหน้านี้โดยไม่ต้อง deploy
  { href: "/settings/service-hub", label: "ข้อความหน้ารวมบริการ", desc: "แก้ชื่อ/คำอธิบายบนการ์ดหน้า /service เอง (แจ้งซ่อม IT/HIS/CRM/กราฟิก/ขอเบิก/ขอยืม/ขอสิทธิ์)", icon: LayoutGrid, category: "servicedesk" },
  // ย้ายมาจากเมนูข้าง (กลุ่ม "ภาพรวม") — เป็นหน้า public สำหรับติด QR ไม่ใช่เมนูใช้งานประจำวัน · เปิดแท็บ
  // ใหม่ (external) เพราะเป็นหน้าคนละบริบท (สาธารณะ ไม่ต้องล็อกอิน) กับแดชบอร์ดที่กำลังดูอยู่ (2569-08-28)
  { href: "/service", label: "IT Services (QR)", desc: "หน้ารวมบริการ IT สำหรับติด QR ให้พนักงานสแกน", icon: QrCode, category: "servicedesk", external: true },

  // ย้ายมาจากแท็บ "ทั่วไป" ของ /settings/service-desk — เป็นกติกาของใบซ่อม ไม่ใช่ของคำร้อง
  { href: "/settings/repair-approval", label: "วงเงินอนุมัติค่าซ่อม", desc: "ใบซ่อม/เคลม/ช่างเข้าซ่อมที่ค่าใช้จ่ายเกินวงเงินนี้ ต้องมีผู้อนุมัติก่อนปิดงาน", icon: BadgeCheck, category: "maintenance" },
  { href: "/settings/pm-auto-check", label: "เกณฑ์ auto-check งาน PM", desc: "ให้ Agent ติ๊กเช็คลิสต์ PM ให้อัตโนมัติจากข้อมูลเครื่องจริง (ดิสก์เหลือ/แพตช์/EDR/สุขภาพฮาร์ดแวร์)", icon: Bot, category: "maintenance" },
  // ผู้เซ็นปรับเองไม่ได้ (ผู้ใช้สั่ง 2569-11-07) — กล่องเซ็นของใบยืม ใบซ่อม PM ฟอร์มสาธารณะ โปรไฟล์ ใช้ค่าเดียวกันทั้งระบบ
  { href: "/settings/signature-style", label: "การปรับเส้นลายเซ็น", desc: "ความเนียนของเส้นและเส้นหนาบางตามความเร็ว ของกล่องเซ็นชื่อทุกจุด (ยืม-คืน ซ่อม PM ฟอร์มสาธารณะ)", icon: PenLine, category: "maintenance" },
  { href: "/settings/rca", label: "ตั้งค่า RCA/CAPA/FMEA", desc: "หมวดก้างปลา · เกณฑ์แนะนำให้เปิดเรื่อง RCA (เสียซ้ำกี่ครั้งใน N วัน) · เกณฑ์ RPN สูงของ FMEA", icon: SearchCheck, category: "maintenance" },

  // แยกจากหน้าสำรองข้อมูลแล้ว (2569-08-28) — Discord/Telegram/LINE ไม่ใช่เรื่องเดียวกับ backup
  { href: "/settings/notify-channels", label: "การแจ้งเตือนและเชื่อมต่อ", desc: "Discord · Telegram · LINE — แจ้งเตือนประจำวัน + อนุมัติสิทธิ์ใช้งานระบบ", icon: Send, category: "notify" },
  { href: "/settings/notify-scope", label: "แจ้งเตือนรายคน", desc: "กำหนดว่ากระดิ่ง จุดแดงที่เมนู และป๊อปอัปของแต่ละคน นับงานหมวดไหน", icon: BellRing, category: "notify" },
  // เดิมหน้านี้เข้าได้ทางเดียวคือลิงก์ในหมวดแจ้งเตือน M365 ที่ /alerts — ซึ่งพังตรรกะเพราะเป็น "หน้าตั้งค่า"
  // ที่ต้องเข้าไปจับคู่ SKU ให้เสร็จ *ก่อน* ระบบจะสร้างแจ้งเตือนอะไรได้เลย ไม่มี alert = ไม่มีทางเข้า
  // (ผู้ใช้เจอเองตอนตั้งค่า Azure เสร็จแล้วหาหน้านี้ไม่เจอ ต้องพิมพ์ URL เอง — 2569-09-03)
  { href: "/settings/m365-sync", label: "เชื่อม Microsoft 365", desc: "จับคู่ license M365 กับแพ็กเกจในระบบ · ดึงสถานะ seat อัตโนมัติแทนการกรอกมือ", icon: Cloud, category: "notify" },
  { href: "/settings/api-keys", label: "API Key สำหรับระบบภายนอก", desc: "ออก/เพิกถอน key ให้ระบบอื่นดึงข้อมูลอ่านอย่างเดียว (พนักงาน/แผนก/สาขา)", icon: KeyRound, category: "notify" },

  // คำอธิบาย 3 ป้ายนี้แก้ให้ตรงหน้าจริง (2569-10-11): หน้าสำรองไม่มีปุ่มกู้คืน · หน้าพื้นที่แสดงฐานข้อมูลด้วย · ถังขยะมี 17 ประเภท
  { href: "/settings/backup", label: "สำรองข้อมูล", desc: "สำรองเอง · ดาวน์โหลดไฟล์สำรอง · ตรวจความสมบูรณ์ · กำหนดวันซ้อมกู้คืน", icon: DatabaseBackup, category: "data" },
  { href: "/settings/storage", label: "พื้นที่จัดเก็บ", desc: "การใช้พื้นที่ไฟล์ (โควตา 1 GB) และฐานข้อมูล (โควตา 500 MB)", icon: HardDrive, category: "data" },
  { href: "/settings/trash", label: "ถังขยะ (กู้คืน)", desc: "กู้คืนรายการที่ลบ — พนักงาน อุปกรณ์ คำร้อง คำขอเบิก โครงการงบ สัญญา ฯลฯ", icon: Trash2, category: "data" },
  { href: "/settings/bulk-import", label: "ส่งออก/นำเข้าอุปกรณ์+พนักงาน", desc: "ส่งออกเป็น Excel แก้ไขนอกระบบ แล้วนำเข้ากลับเป็นการอัปเดตของเดิม", icon: FileSpreadsheet, category: "data" },

  // ค่าที่เดิมฝังในโค้ด (2569-11-13) — หน้าต่างเตือนล่วงหน้าต่อหมวด วันส่งสรุปซ้ำ เลขแดง รอบแบต UPS
  { href: "/settings/policies", label: "เกณฑ์และนโยบาย", desc: "เริ่มเตือนประกัน/สัญญา/ลิขสิทธิ์/SIM ฯลฯ เมื่อเหลือกี่วัน · วันส่งสรุป Discord ซ้ำ · เลขแดงบนกระดิ่ง · รอบเปลี่ยนแบต UPS", icon: SlidersHorizontal, category: "notify" },
  { href: "/settings/lifecycle", label: "อายุใช้งานอุปกรณ์", desc: "กำหนดอายุใช้งานมาตรฐาน (ปี) ต่อหมวด สำหรับคำนวณค่าเสื่อม", icon: Coins, category: "asset" },
  // ป้ายเดิม "พิกัด GPS สาขา" ไม่ครอบคลุม — หน้านี้จัดการสาขา/อาคาร/ห้องด้วย (sites/[id])
  { href: "/settings/sites", label: "สาขา อาคาร และห้อง", desc: "พิกัดบนแผนที่ · ห้องในแต่ละอาคาร (ใช้เลือกที่ตั้งอุปกรณ์)", icon: MapPin, category: "asset" },

  // นิยาม KPI ทุกข้อ (ชื่อ/เป้าหมาย/ข้อความหัวใบ ISO/ช่วงบังคับใช้) อยู่ใน DB — หน้านี้แก้ได้โดยไม่ต้องแตะโค้ด
  { href: "/kpi/settings", label: "ตั้งค่า KPI แผนก IT", desc: "แก้เป้าหมาย/ชื่อ/ข้อความหัวใบ ISO/ช่วงที่บังคับใช้ ของ KPI แต่ละข้อ", icon: Target, category: "metrics" },
  { href: "/settings/leave-quota", label: "โควตาวันลา (กระดานผลงานทีม IT)", desc: "กำหนดจำนวนวันลามาตรฐานต่อปี ต่อประเภท สำหรับกระดานผลงานทีม IT", icon: Umbrella, category: "metrics" },
];

const SYSTEM_CATEGORY_ORDER: SystemLinkCategory[] = ["access", "servicedesk", "maintenance", "notify", "data", "asset", "metrics"];
const RECENT_KEY = "nxset-recent";
const RECENT_MAX = 4;

const linkMatches = (l: SystemLink, query: string) => {
  const s = query.trim().toLowerCase();
  return !s || `${l.label} ${l.desc} ${SYSTEM_CATEGORY_LABEL[l.category]}`.toLowerCase().includes(s);
};

/**
 * แท็บตั้งค่าระบบ — ค้นหาได้ กรองตามกลุ่มได้ และจำหน้าที่เพิ่งเปิดไว้ในเบราว์เซอร์ของแต่ละคน (localStorage ความสะดวกรายคน ไม่ใช่ข้อมูลของระบบ)
 * `search` ส่งมา = โหมดผลค้นหารวม: แสดงเฉพาะป้ายที่ตรง ไม่มีแถบเครื่องมือ
 */
function SystemTab({ search }: { search?: string }) {
  const embedded = search !== undefined;
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<SystemLinkCategory | "">("");
  const [recent, setRecent] = useState<string[]>([]);

  // อ่านหลัง mount เท่านั้น — อ่านตอน render แรกทำให้ HTML ของ server กับ client ไม่ตรงกัน
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
      if (Array.isArray(saved)) setRecent(saved.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX));
    } catch { /* เบราว์เซอร์ปิด storage ไว้ = ไม่มีแถวเปิดล่าสุด */ }
  }, []);
  const remember = (href: string) => {
    const next = [href, ...recent.filter((r) => r !== href)].slice(0, RECENT_MAX);
    setRecent(next);
    try { window.localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* เหมือนด้านบน */ }
  };

  const q = embedded ? search : query;
  const tile = (l: SystemLink, small = false) => (
    <Link key={l.href} href={l.href} className={cn("nxset-tile", small && "sm")} onClick={() => remember(l.href)}
      {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      <i aria-hidden="true"><l.icon /></i>
      <b>{l.label}</b>
      {!small && <small>{l.desc}{l.external ? " · เปิดแท็บใหม่" : ""}</small>}
      {/* เปิดแท็บใหม่ต้องเตือนก่อนคลิก ไม่ใช่ให้ผู้ใช้เจอเซอร์ไพรส์หลังคลิกไปแล้ว */}
      {l.external ? <ExternalLink aria-label="เปิดแท็บใหม่" /> : <ChevronRight aria-hidden="true" />}
    </Link>
  );

  const sections = SYSTEM_CATEGORY_ORDER.filter((c) => embedded || !group || group === c).map((c) => ({
    cat: c, links: SYSTEM_LINKS.filter((l) => l.category === c && linkMatches(l, q)),
  })).filter((s) => s.links.length > 0);
  const recentLinks = recent.map((href) => SYSTEM_LINKS.find((l) => l.href === href)).filter((l): l is SystemLink => !!l);

  if (embedded) {
    const hits = sections.flatMap((s) => s.links);
    if (hits.length === 0) return null;
    return (
      <div className="nxset-sgrp">
        <h3>การตั้งค่า · {hits.length}</h3>
        <div className="nxset-tiles">{hits.map((l) => tile(l))}</div>
      </div>
    );
  }

  return (
    <div className="nxset-main">
      <div className="nxset-stool">
        <label className="nxr-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาการตั้งค่า เช่น SLA, สำรอง, LINE" aria-label="ค้นหาการตั้งค่า" />
        </label>
      </div>
      <div className="nxset-sum" role="group" aria-label="กรองตามกลุ่ม">
        <button type="button" className="nxset-chip" aria-pressed={group === ""} onClick={() => setGroup("")}><b>{SYSTEM_LINKS.length}</b>ทั้งหมด</button>
        {SYSTEM_CATEGORY_ORDER.map((c) => (
          <button key={c} type="button" className="nxset-chip" aria-pressed={group === c} onClick={() => setGroup(group === c ? "" : c)}>
            <b>{SYSTEM_LINKS.filter((l) => l.category === c).length}</b>{SYSTEM_CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>

      {!query.trim() && !group && recentLinks.length > 0 && (
        <div className="nxset-sgrp">
          <h3>เปิดล่าสุด</h3>
          <div className="nxset-tiles nxset-recent">{recentLinks.map((l) => tile(l, true))}</div>
        </div>
      )}

      {sections.length > 0 ? sections.map((s) => (
        <div key={s.cat} className="nxset-sgrp">
          <h3>{SYSTEM_CATEGORY_LABEL[s.cat]} · {s.links.length}</h3>
          <div className="nxset-tiles">{s.links.map((l) => tile(l))}</div>
        </div>
      )) : (
        <section className="nx-card nx-still">
          <p className="nxset-empty">ไม่พบ “{query}”{group ? ` ในกลุ่ม ${SYSTEM_CATEGORY_LABEL[group]}` : ""}<br />ลองคำอื่น เช่น SLA, สำรอง, LINE, วันหยุด หรือกด “ทั้งหมด”</p>
        </section>
      )}
    </div>
  );
}

// "vendor" ไม่อยู่ในลิสต์แล้ว — ผู้จำหน่ายย้ายไปหน้า /vendors ทั้งหมด (มี redirect จาก ?tab=vendor ใน next.config)
const VALID_TABS = ["users", "emp", "dept", "position", "kbcat", "stockgroup", "customfields", "system"];

/**
 * หน้าตั้งค่า (ธีม nx) — แบบที่อนุมัติ: docs/mockups/settings-nx-minimal-b.html ("เคาน์เตอร์ถามก่อน")
 * บนสุด = ช่องค้นหาเดียวค้นข้ามทุกหมวด (ผู้ใช้งาน พนักงาน แผนก หน้าตั้งค่า) · ใต้ลงมา = แถบหมวดมีจำนวนกำกับ
 */
export function SettingsClient({ isAdmin, roleOptions, users, employees, departments, categories, kbCategories, stockGroups = [], positions, signupKeysWaiting = 0 }: {
  signupKeysWaiting?: number;
  roleOptions: RoleOption[];
  isAdmin: boolean;
  users: AppUser[];
  employees: EmpCard[];
  departments: NamedItem[];
  categories: { code: string; nameTh: string }[];
  kbCategories: KbCategoryRow[];
  /** กลุ่มคลังสต็อก — แท็บเฉพาะแอดมิน (หน้า server ส่ง [] ให้คนอื่น) */
  stockGroups?: StockGroupRow[];
  positions: PositionRow[];
}) {
  const params = useSearchParams();
  // ผูก tab กับ URL (?tab=) → กดย้อนกลับจากหน้าย่อยระบบแล้วกลับมาแท็บเดิม แต่ /settings เป็น
  // force-dynamic — เดิมสลับแท็บผ่าน router.replace() สั่งให้ Server Component ทั้งหน้ารันใหม่ทุกครั้ง
  // (ผู้ใช้/พนักงาน/แผนก/... ทุก query) ทั้งที่ข้อมูลทุกแท็บโหลดมาเป็น props ครบอยู่แล้ว — ใช้ state
  // ในเครื่องเป็นแหล่งความจริง แล้ว sync URL ด้วย history.replaceState ตรงๆ แทน (ไม่ยิง navigation จริง)
  const [tab, setTabState] = useState(() => {
    const urlTab = params.get("tab");
    return urlTab && VALID_TABS.includes(urlTab) ? urlTab : "users";
  });
  const [find, setFind] = useState("");
  const [empDept, setEmpDept] = useState("");
  const setTab = (k: string) => {
    setTabState(k);
    setFind("");
    if (k !== "emp") setEmpDept("");
    window.history.replaceState(null, "", `/settings?tab=${k}`);
  };
  const deptOpts = departments.map((d) => ({ id: d.id, name: d.name }));
  const positionNames = positions.map((p) => p.name);
  const userPeople = useMemo(() => users.map(userToPerson), [users]);
  const empPeople = useMemo(() => employees.map(empToPerson), [employees]);
  // คนที่ใช้แต่ละตำแหน่ง (ใช้กางรายชื่อในแท็บตำแหน่งงาน) — ผู้ใช้งานที่ผูกกับพนักงานที่ใช้ตำแหน่งเดียวกันอยู่แล้วไม่นับซ้ำ
  const positionMembers = useMemo<PositionMember[]>(() => {
    const out: PositionMember[] = [];
    for (const e of employees) {
      if (e.jobTitle) out.push({ id: `e${e.id}`, title: e.jobTitle, name: employeeDisplayName(e.name, e.nickname), sub: e.departmentName, kind: "employee", isActive: e.isActive });
    }
    const empByCode = new Map(employees.filter((e) => e.code).map((e) => [e.code!, e]));
    for (const u of users) {
      if (!u.jobTitle) continue;
      const linked = u.employeeCode ? empByCode.get(u.employeeCode) : undefined;
      if (linked && linked.jobTitle === u.jobTitle) continue;
      out.push({ id: `u${u.id}`, title: u.jobTitle, name: [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email, sub: u.email, kind: "user", isActive: u.isActive });
    }
    return out;
  }, [employees, users]);

  const tabs: { k: string; l: string; n?: number; sep?: boolean }[] = [
    { k: "users", l: "ผู้ใช้งาน", n: users.length },
    { k: "emp", l: "พนักงาน", n: employees.length },
    { k: "dept", l: "แผนก", n: departments.length, sep: true },
    { k: "position", l: "ตำแหน่งงาน", n: positions.length },
    ...(isAdmin ? [
      { k: "kbcat", l: "หมวดคลังความรู้", n: kbCategories.length },
      { k: "stockgroup", l: "กลุ่มคลังสต็อก", n: stockGroups.length },
      { k: "customfields", l: "ช่องเพิ่มเติม" },
      { k: "system", l: "ตั้งค่าระบบ", n: SYSTEM_LINKS.length, sep: true },
    ] : []),
  ];

  const searching = find.trim() !== "";
  const hitCount = searching
    ? (isAdmin ? userPeople.filter((p) => personMatches(p, find)).length : 0)
      + empPeople.filter((p) => personMatches(p, find)).length
      + departments.filter((d) => deptMatches(d, find)).length
      + (isAdmin ? SYSTEM_LINKS.filter((l) => linkMatches(l, find)).length : 0)
    : 0;
  const openEmployeesOf = (deptName: string) => { setTabState("emp"); setFind(""); setEmpDept(deptName); window.history.replaceState(null, "", "/settings?tab=emp"); };

  return (
      <div className="nasx">
        <NxFx />
        <div className="nxr nxrp nxset">
          <div className="nxr-wrap">
            <div className="nxset-top">
              <div>
                <h1>ตั้งค่า</h1>
                <p>ผู้ใช้งาน พนักงาน ข้อมูลหลัก และการตั้งค่าของระบบ</p>
              </div>
              <label className="nxset-find">
                <Search aria-hidden="true" />
                <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="ค้นหาคน แผนก หรือการตั้งค่า" aria-label="ค้นหาคน แผนก หรือการตั้งค่า" />
              </label>
            </div>

            <div className="nxset-tabs" role="tablist" aria-label="หมวดของหน้าตั้งค่า">
              {tabs.map((t) => (
                <span key={t.k} style={{ display: "contents" }}>
                  {t.sep && <span className="nxset-sep" aria-hidden="true" />}
                  <button type="button" role="tab" className="nxset-tb" aria-selected={!searching && tab === t.k} onClick={() => setTab(t.k)}>
                    {t.l}{t.n != null && <span>{t.n}</span>}
                  </button>
                </span>
              ))}
            </div>

            {searching ? (
              <div className="nxset-main">
                {isAdmin && <PeopleDirectory kind="user" search={find} roleOptions={roleOptions} people={userPeople} departments={deptOpts} jobTitles={positionNames} />}
                <PeopleDirectory kind="employee" search={find} people={empPeople} departments={deptOpts} jobTitles={positionNames} />
                <DepartmentsTab search={find} items={departments} employees={employees} onOpenEmployees={openEmployeesOf} />
                {isAdmin && <SystemTab search={find} />}
                {hitCount === 0 && (
                  <section className="nx-card nx-still">
                    <p className="nxset-empty">ไม่พบ “{find}”<br />ลองค้นด้วยชื่อ รหัสพนักงาน อีเมล ชื่อแผนก หรือคำอย่าง SLA, สำรอง, LINE</p>
                  </section>
                )}
              </div>
            ) : (
              <>
                {tab === "users" && (isAdmin
                  ? <PeopleDirectory kind="user" roleOptions={roleOptions} people={userPeople} departments={deptOpts} jobTitles={positionNames} toolbarExtra={<><BackfillButton /><SignupKeysButton waitingCount={signupKeysWaiting} /></>} />
                  : <section className="nx-card nx-still"><p className="nxset-empty">เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการผู้ใช้ได้</p></section>)}
                {tab === "emp" && (
                  <PeopleDirectory key={empDept} kind="employee" people={empPeople} departments={deptOpts} jobTitles={positionNames} initialDept={empDept || undefined}
                    toolbarExtra={<Link className="nxr-btn" href="/settings/employees/dashboard"><LayoutDashboard aria-hidden="true" />ภาพรวมตามแผนก</Link>} />
                )}
                {tab === "dept" && <DepartmentsTab items={departments} employees={employees} onOpenEmployees={openEmployeesOf} />}
                {tab === "position" && <PositionTab positions={positions} members={positionMembers} />}
                {tab === "kbcat" && isAdmin && <KbCategoryTab categories={kbCategories} />}
                {tab === "stockgroup" && isAdmin && <StockGroupTab groups={stockGroups} />}
                {tab === "customfields" && isAdmin && <CustomFieldsTab categories={categories} />}
                {tab === "system" && isAdmin && <SystemTab />}
              </>
            )}
          </div>
        </div>
      </div>
  );
}
