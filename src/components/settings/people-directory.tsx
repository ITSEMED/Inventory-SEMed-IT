"use client";

/**
 * PeopleDirectory — การ์ดรูปเต็ม + drawer โปรไฟล์
 * ใช้ได้ทั้งแท็บ "พนักงาน" (kind=employee) และ "ผู้ใช้งาน" (kind=user)
 * เชื่อมกับ server actions จริง + อัปโหลดรูป + เพิ่ม/แก้ไข/ลบ/เปิด-ปิด
 *
 * เขียนใหม่ทั้งไฟล์ (ส.ค. 2569) — เดิมเป็น inline style สี hex ล้วน ~200 จุด ไม่ใช้ token ของธีมเลย
 * = ใช้ได้แค่โหมดมืดเท่านั้น (ในโหมดสว่างตัวหนังสือขาวบนพื้นขาว/ปุ่มมองไม่เห็น)
 * ตอนนี้ใช้ token กลาง (bg-card/text-foreground/border-border ฯลฯ) ตาม DESIGN.md ทั้งหมด
 */

import React, { useMemo, useRef, useState, useEffect, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RoleOptionsProvider, RolePicker, UserRolesDialog, defaultRoleIds, useRoleOptions, type RoleOption } from "./role-picker";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  createEmployee, updateEmployee, deleteEmployee, setEmployeeActive, getEmployeeHistory, mergeEmployees,
} from "@/lib/actions/masterdata";
import { createUser, updateUser, deleteUser, setUserActive, resetUserPassword, grantUserFromEmployee } from "@/lib/actions/users";
import { uploadEmployeePhoto, uploadUserPhoto, removeUserPhoto } from "@/lib/actions/media";
import { returnAsset } from "@/lib/actions/assets";
import { employeeDisplayName, todayISOInThailand } from "@/lib/utils";
import dynamic from "next/dynamic";
// react-easy-crop หนักและใช้เฉพาะตอนผู้ใช้เลือกรูปจริง — โหลดตอนเปิดกล่องครอปเท่านั้น
import "./nx-settings-profile.css";
import { OffboardingDialog } from "./offboarding-dialog";
import { OnboardingDialog } from "./onboarding-dialog";
import { OnboardingStrip } from "./onboarding-strip";
const CropDialog = dynamic(() => import("@/components/ui/crop-dialog").then((m) => m.CropDialog), { ssr: false });

export type DirAsset = { id: number; tag: string; type: string; model: string; serial: string };
export type Person = {
  id: number;
  code: string;
  employeeCode?: string | null;   // รหัสจริง (nullable) — สำหรับแก้ไข
  name: string;
  subtitle: string;       // ตำแหน่ง · แผนก
  role: string;           // jobTitle / ตำแหน่ง
  dept: string;
  departmentId: number | null;
  email: string;
  phone: string;
  permLabel: string;      // "ผู้ดูแล" / "เจ้าหน้าที่" / "ผู้ใช้งาน"
  isAdmin: boolean;
  isActive: boolean;
  deviceCount: number;
  disbursed: number | null;
  photoUrl: string | null;
  assets: DirAsset[];
  roleIds?: number[];
  roleNames?: string[];
  firstName?: string | null;
  lastName?: string | null;
  nickname?: string | null;
  m365Plan?: string | null;   // null | "basic" | "standard"
  /** ระบบที่มีสิทธิ์อยู่ตอนนี้จริง จากใบขอ/แก้ไขสิทธิ์ที่อนุมัติครบแล้วล่าสุด (เฉพาะ kind=employee) */
  currentSystems?: string[];
  team?: string | null;       // เฉพาะ kind=user — ใช้โชว์ในหน้ามอบหมายงาน/Dispatch Board
  level?: string | null;
  /** เฉพาะ kind=employee — วันที่เริ่มงาน/พ้นสภาพ (yyyy-mm-dd) ใช้ทำกราฟคนเข้า-ออกที่ /settings/employees/dashboard */
  hireDate?: string | null;
  resignDate?: string | null;
  /** เฉพาะ kind=employee — ที่มาของค่า m365Plan (sync จาก M365 หรือ IT กรอกเอง) */
  m365PlanManualOverride?: boolean;
  m365LastSyncAt?: string | null;
  /** บัญชี Super admin (AppUser.isProtected) หรือพนักงานที่ผูกกับบัญชีนั้น — null = ทั่วไป */
  protection?: Protection;
};

/** "self" = เจ้าของดูบัญชีตัวเอง (แก้ไขได้ ลบ/ปิดไม่ได้) · "locked" = คนอื่นดู (แตะไม่ได้เลย)
 *  แค่ซ่อนปุ่ม — ด่านจริงคือ assertNotProtectedUser ฝั่ง server (แบบ B: docs/mockups/settings-super-admin-badge.html) */
export type Protection = "self" | "locked" | null;
const SA_LOCK_TIP = "Super admin — แก้ไข ลบ หรือปิดใช้งานได้เฉพาะเจ้าของบัญชี";
const SA_ACTIVE_TIP = "Super admin ต้องเปิดใช้งานเสมอ";
const LockIc = () => <Ic d="M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 8 0v4" w={14} sw={2} />;
function SaTag() {
  return (
    <span className="nxset-tag sa" title={SA_LOCK_TIP}>
      <Ic d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4" w={13} sw={2} />Super admin
    </span>
  );
}

type HistoryItem = { action: string; item: string; date: string };
type ProfileTab = "info" | "dev" | "his" | "acc";
type Dept = { id: number; name: string };


/* --------------------------- Icons -------------------------------- */
/** สอง tone: shield กรอกสี primary + checkmark สี primary-foreground (ประกันคอนทราสต์กับพื้นเติมเสมอ) */
const Verified = ({ size = 17 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flex: "none" }} aria-hidden>
    <path d="M12 2l2.4 1.8 3 .1 1 2.8 2.4 1.7-.9 2.9.9 2.9-2.4 1.7-1 2.8-3 .1L12 22l-2.4-1.8-3-.1-1-2.8L3.2 15.6l.9-2.9-.9-2.9 2.4-1.7 1-2.8 3-.1L12 2z" fill="hsl(var(--primary))" />
    <path d="M8.5 12.2l2.3 2.3 4.7-4.7" stroke="hsl(var(--primary-foreground))" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
/** ไอคอนเส้นบาง — สี currentColor เสมอ กำหนดสีผ่าน className ของ element ที่ครอบ/ตัว svg เอง */
function Ic({ d, className, w = 14, sw = 1.8 }: { d: string; className?: string; w?: number; sw?: number }) {
  return (
    <svg width={w} height={w} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} className={cn("shrink-0", className)} aria-hidden>
      <path d={d} />
    </svg>
  );
}
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/**
 * วันเริ่มงานที่เก่าที่สุดที่เลือกได้ใน DatePicker
 *
 * จำเป็นต้องส่ง `min` เข้าไปเสมอ เพราะ `yearRange()` ใน date-picker.tsx ตั้งค่าเริ่มต้นไว้แค่
 * "ปีนี้ ±15 ปี" เมื่อไม่มี min/max — และ DatePicker ตัวนี้ไม่มีช่องพิมพ์วันที่เอง เลือกได้จาก
 * dropdown ปีเท่านั้น ถ้าไม่ส่ง min พนักงานที่อายุงานเกิน 15 ปีจะกรอกวันเริ่มงานจริงไม่ได้เลย
 * ทั้งที่ฟีเจอร์นี้ตั้งใจให้กรอกย้อนหลังทีละคนตั้งแต่แรก
 */
const MIN_HIRE_DATE = "1970-01-01";

/** yyyy-mm-dd → "12 ม.ค. 2569" — วันที่เริ่มงาน/พ้นสภาพในโปรไฟล์พนักงาน (ปี พ.ศ. ตามธรรมเนียมระบบนี้) */
function formatDateTH(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${d} ${MONTHS[m - 1]} ${y + 543}`;
}

/** อายุงานจาก hireDate ถึงวันนี้ — "2 ปี 3 เดือน" / "8 เดือน" / "วันนี้" คืน null ถ้ายังไม่ระบุวันเริ่มงาน */
function formatTenure(hireDateIso: string | null | undefined): string | null {
  if (!hireDateIso) return null;
  const [y, m, d] = hireDateIso.split("-").map(Number);
  if (!y || !m || !d) return null;
  const start = new Date(y, m - 1, d);
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months--;
  if (months < 0) return null; // hireDate อยู่ในอนาคต — ข้อมูลกรอกผิด ไม่แสดงอายุงานที่ติดลบ
  const years = Math.floor(months / 12);
  const restMonths = months % 12;
  if (years === 0 && restMonths === 0) return "เพิ่งเริ่มงาน";
  return [years > 0 ? `${years} ปี` : null, restMonths > 0 ? `${restMonths} เดือน` : null].filter(Boolean).join(" ");
}

function Photo({ photo, name, fit, sizes }: { photo?: string | null; name: string; fit: "cover" | "contain"; sizes: string }) {
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    // next/image: lazy-load (โหลดเฉพาะที่เลื่อนเห็น) + ย่อขนาดตามที่แสดงจริง (AVIF/WebP) → หน้าตั้งค่าเบา/เร็วขึ้น
    return (
      <>
        {/* contain = แสดงเต็มรูปทั้ง 9:16 และจัตุรัสเดิม ช่องที่เหลือเติมด้วยรูปเดียวกันแบบเบลอ */}
        {fit === "contain" && (
          <Image
            src={photo}
            alt=""
            aria-hidden="true"
            fill
            sizes="64px"
            style={{ objectFit: "cover", scale: "1.15", filter: "blur(22px) brightness(0.55)" }}
          />
        )}
        <Image
          src={photo}
          alt={name}
          fill
          sizes={sizes}
          quality={90}
          onError={() => setBroken(true)}
          style={{ objectFit: fit, objectPosition: "center top" }}
        />
      </>
    );
  }
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-muted/60 to-card">
      <div className="flex h-[92px] w-[92px] items-center justify-center rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/25 to-primary/10 text-[30px] font-bold text-primary">
        {initials(name)}
      </div>
    </div>
  );
}

/**
 * Microsoft 365 license — 4 สถานะ
 *
 * null กับ "none" ต่างกันคนละเรื่องและต้องแยกให้ออกด้วยตา:
 *   null   = ยังไม่ได้ตรวจคนนี้ (ค่าตั้งต้นของทุกแถวที่ยังไม่ได้กรอก)
 *   "none" = ตรวจแล้ว ยืนยันว่าไม่มี license
 * ถ้าปนกันแล้วเขียนว่า "ไม่มี" ทั้งคู่ หน้าจอจะโกหกตอนกวาดตาหาคนที่ยังไม่มี
 *
 * ใช้โทนม่วง (violet-*) เพราะการ์ดถูกครองด้วย primary ทั้งใบ (สถานะ/บทบาท/รหัส/อุปกรณ์)
 * ถ้าใช้ primary อีกจะกลืนหายตอนกวาดตา
 * Standard ทึบกว่า Basic โดยตั้งใจ เพราะแพงกว่าราว 2.5 เท่า มองทั้งกริดแล้วเห็นความเข้มข้นของค่าใช้จ่าย
 */
const M365_STYLE = {
  standard: { label: "M365 Standard", short: "Standard", dot: "bg-violet", text: "text-violet", border: "border-violet/55", bg: "bg-violet/15" },
  basic:    { label: "M365 Basic",    short: "Basic",    dot: "bg-violet/70", text: "text-violet", border: "border-violet/30", bg: "bg-card/60" },
  none:     { label: "ไม่มี M365",     short: "ไม่มี",     dot: "bg-muted-foreground/50", text: "text-muted-foreground", border: "border-border", bg: "bg-card/60" },
  unset:    { label: "ยังไม่ระบุ",      short: "ยังไม่ระบุ", dot: "bg-muted-foreground/30", text: "text-muted-foreground", border: "border-border/60", bg: "bg-card/40" },
} as const;

type M365Key = keyof typeof M365_STYLE;
/** null/"" → unset · ค่าที่ไม่รู้จัก → unset (กันข้อมูลเก่าหลุดมาแล้วหน้าพัง) */
const m365Key = (plan?: string | null): M365Key =>
  plan === "standard" || plan === "basic" || plan === "none" ? plan : "unset";
export const m365Style = (plan?: string | null) => M365_STYLE[m365Key(plan)];
const hasM365 = (plan?: string | null) => plan === "basic" || plan === "standard";

/** ไอคอนตาราง 4 ช่องแบบ Microsoft — สื่อความหมายโดยไม่ต้องใช้สีแบรนด์ที่ตบกับธีม */
export function M365Ic({ className, size = 13 }: { className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="1" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1" />
    </svg>
  );
}

/* --------------------------- Component ---------------------------- */
export function PeopleDirectory({ roleOptions = [], ...props }: PeopleDirectoryProps & { roleOptions?: RoleOption[] }) {
  return <RoleOptionsProvider value={roleOptions}><PeopleDirectoryInner {...props} /></RoleOptionsProvider>;
}

type PeopleDirectoryProps = {
  kind: "employee" | "user"; people: Person[]; departments: Dept[]; jobTitles: string[];
  /** ส่งมา = โหมดผลค้นหารวมของหน้าตั้งค่า: กรองด้วยคำนี้ แสดงเป็นรายการ ไม่มีแถบตัวกรอง และไม่วาดอะไรเลยถ้าไม่พบ */
  search?: string;
  /** แผนกที่กรองไว้ตอนเปิด (มาจากปุ่ม "เปิดในหน้าพนักงาน" ของแท็บแผนก) */
  initialDept?: string;
  /** ปุ่มเสริมของแท็บ วางก่อนปุ่มเพิ่ม (เช่น ผูกผู้ใช้กับพนักงาน, ภาพรวมตามแผนก) */
  toolbarExtra?: React.ReactNode;
};

/** ตรงกับคำค้นหรือไม่ — ใช้ร่วมกับช่องค้นหารวมของหน้าตั้งค่า (settings-client.tsx) */
export function personMatches(m: Person, query: string): boolean {
  const s = query.trim().toLowerCase();
  return !s || [m.name, m.nickname, m.code, m.role, m.dept, m.email].some((f) => (f ?? "").toLowerCase().includes(s));
}

const PAGE_SIZE = 20;
const ALL_DEPTS = "ทั้งหมด";

function PeopleDirectoryInner({ kind, people, departments, jobTitles, search, initialDept, toolbarExtra }: PeopleDirectoryProps) {
  const router = useRouter();
  const [, startTx] = useTransition();
  const embedded = search !== undefined;
  const [dept, setDept] = useState(initialDept ?? ALL_DEPTS);
  const [status, setStatus] = useState<"all" | "on" | "off">("all");
  const [adminOnly, setAdminOnly] = useState(false);
  const [view, setView] = useState<"card" | "list">("card");
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [onboardKey, setOnboardKey] = useState(0);
  const [pending, setPending] = useState<Person | null>(null); // delete-with-devices warning
  const [mergeFrom, setMergeFrom] = useState<Person | null>(null); // รวมโปรไฟล์ซ้ำ (employee)
  const [resignFor, setResignFor] = useState<Person | null>(null); // ถามวันที่พ้นสภาพก่อนปิดใช้งาน (employee)
  const { confirm, dialog: confirmDialog } = useConfirm();

  const deptNames = useMemo(() => Array.from(new Set(people.map((p) => p.dept).filter(Boolean))).sort((a, b) => a.localeCompare(b, "th")), [people]);
  // ทีมงาน/ระดับ ที่เคยกรอกไว้จริง — ใช้ทำ Combobox กันพิมพ์ซ้ำ (ตำแหน่งงานมาจาก master list "Position" แทน ดู jobTitles prop)
  const teamOptions = useMemo(() => Array.from(new Set(people.map((p) => p.team).filter((v): v is string => !!v))), [people]);
  const levelOptions = useMemo(() => Array.from(new Set(people.map((p) => p.level).filter((v): v is string => !!v))), [people]);
  const total = people.length;
  const online = people.filter((m) => m.isActive).length;
  const adminCount = people.filter((m) => m.isAdmin).length;
  const [suspOnly, setSuspOnly] = useState(false);
  const suspCount = useMemo(() => (kind === "employee" ? people.filter(isSuspicious).length : 0), [people, kind]);
  // "มี M365" / "ยังไม่ระบุ" — เลือกได้ทีละตัว (กดซ้ำเพื่อยกเลิก) เหมือนปุ่มน่าสงสัย
  const [m365Filter, setM365Filter] = useState<"has" | "unset" | null>(null);
  const m365Counts = useMemo(() => {
    if (kind !== "employee") return { has: 0, basic: 0, standard: 0, unset: 0 };
    let basic = 0, standard = 0, unset = 0;
    for (const p of people) {
      const k = m365Key(p.m365Plan);
      if (k === "basic") basic++; else if (k === "standard") standard++; else if (k === "unset") unset++;
    }
    return { has: basic + standard, basic, standard, unset };
  }, [people, kind]);

  // ขาดแผนก / ขาดตำแหน่ง — นับเฉพาะคนที่ยังใช้งานอยู่ (คนพ้นสภาพแล้วไม่ต้องตามเติม) ผู้ใช้ขอ 2569-10-17
  const [missing, setMissing] = useState<"dept" | "role" | null>(null);
  const missCounts = useMemo(() => {
    if (kind !== "employee") return { dept: 0, role: 0 };
    let dept = 0, role = 0;
    for (const p of people) if (p.isActive) { if (!p.departmentId) dept++; if (!p.role) role++; }
    return { dept, role };
  }, [people, kind]);

  const team = embedded
    ? people.filter((m) => personMatches(m, search))
    : people
        .filter((m) => dept === ALL_DEPTS || m.dept === dept)
        .filter((m) => status === "all" || (status === "on") === m.isActive)
        .filter((m) => !adminOnly || m.isAdmin)
        .filter((m) => !suspOnly || isSuspicious(m))
        .filter((m) => m365Filter === null || (m365Filter === "has" ? hasM365(m.m365Plan) : m.m365Plan == null))
        .filter((m) => missing === null || (m.isActive && (missing === "dept" ? !m.departmentId : !m.role)));
  const filtering = dept !== ALL_DEPTS || status !== "all" || adminOnly || suspOnly || m365Filter !== null || missing !== null;
  const clearFilters = () => { setDept(ALL_DEPTS); setStatus("all"); setAdminOnly(false); setSuspOnly(false); setM365Filter(null); setMissing(null); setPage(0); };
  // ตัวกรองเปลี่ยนแล้วหน้าที่เปิดอยู่อาจเกินจำนวนหน้าจริง — หนีบไว้แทนการ reset ใน effect
  const pageCount = Math.max(1, Math.ceil(team.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const shown = embedded ? team : team.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const openMember = openId != null ? people.find((m) => m.id === openId) ?? null : null;

  const doDelete = (m: Person) => {
    setPending(null); setOpenId(null); setEditMode(false);
    startTx(async () => {
      const r = kind === "employee" ? await deleteEmployee(m.id) : await deleteUser({ id: m.id });
      if (r.ok) { toast.success(`ลบ ${m.name} แล้ว`); router.refresh(); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  };
  // ถามยืนยันก่อนลบเสมอ ไม่ว่าจะถือครองอุปกรณ์อยู่หรือไม่ — เดิมกด "ลบ" ตอนไม่มีอุปกรณ์แล้วลบทันที
  // ไม่มีป๊อปอัปเตือนเลย (เขียนเงื่อนไขไว้ให้ผ่านเฉพาะเคสมีอุปกรณ์เท่านั้น) กดพลาดแล้วกู้คืนจากถังขยะ
  // ได้ก็จริง แต่ไม่ควรให้ปุ่มเดียวลบข้อมูลคนได้ทันทีโดยไม่ถามเลยสักครั้ง
  const requestRemove = (m: Person) => setPending(m);
  // ปิดใช้งานต้องถามก่อนเสมอ (ผู้ใช้สั่ง 2569-10-09 — เคยปิดบัญชีผู้ดูแลระบบโดยไม่ตั้งใจ):
  //   พนักงาน → หน้าต่างลาออก (OffboardingDialog: วันพ้นสภาพ + ติ๊กของที่ได้คืน + ปิดสิทธิ์) · ผู้ใช้ → กล่องยืนยัน เตือนเพิ่มถ้าเป็นผู้ดูแลระบบ
  // ถามให้จบก่อนแล้วค่อย startTransition (เปิด dialog จากใน transition ทำให้ปุ่มค้างเงียบๆ บน React 19)
  const toggleActive = async (m: Person) => {
    if (kind === "employee" && m.isActive) { setResignFor(m); return; }
    if (kind === "user" && m.isActive) {
      const activeAdmins = people.filter((p) => p.isAdmin && p.isActive).length;
      const ok = await confirm({
        title: `ปิดใช้งาน ${m.name}?`,
        description: m.isAdmin
          ? `บัญชีนี้เป็นผู้ดูแลระบบ และจะล็อกอินไม่ได้ทันที ตอนนี้มีผู้ดูแลระบบที่เปิดใช้งาน ${activeAdmins} คน ข้อมูลและประวัติยังอยู่ครบ เปิดกลับได้ทุกเมื่อ`
          : "บัญชีนี้จะล็อกอินเข้าระบบไม่ได้ทันที ข้อมูลและประวัติยังอยู่ครบ เปิดกลับได้ทุกเมื่อ",
        confirmLabel: "ยืนยันปิดใช้งาน",
        tone: "destructive",
      });
      if (!ok) return;
    }
    startTx(async () => {
      const r = kind === "employee" ? await setEmployeeActive(m.id, true) : await setUserActive({ id: m.id, isActive: !m.isActive });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  const chip = (label: string, n: number, pressed: boolean, onClick: () => void, opts?: { sub?: string; warn?: boolean; title?: string }) => (
    <button type="button" className={cn("nxset-chip", opts?.warn && "warn")} aria-pressed={pressed} title={opts?.title} onClick={() => { onClick(); setPage(0); }}>
      <b>{n}</b>{label}{opts?.sub && <small>{opts.sub}</small>}
    </button>
  );
  const itemProps = (m: Person) => ({
    m, kind,
    onOpen: () => { setOpenId(m.id); setEditMode(false); },
    onEdit: () => { setOpenId(m.id); setEditMode(true); },
    onRemove: () => requestRemove(m),
    onToggle: () => toggleActive(m),
  });
  const kindLabel = kind === "employee" ? "พนักงาน" : "ผู้ใช้งาน";

  return (
    <div className="nxset-main">
      <style>{KEYFRAMES}</style>
      {confirmDialog}

      {!embedded && (
        <div className="nxset-head">
          <div className="nxset-sum" role="group" aria-label={`กรอง${kindLabel}`}>
            {chip("ทั้งหมด", total, !filtering, clearFilters)}
            {chip(kind === "employee" ? "ใช้งาน" : "เปิดใช้งาน", online, status === "on", () => setStatus((v) => (v === "on" ? "all" : "on")))}
            {chip(kind === "employee" ? "ปิด" : "ปิดใช้งาน", total - online, status === "off", () => setStatus((v) => (v === "off" ? "all" : "off")))}
            {kind === "user" && chip("ผู้ดูแลระบบ", adminCount, adminOnly, () => setAdminOnly((v) => !v))}
            {kind === "employee" && chip("มี M365", m365Counts.has, m365Filter === "has", () => setM365Filter((v) => (v === "has" ? null : "has")), { sub: `Basic ${m365Counts.basic} · Standard ${m365Counts.standard}` })}
            {kind === "employee" && chip("ยังไม่ระบุ M365", m365Counts.unset, m365Filter === "unset", () => setM365Filter((v) => (v === "unset" ? null : "unset")), { title: "ยังไม่ได้ระบุว่ามี license หรือไม่ — คนละอย่างกับ “ยืนยันแล้วว่าไม่มี”" })}
            {kind === "employee" && missCounts.dept > 0 && chip("ยังไม่มีแผนก", missCounts.dept, missing === "dept", () => setMissing((v) => (v === "dept" ? null : "dept")), { warn: true, title: "พนักงานที่ใช้งานอยู่แต่ยังไม่ได้เลือกแผนก" })}
            {kind === "employee" && missCounts.role > 0 && chip("ยังไม่มีตำแหน่ง", missCounts.role, missing === "role", () => setMissing((v) => (v === "role" ? null : "role")), { warn: true, title: "พนักงานที่ใช้งานอยู่แต่ยังไม่ได้เลือกตำแหน่งงาน" })}
            {kind === "employee" && suspCount > 0 && chip("น่าสงสัย", suspCount, suspOnly, () => setSuspOnly((v) => !v), { warn: true, title: "แสดงเฉพาะแถวที่อาจเป็นอุปกรณ์ใส่ผิด (รหัสคล้าย asset id / ไม่มีอีเมล+แผนก)" })}
          </div>
          <div className="nxset-acts">
            {deptNames.length > 0 && (
              <Select className="nxset-sel" aria-label="แผนก" value={dept} onChange={(e) => { setDept(e.target.value); setPage(0); }}>
                <option value={ALL_DEPTS}>ทุกแผนก</option>
                {deptNames.map((d) => <option key={d} value={d}>{d}</option>)}
              </Select>
            )}
            <div className="nx-seg" role="group" aria-label="มุมมอง">
              <button type="button" aria-pressed={view === "card"} onClick={() => setView("card")}>การ์ดรูป</button>
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>รายการ</button>
            </div>
            {toolbarExtra}
            {kind === "employee" && <button type="button" className="nxr-btn" onClick={() => setOnboardOpen(true)}><Ic d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6" w={16} sw={2} />รับพนักงานใหม่</button>}
            <button type="button" className="nxr-btn pri" onClick={() => setAddOpen(true)}>
              <Ic d="M12 5v14M5 12h14" w={16} sw={2} />{kind === "employee" ? "เพิ่มพนักงาน" : "เพิ่มผู้ใช้"}
            </button>
          </div>
        </div>
      )}
      {kind === "employee" && !embedded && <OnboardingStrip reloadKey={onboardKey} />}

      {embedded && team.length > 0 && <p className="nxset-gh">{kindLabel} · {team.length}</p>}

      {shown.length > 0 ? (
        !embedded && view === "card" ? (
          <div className="nxset-cards">{shown.map((m) => <PersonCard key={m.id} {...itemProps(m)} />)}</div>
        ) : (
          <section className="nx-card nx-still nxset-list">{shown.map((m) => <PersonRow key={m.id} {...itemProps(m)} />)}</section>
        )
      ) : !embedded && (
        <section className="nx-card nx-still">
          <p className="nxset-empty">
            {total > 0 && filtering ? "ไม่มีรายชื่อในตัวกรองนี้" : "ยังไม่มีรายชื่อในระบบ"}<br />
            {total > 0 && filtering ? "กดล้างตัวกรองเพื่อดูทั้งหมด" : "เริ่มด้วยการเพิ่มรายชื่อคนแรก"}
          </p>
          {total > 0 && filtering && <div className="nxset-acts" style={{ justifyContent: "center" }}><button type="button" className="nxr-btn" onClick={clearFilters}>ล้างตัวกรอง</button></div>}
        </section>
      )}

      {!embedded && team.length > PAGE_SIZE && (
        <div className="nxset-pg">
          <span>แสดง {safePage * PAGE_SIZE + 1}–{Math.min(team.length, (safePage + 1) * PAGE_SIZE)} จาก {team.length} คน</span>
          <div className="nxset-acts">
            <button type="button" className="nxr-btn" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>ก่อนหน้า</button>
            <button type="button" className="nxr-btn" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>ถัดไป</button>
          </div>
        </div>
      )}

      {/* Drawer — แผงเลื่อนจากขวาของ Dialog กลาง (เดิมทำเอง: Esc ไม่ปิด, Tab หลุดไปหน้าข้างหลัง,
          แตะแถบเมนูล่างทะลุได้ทั้งที่แผงยังเปิด — วัดจากเว็บจริง 2569-09-29)
          ระหว่างโหมดแก้ไข: คลิกนอกแผง/กด Esc ไม่ปิด กันข้อมูลที่พิมพ์ค้างหาย (ปิดด้วย ✕ หรือยกเลิก) */}
      {openMember && (
        <Dialog open onOpenChange={(v) => { if (!v) { setOpenId(null); setEditMode(false); } }}>
          <DialogContent side="right" hideClose className="drawer-scroll p-0" aria-describedby={undefined}
            onEscapeKeyDown={(e) => { if (editMode) e.preventDefault(); }}
            onInteractOutside={(e) => { if (editMode) e.preventDefault(); }}>
            <DialogTitle className="sr-only">{openMember.name}</DialogTitle>
            <ProfileDrawer key={openMember.id} m={openMember} kind={kind} departments={departments} editMode={editMode}
              jobTitles={jobTitles} teamOptions={teamOptions} levelOptions={levelOptions}
              onClose={() => { setOpenId(null); setEditMode(false); }} onEnterEdit={() => setEditMode(true)} onCancelEdit={() => setEditMode(false)}
              onRemove={() => requestRemove(openMember)} onSaved={() => { setEditMode(false); router.refresh(); }} onToggle={() => toggleActive(openMember)}
              onMerge={kind === "employee" ? () => { setMergeFrom(openMember); setOpenId(null); } : undefined} />
          </DialogContent>
        </Dialog>
      )}

      {onboardOpen && <OnboardingDialog onClose={() => setOnboardOpen(false)} onDone={() => { setOnboardOpen(false); setOnboardKey((k) => k + 1); router.refresh(); }} />}
      {/* Add dialog */}
      {addOpen && <AddDialog kind={kind} departments={departments} jobTitles={jobTitles} onClose={() => setAddOpen(false)} onDone={() => { setAddOpen(false); router.refresh(); }} />}

      {/* Merge duplicate profiles (employee) */}
      {mergeFrom && <MergeEmployeeDialog from={mergeFrom} people={people} onClose={() => setMergeFrom(null)} onDone={() => { setMergeFrom(null); router.refresh(); }} />}

      {/* ถามวันที่พ้นสภาพก่อนปิดใช้งาน (employee) */}
      {resignFor && <OffboardingDialog employeeId={resignFor.id} name={resignFor.name} onClose={() => setResignFor(null)} onDone={() => { setResignFor(null); router.refresh(); }} />}

      {/* ยืนยันก่อนลบเสมอ (employee/user) — ข้อความเปลี่ยนตามว่าถือครองอุปกรณ์อยู่หรือไม่ */}
      {pending && (
        <Dialog open onOpenChange={(v) => { if (!v) setPending(null); }}>
          <DialogContent className="block max-w-[400px] rounded-[20px] border border-destructive/30 p-[26px]" aria-describedby={undefined}>
            <div className="mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/10">
              <Ic d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" className="text-destructive" w={26} sw={1.8} />
            </div>
            {pending.deviceCount > 0 ? (
              <>
                <DialogTitle className="m-0 text-lg font-bold">ยังถือครองอุปกรณ์อยู่</DialogTitle>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
                  <b className="text-foreground">{pending.name}</b> ยังถือครอง <b className="text-destructive">{pending.deviceCount} อุปกรณ์</b> — ระบบจะคืนอุปกรณ์ทั้งหมดเข้าคลังอัตโนมัติก่อนลบ
                </p>
              </>
            ) : (
              <>
                <DialogTitle className="m-0 text-lg font-bold">ยืนยันการลบ</DialogTitle>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
                  ต้องการลบ <b className="text-foreground">{pending.name}</b> ใช่ไหม — กู้คืนได้ภายหลังที่ถังขยะ (Settings &gt; ถังขยะ)
                </p>
              </>
            )}
            <div className="mt-[22px] flex gap-2.5">
              <Button variant="outline" onClick={() => setPending(null)} className="flex-1">ยกเลิก</Button>
              <Button variant="destructive" onClick={() => doDelete(pending)} className="flex-1">{pending.deviceCount > 0 ? "คืนอุปกรณ์แล้วลบ" : "ลบ"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/* ------------------------- Card / Row --------------------------- */
/** แถวที่น่าจะเป็นอุปกรณ์ใส่ผิดช่องพนักงาน: รหัสเป็นตัวเลขล้วน 6-8 หลัก (คล้าย asset id) หรือ ไม่มีอีเมล+ไม่มีแผนก */
function isSuspicious(m: Person): boolean {
  const codeLikeAsset = /^\d{6,8}$/.test((m.employeeCode ?? "").trim());
  const noContactNoDept = !m.email && !m.dept;
  return codeLikeAsset || noContactNoDept;
}

type PersonItemProps = { m: Person; kind: "employee" | "user"; onOpen: () => void; onEdit: () => void; onRemove: () => void; onToggle: () => void };

const openOnKey = (onOpen: () => void) => (e: React.KeyboardEvent) => {
  if (e.target !== e.currentTarget) return; // ปุ่มข้างในจัดการคีย์ของตัวเอง
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); }
};

/** สวิตช์เปิด/ปิดใช้งาน — มีข้อความกำกับเสมอ · ปิดใช้งานถามยืนยันก่อน (toggleActive ใน PeopleDirectoryInner) */
function ActiveSwitch({ m, onToggle }: { m: Person; onToggle: () => void }) {
  if (m.protection) return <span className="nxset-lock" title={SA_ACTIVE_TIP}><LockIc />{m.isActive ? "ใช้งาน" : "ปิดอยู่"}</span>;
  return (
    <button type="button" role="switch" className="nxset-sw" aria-checked={m.isActive} aria-label={`${m.isActive ? "ปิด" : "เปิด"}ใช้งาน ${m.name}`}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}>
      <i />{m.isActive ? "ใช้งาน" : "ปิดอยู่"}
    </button>
  );
}

function ItemActions({ m, onEdit, onRemove }: { m: Person; onEdit: () => void; onRemove: () => void }) {
  if (m.protection === "locked") return <span className="nxset-lock" title={SA_LOCK_TIP}><LockIc />เฉพาะเจ้าของบัญชี</span>;
  return (
    <div className="nxset-ra">
      <button type="button" className="nxset-ic" aria-label={`แก้ไข ${m.name}`} title="แก้ไข" onClick={(e) => { e.stopPropagation(); onEdit(); }}>
        <Ic d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" w={16} sw={1.9} />
      </button>
      {/* Super admin ลบไม่ได้แม้เจ้าของเอง (ownerToo ฝั่ง server) */}
      {!m.protection && (
        <button type="button" className="nxset-ic dng" aria-label={`ลบ ${m.name}`} title="ลบ" onClick={(e) => { e.stopPropagation(); onRemove(); }}>
          <Ic d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" w={16} sw={1.9} />
        </button>
      )}
    </div>
  );
}

function ItemTags({ m, kind, withSa }: { m: Person; kind: "employee" | "user"; withSa?: boolean }) {
  const hasDv = m.deviceCount > 0;
  return (
    <div className="nxset-tags">
      {withSa && m.protection && <SaTag />}
      {/* M365 แสดงทุกสถานะ (รวม "ยังไม่ระบุ") เฉพาะ employee — userToPerson ไม่ได้ส่ง m365Plan มา */}
      {kind === "employee" && <span className={cn("nxset-tag", !hasM365(m.m365Plan) && "dim")} title={`Microsoft 365: ${m365Style(m.m365Plan).label}`}>{m365Style(m.m365Plan).label}</span>}
      {/* ลาออกแล้วแต่ยังถือของ = ของที่ไม่ได้ติ๊กคืนตอนตั้งลาออก (OffboardingDialog) — ขึ้นเป็นป้ายเตือน */}
      {kind === "employee" && !m.isActive && hasDv
        ? <span className="nxset-tag warn">ค้างคืน {m.deviceCount} ชิ้น</span>
        : <span className={cn("nxset-tag", !hasDv && "dim")}>{hasDv ? `ถือครอง ${m.deviceCount} ชิ้น` : "ไม่มีอุปกรณ์"}</span>}
      {m.disbursed != null && m.disbursed > 0 && <span className="nxset-tag">เบิก {m.disbursed}</span>}
      {kind === "employee" && !m.departmentId && <span className="nxset-tag warn">ยังไม่มีแผนก</span>}
      {kind === "employee" && !m.role && <span className="nxset-tag warn">ยังไม่มีตำแหน่ง</span>}
      {kind === "employee" && isSuspicious(m) && <span className="nxset-tag warn" title="อาจเป็นอุปกรณ์ที่ใส่ผิดช่องพนักงาน — ตรวจสอบและย้าย/ลบ">น่าสงสัย</span>}
    </div>
  );
}

/** การ์ดรูปใหญ่ (มุมมองเริ่มต้น) — รูปเต็มใบ ข้อความทับบนม่านมืด กดทั้งใบเพื่อเปิดโปรไฟล์ */
function PersonCard({ m, kind, onOpen, onEdit, onRemove, onToggle }: PersonItemProps) {
  return (
    <article className="nxset-pc" onClick={onOpen} role="button" tabIndex={0} aria-label={`ดูโปรไฟล์ ${m.name}`} onKeyDown={openOnKey(onOpen)}>
      <div className="ph"><Photo photo={m.photoUrl} name={m.name} fit="contain" sizes="(max-width: 640px) 100vw, 400px" /></div>
      <div className="nxset-pct">
        <ActiveSwitch m={m} onToggle={onToggle} />
        {m.protection ? <SaTag /> : <span className={cn("nxset-tag", m.isAdmin && "adm")}>{m.permLabel}</span>}
      </div>
      <div className="nxset-pcb">
        <div>
          <b>{employeeDisplayName(m.name, m.nickname)}</b><br />
          <small>{m.subtitle || "ไม่ระบุตำแหน่ง"}</small>
        </div>
        {m.code && <span className="mono">{m.code}</span>}
        <ItemTags m={m} kind={kind} />
        {(m.email || m.phone) && <small>{[m.email, m.phone].filter(Boolean).join(" · ")}</small>}
        <div className="nxset-pcf"><ItemActions m={m} onEdit={onEdit} onRemove={onRemove} /></div>
      </div>
    </article>
  );
}

/** แถวของมุมมองรายการ และของผลค้นหารวม */
function PersonRow({ m, kind, onOpen, onEdit, onRemove, onToggle }: PersonItemProps) {
  return (
    <div className={cn("nxset-row open", !m.isActive && "off")} onClick={onOpen} role="button" tabIndex={0} aria-label={`ดูโปรไฟล์ ${m.name}`} onKeyDown={openOnKey(onOpen)}>
      <span className="nxset-av" aria-hidden="true">
        {m.photoUrl ? <Image src={m.photoUrl} alt="" fill sizes="44px" quality={90} /> : m.name.trim().charAt(0)}
      </span>
      <div className="nxset-who">
        <b>{employeeDisplayName(m.name, m.nickname)}</b>
        <small>{m.subtitle || "ไม่ระบุตำแหน่ง"}</small>
        <ItemTags m={m} kind={kind} withSa />
      </div>
      <div className="nxset-ct">
        {m.email || "ไม่มีอีเมล"}
        <small>{[m.code, kind === "user" ? m.permLabel : null, m.phone].filter(Boolean).join(" · ")}</small>
      </div>
      <ActiveSwitch m={m} onToggle={onToggle} />
      <ItemActions m={m} onEdit={onEdit} onRemove={onRemove} />
    </div>
  );
}

/* ------------------------- Drawer --------------------------- */
const LBL = "mb-1.5 block text-xs text-muted-foreground";

function ProfileDrawer({ m, kind, departments, editMode, jobTitles, teamOptions, levelOptions, onClose, onEnterEdit, onCancelEdit, onRemove, onSaved, onToggle, onMerge }: {
  m: Person; kind: "employee" | "user"; departments: Dept[]; editMode: boolean;
  jobTitles: string[]; teamOptions: string[]; levelOptions: string[];
  onClose: () => void; onEnterEdit: () => void; onCancelEdit: () => void; onRemove: () => void; onSaved: () => void; onToggle: () => void;
  onMerge?: () => void;
}) {
  const router = useRouter();
  const [isPending, startTx] = useTransition();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantPw, setGrantPw] = useState("");
  const roleOptions = useRoleOptions();
  const [grantRoleIds, setGrantRoleIds] = useState<number[]>(() => defaultRoleIds(roleOptions));
  const [rolesOpen, setRolesOpen] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const doGrant = () => {
    if (grantPw.length < 8) return;
    startTx(async () => {
      const r = await grantUserFromEmployee({ employeeId: m.id, password: grantPw, roleIds: grantRoleIds });
      if (r.ok) { toast.success("ให้สิทธิ์ผู้ใช้แล้ว — เข้าสู่ระบบด้วยอีเมลพนักงาน"); setGrantOpen(false); setGrantPw(""); onSaved(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [tab, setTab] = useState<ProfileTab>("info");

  // edit form
  const seedForm = () => ({
    firstName: m.firstName ?? "", lastName: m.lastName ?? "", name: m.name, role: m.role,
    code: m.employeeCode ?? "", nickname: m.nickname ?? "", m365Plan: m.m365Plan ?? "",
    email: m.email, phone: m.phone, departmentId: m.departmentId ? String(m.departmentId) : "",
    roleIds: m.roleIds ?? [],
    team: m.team ?? "", level: m.level ?? "",
    hireDate: m.hireDate ?? "", resignDate: m.resignDate ?? "",
  });
  const [f, setF] = useState(seedForm);

  /**
   * seed ฟอร์มใหม่ทุกครั้งที่ "เข้าโหมดแก้ไข" — ไม่ใช่แค่ตอน mount
   *
   * ลิ้นชักถูก key ด้วย id เท่านั้น (people-directory.tsx ~บรรทัด 396) จึงไม่ remount เวลา
   * router.refresh() เอาข้อมูลใหม่มา — ถ้า seed แค่ครั้งเดียวตอน mount ค่าใน f จะค้างเป็นของเก่า
   * เคสจริงที่พัง: เปิดลิ้นชักค้างไว้ → กด "ปิดใช้งาน" (ระบบบันทึกวันพ้นสภาพให้) → กดแก้ไข → กดบันทึก
   * → f.resignDate ยังเป็น "" ของตอน mount → ล้างวันพ้นสภาพที่เพิ่งบันทึกทิ้ง
   * ไม่ sync ตลอดเวลาโดยตั้งใจ — ถ้า refresh เด้งมากลางที่กำลังพิมพ์อยู่ ค่าที่พิมพ์ค้างต้องไม่หาย
   */
  useEffect(() => {
    if (editMode) setF(seedForm());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode]);

  useEffect(() => {
    if (kind !== "employee") { setHistory([]); return; }
    let active = true;
    getEmployeeHistory(m.id).then((h) => { if (active) setHistory(h); }).catch(() => { if (active) setHistory([]); });
    return () => { active = false; };
  }, [m.id, kind]);

  const uploadPhoto = (file: File) => {
    const fd = new FormData(); fd.append("file", file); setUploading(true);
    startTx(async () => {
      const r = kind === "employee" ? await uploadEmployeePhoto(m.id, fd) : await uploadUserPhoto(m.id, fd);
      if (r.ok) { toast.success("อัปโหลดรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "อัปโหลดไม่สำเร็จ");
      setUploading(false);
    });
  };

  // ลบรูปโปรไฟล์ (เฉพาะ kind=user — employee ยังไม่มี action ลบรูปคู่กัน)
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const removePhoto = async () => {
    // ⚠️ confirm() ต้องอยู่นอก startTransition เสมอ — ดูคำอธิบายที่ unassignAsset() ด้านล่าง
    const ok = await confirm({
      title: "ลบรูปโปรไฟล์นี้?",
      description: `รูปของ "${m.name}" จะถูกลบออกจากระบบถาวร`,
      confirmLabel: "ลบรูป",
      tone: "destructive",
    });
    if (!ok) return;
    startTx(async () => {
      setRemovingPhoto(true);
      const r = await removeUserPhoto(m.id);
      setRemovingPhoto(false);
      if (r.ok) { toast.success("ลบรูปแล้ว"); router.refresh(); } else toast.error(r.error ?? "ลบรูปไม่สำเร็จ");
    });
  };

  const save = () => {
    setSaving(true);
    startTx(async () => {
      const r = kind === "employee"
        ? await updateEmployee({ id: m.id, fullName: f.name.trim(), employeeCode: f.code.trim() || null, email: f.email || null, phone: f.phone || null, jobTitle: f.role || null, departmentId: f.departmentId ? Number(f.departmentId) : null, nickname: f.nickname.trim() || null, m365Plan: f.m365Plan || null, hireDate: f.hireDate || null, resignDate: m.isActive ? null : (f.resignDate || null) })
        : await updateUser({ id: m.id, firstName: f.firstName || undefined, lastName: f.lastName || undefined, jobTitle: f.role || undefined, phone: f.phone || undefined, roleIds: f.roleIds, employeeCode: f.code, team: f.team, level: f.level });
      setSaving(false);
      if (r.ok) { toast.success("บันทึกแล้ว"); onSaved(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  const resetPw = () => {
    if (pw.length < 8) return;
    startTx(async () => {
      const r = await resetUserPassword({ email: m.email, password: pw });
      if (r.ok) { toast.success("รีเซ็ตรหัสแล้ว"); setPwOpen(false); setPw(""); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  const unassignAsset = async (a: DirAsset) => {
    // ⚠️ ห้ามย้าย confirm() กลับเข้าไปใน startTransition เด็ดขาด (เคยเป็นบั๊กจริง 2569-08-28):
    // React 19 ถือ async callback ที่ส่งให้ startTransition เป็น "Action" แล้วหน่วง commit
    // state update ทุกตัวข้างในไว้จนกว่า action จะจบ — แต่ action นี้ await กล่องยืนยันที่ยัง
    // ไม่ถูก render (เพราะ setOpts ของมันโดนหน่วงอยู่) = deadlock กดปุ่มแล้วเงียบ ไม่มีอะไรขึ้น
    // และ isPending ค้าง true ตลอดไปจนกว่าจะ refresh หน้า
    const ok = await confirm({
      title: `ยกเลิกการถือครอง "${a.model}" (${a.tag})?`,
      description: "อุปกรณ์จะกลายเป็นสถานะ \"สำรอง\" และไม่มีเจ้าของ",
      confirmLabel: "ยกเลิกถือครอง",
      tone: "destructive",
    });
    if (!ok) return;
    startTx(async () => {
      const res = await returnAsset({ assetId: a.id, revalidatePaths: ["/settings"] });
      if (res.ok) {
        toast.success(`ยกเลิกถือครอง ${a.tag} แล้ว (เป็นสำรอง)`);
        router.refresh();
      } else {
        toast.error(res.error ?? "ยกเลิกไม่สำเร็จ");
      }
    });
  };

  const tabs: { k: ProfileTab; l: string; n?: number }[] = [
    { k: "info", l: "ข้อมูล" },
    { k: "dev", l: "อุปกรณ์", n: m.deviceCount },
    ...(kind === "employee" ? [{ k: "his" as const, l: "ประวัติ", n: history?.length }] : []),
    { k: "acc", l: "บัญชี" },
  ];
  const chevron = <Ic d="m9 6 6 6-6 6" w={16} sw={2} />;

  return (
    <div className="nxpw">
      {confirmDialog}
      {/* หัว: รูปเต็มกว้าง ชื่อและสถานะทับบนม่านมืด */}
      <div className={cn("nxpw-hero", !m.photoUrl && "noph")}>
        {/* แผงกว้างกว่า 9:16 ถ้า contain จะเหลือแถบข้าง — เต็มกว้าง เสียปลายล่างของรูปที่ม่านมืดทับอยู่แล้ว */}
        <div className="ph"><Photo photo={m.photoUrl} name={m.name} fit="cover" sizes="(max-width: 640px) 100vw, 452px" /></div>
        <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) setCropFile(file); if (photoRef.current) photoRef.current.value = ""; }} />
        {cropFile && <CropDialog file={cropFile} aspect={9 / 16} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); uploadPhoto(f); }} />}
        <div className="nxpw-top">
          <div>
            <button type="button" className="nxpw-gb" onClick={() => photoRef.current?.click()} disabled={uploading}>
              <Ic d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" w={16} sw={1.9} />
              {uploading ? "กำลังอัปโหลด..." : "อัปโหลดรูป"}
            </button>
            {kind === "user" && m.photoUrl && (
              <button type="button" className="nxpw-gb" onClick={removePhoto} disabled={removingPhoto}>
                <Ic d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" w={16} sw={1.9} />
                {removingPhoto ? "กำลังลบ..." : "ลบรูป"}
              </button>
            )}
          </div>
          <button type="button" className="nxpw-gb sq" onClick={onClose} aria-label="ปิด" title="ปิด"><Ic d="M18 6 6 18M6 6l12 12" w={16} sw={2} /></button>
        </div>
        <div className="nxpw-id">
          <h2>{employeeDisplayName(m.name, m.nickname)}{m.isAdmin && <Verified size={19} />}</h2>
          <p>{m.subtitle || "ไม่ระบุตำแหน่ง"}</p>
          <div className="nxpw-st">
            {m.protection ? (
              <>
                <span className="nxpw-gb" title={SA_ACTIVE_TIP}><LockIc />{m.isActive ? "ใช้งาน" : "ปิดอยู่"}</span>
                <span className="nxpw-gb" title={SA_LOCK_TIP}><Ic d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4" w={16} sw={1.9} />Super admin</span>
              </>
            ) : (
            <>
            <button type="button" role="switch" className="nxpw-gb nxpw-sw" aria-checked={m.isActive} aria-label={`${m.isActive ? "ปิด" : "เปิด"}ใช้งาน ${m.name}`} onClick={onToggle}>
              <i />{m.isActive ? "ใช้งาน" : "ปิดอยู่"}
            </button>
            {kind === "user" ? (
              <>
                <button type="button" className="nxpw-gb" onClick={() => setRolesOpen(true)} title="เปลี่ยนบทบาท">
                  <Ic d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" w={16} sw={1.9} />{m.permLabel}
                </button>
                <UserRolesDialog userId={m.id} userName={m.name} current={m.roleIds ?? []} open={rolesOpen} onOpenChange={setRolesOpen} />
              </>
            ) : (
              <span className="nxpw-gb">{m.permLabel}</span>
            )}
            </>
            )}
          </div>
        </div>
      </div>

      {!editMode ? (
        <>
          <div className="nxpw-tabs" role="tablist" aria-label="ส่วนของโปรไฟล์">
            {tabs.map((t) => (
              <button key={t.k} type="button" role="tab" className="nxpw-tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)}>
                {t.l}{t.n != null && <span>{t.n}</span>}
              </button>
            ))}
          </div>

          <div className="nxpw-body">
            {tab === "info" && (
              <dl className="nxpw-dl">
                <div><dt>{kind === "employee" || m.employeeCode ? "รหัสพนักงาน" : "บัญชี"}</dt><dd className="mono">{m.code}</dd></div>
                <div><dt>เบอร์โทร</dt><dd>{m.phone || "-"}</dd></div>
                <div className="w"><dt>อีเมล</dt><dd>{m.email || "-"}</dd></div>
                {kind === "employee" && (
                  <div className="w">
                    <dt>Microsoft 365</dt>
                    <dd>
                      {m365Style(m.m365Plan).label}{" "}
                      <small>
                        {m.m365Plan == null ? "· กด “แก้ไขข้อมูล” เพื่อระบุ"
                          : m.m365PlanManualOverride ? "· กรอกเอง (ระบบจะไม่ sync ทับ)"
                          : m.m365LastSyncAt ? "· sync จาก Microsoft 365" : ""}
                      </small>
                    </dd>
                  </div>
                )}
                {kind === "user" && (m.team || m.level) && (
                  <div className="w"><dt>ทีมงาน / ระดับ</dt><dd>{[m.team, m.level].filter(Boolean).join(" · ")}</dd></div>
                )}
                {kind === "employee" && (m.hireDate || m.resignDate) && (
                  <>
                    <div><dt>วันที่เริ่มงาน</dt><dd>{m.hireDate ? formatDateTH(m.hireDate) : "ยังไม่ระบุ"}</dd></div>
                    <div><dt>{m.isActive ? "อายุงาน" : "วันที่พ้นสภาพ"}</dt><dd>{m.isActive ? (formatTenure(m.hireDate) ?? "-") : (m.resignDate ? formatDateTH(m.resignDate) : "-")}</dd></div>
                  </>
                )}
                {kind === "employee" && (m.currentSystems?.length ?? 0) > 0 && (
                  <div className="w">
                    <dt>สิทธิ์ระบบที่ใช้อยู่</dt>
                    <dd><div className="nxpw-tags">{m.currentSystems!.map((sys) => <span key={sys} className="nxpw-tag">{sys}</span>)}</div></dd>
                  </div>
                )}
              </dl>
            )}

            {tab === "dev" && (
              m.assets.length > 0 ? (
                <div>
                  {m.assets.map((a) => (
                    <div key={a.tag} className="nxpw-dev">
                      <b>{a.model}</b>
                      <small>{a.type} · SN {a.serial} · {a.tag}</small>
                      <button type="button" className="nxpw-btn" onClick={() => unassignAsset(a)} disabled={isPending} title="คืนอุปกรณ์เข้าคลัง (สำรอง)">ยกเลิกถือครอง</button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="nxpw-empty">{kind === "user" && m.deviceCount > 0 ? "ดูรายการอุปกรณ์ได้ที่แท็บ “พนักงาน”" : "ไม่มีอุปกรณ์ที่ถือครอง"}</p>
              )
            )}

            {tab === "his" && kind === "employee" && (
              history == null ? <p className="nxpw-empty">กำลังโหลด...</p>
                : history.length === 0 ? <p className="nxpw-empty">ยังไม่มีประวัติเบิก-จ่าย</p>
                : (
                  <div>
                    {history.map((h, i) => (
                      <div key={i} className="nxpw-his"><i>{h.action}</i>{h.item}{h.date && <small>{h.date}</small>}</div>
                    ))}
                  </div>
                )
            )}

            {tab === "acc" && (
              <>
                {m.protection === "locked" && (
                  <p className="nxpw-sa"><LockIc />{SA_LOCK_TIP}</p>
                )}
                <div>
                  {kind === "user" && m.protection !== "locked" && (
                    <>
                      <button type="button" className="nxpw-op" aria-expanded={pwOpen} onClick={() => setPwOpen((v) => !v)}>
                        <b>รีเซ็ตรหัสผ่าน</b><small>ตั้งรหัสผ่านใหม่ให้บัญชีนี้</small>{chevron}
                      </button>
                      {pwOpen && (
                        <div className="nxpw-opb">
                          <div className="line">
                            <Input value={pw} onChange={(e) => setPw(e.target.value)} placeholder="รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)" aria-label="รหัสผ่านใหม่" className="flex-1" />
                            <Button onClick={resetPw} disabled={pw.length < 8}>ตั้ง</Button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  {kind === "employee" && !m.protection && (
                    <>
                      <button type="button" className="nxpw-op" aria-expanded={grantOpen} onClick={() => setGrantOpen((v) => !v)}>
                        <b>ให้สิทธิ์ผู้ใช้งาน</b><small>สร้างบัญชีล็อกอินจากอีเมลของพนักงานคนนี้</small>{chevron}
                      </button>
                      {grantOpen && (
                        <div className="nxpw-opb">
                          {!m.email && <p className="warn">พนักงานคนนี้ยังไม่มีอีเมล — เพิ่มอีเมลก่อน (แก้ไขข้อมูล)</p>}
                          <div className="line">
                            <Input type="password" autoComplete="new-password" value={grantPw} onChange={(e) => setGrantPw(e.target.value)} placeholder="รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัว)" aria-label="รหัสผ่านเริ่มต้น" className="flex-1" />
                            <Button onClick={doGrant} disabled={grantPw.length < 8 || !m.email}>ให้สิทธิ์</Button>
                          </div>
                          <RolePicker value={grantRoleIds} onChange={setGrantRoleIds} />
                        </div>
                      )}
                    </>
                  )}
                  {onMerge && !m.protection && (
                    <button type="button" className="nxpw-op" onClick={onMerge}>
                      <b>รวมโปรไฟล์ซ้ำ</b><small>ย้ายอุปกรณ์และประวัติไปรวมกับอีกโปรไฟล์ แล้วลบโปรไฟล์นี้</small>{chevron}
                    </button>
                  )}
                </div>
                {!m.protection && (
                <div className="nxpw-dz">
                  <b>ลบ{kind === "employee" ? "พนักงาน" : "ผู้ใช้"}คนนี้</b>
                  <small>ถามยืนยันก่อนลบ · กู้คืนได้ภายหลังที่ถังขยะ</small>
                  <button type="button" className="nxpw-btn dng" onClick={onRemove}>
                    <Ic d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" w={15} sw={1.9} />ลบ
                  </button>
                </div>
                )}
                {m.protection === "self" && <p className="nxpw-sa"><LockIc />บัญชี Super admin ลบ ปิดใช้งาน หรือถอดบทบาทผู้ดูแลระบบไม่ได้</p>}
              </>
            )}
          </div>

          {m.protection !== "locked" && (
          <div className="nxpw-foot">
            <Button onClick={onEnterEdit}>
              <Ic d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" w={15} sw={1.9} />
              แก้ไขข้อมูล
            </Button>
          </div>
          )}
        </>
      ) : (
        <>
          <div className="nxpw-body">
            <h3>แก้ไขข้อมูล</h3>
            <div className="nxpw-form">
              {kind === "employee" ? (
                <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
                  <Field label="ชื่อ-สกุล"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                  <Field label="ชื่อเล่น"><Input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="เช่น นัท" /></Field>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="ชื่อจริง"><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
                  <Field label="นามสกุล"><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
                </div>
              )}
              <Field label="ตำแหน่งงาน"><Combobox value={f.role} onChange={(v) => setF({ ...f, role: v })} options={jobTitles} allowCreate={false} placeholder="เลือกตำแหน่งงาน" /></Field>
              {kind === "employee" ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="รหัสพนักงาน"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="เว้นว่าง = ออกอัตโนมัติ" className="font-mono" /></Field>
                    <Field label="แผนก">
                      <Select aria-label="แผนก" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })}>
                        <option value="">— เลือกแผนก —</option>
                        {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </Select>
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="อีเมล"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
                    <Field label="เบอร์โทร"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                  </div>
                  <Field label="Microsoft 365 License" hint="“ยังไม่ระบุ” = ยังไม่ได้ตรวจ · “ไม่มี (ยืนยันแล้ว)” = ตรวจแล้วว่าไม่มี — Basic/Standard จะไปนับ seat ในหน้า Software License อัตโนมัติ">
                    <Select aria-label="Microsoft 365 License" value={f.m365Plan} onChange={(e) => setF({ ...f, m365Plan: e.target.value })}>
                      <option value="">— ยังไม่ระบุ —</option>
                      <option value="none">ไม่มี M365 (ยืนยันแล้ว)</option>
                      <option value="basic">Microsoft 365 Basic</option>
                      <option value="standard">Microsoft 365 Standard</option>
                    </Select>
                  </Field>
                  <div className={cn("grid gap-3", m.isActive ? "grid-cols-1" : "grid-cols-2")}>
                    <Field label="วันที่เริ่มงาน" hint="ปล่อยว่างได้ถ้ายังไม่ทราบ — ใช้คำนวณกราฟคนเข้า-ออก">
                      <DatePicker value={f.hireDate} onChange={(v) => setF({ ...f, hireDate: v })} min={MIN_HIRE_DATE} />
                    </Field>
                    {!m.isActive && (
                      <Field label="วันที่พ้นสภาพ">
                        <DatePicker value={f.resignDate} onChange={(v) => setF({ ...f, resignDate: v })} min={f.hireDate || MIN_HIRE_DATE} />
                      </Field>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="รหัสพนักงาน"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="EMP-00000" /></Field>
                    <Field label="เบอร์โทร"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                  </div>
                  <Field label="สิทธิ์">
                    <RolePicker value={f.roleIds} onChange={(v) => setF({ ...f, roleIds: v })} />
                  </Field>
                  <p className="hint">รหัสพนักงานจะบันทึกไปที่ทะเบียนพนักงานที่ผูกกับผู้ใช้นี้</p>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="ทีมงาน"><Combobox value={f.team} onChange={(v) => setF({ ...f, team: v })} options={teamOptions} placeholder="เลือก/พิมพ์ทีมงาน" /></Field>
                    <Field label="ระดับ"><Combobox value={f.level} onChange={(v) => setF({ ...f, level: v })} options={levelOptions} placeholder="เลือก/พิมพ์ระดับ" /></Field>
                  </div>
                  <p className="hint">ใช้แสดงในหน้ามอบหมายงาน/กระดานมอบหมายงาน — พิมพ์เองได้อิสระ</p>
                </>
              )}
            </div>
          </div>
          <div className="nxpw-foot">
            <Button onClick={save} loading={saving}>
              <Ic d="M20 6 9 17l-5-5" w={15} sw={2.2} />
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </Button>
            <Button variant="outline" onClick={onCancelEdit}>ยกเลิก</Button>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------- Merge duplicate employees ------------------- */
function MergeEmployeeDialog({ from, people, onClose, onDone }: { from: Person; people: Person[]; onClose: () => void; onDone: () => void }) {
  const [, startTx] = useTransition();
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");
  const [toId, setToId] = useState<number | null>(null);
  const targets = people.filter((p) => p.id !== from.id)
    .filter((p) => !q.trim() || [p.name, p.code, p.email].some((x) => (x ?? "").toLowerCase().includes(q.trim().toLowerCase())));
  const to = toId != null ? people.find((p) => p.id === toId) ?? null : null;

  const submit = () => {
    if (toId == null) return;
    setSaving(true);
    startTx(async () => {
      const r = await mergeEmployees({ fromId: from.id, toId });
      setSaving(false);
      if (r.ok) { toast.success(`รวม “${from.name}” เข้ากับ “${to?.name}” แล้ว`); onDone(); }
      else toast.error(r.error ?? "รวมไม่สำเร็จ");
    });
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !saving) onClose(); }}>
      <DialogContent className="block max-w-[460px] rounded-[20px] border border-violet/30 p-[26px]" aria-describedby={undefined}>
        <DialogTitle className="m-0 mb-1.5 text-lg font-bold">รวมโปรไฟล์ซ้ำ</DialogTitle>
        <p className="m-0 mb-4 text-[12.5px] leading-relaxed text-muted-foreground">
          รวม <b className="text-violet">{from.name}</b>{from.code ? <span className="font-mono text-[12.5px] font-semibold text-violet/80"> ({from.code})</span> : null} — ถือครอง <b className="text-foreground">{from.deviceCount} อุปกรณ์</b> — เข้ากับอีกโปรไฟล์ อุปกรณ์และประวัติทั้งหมดจะย้ายไปคนปลายทาง แล้ว<b className="text-destructive">ลบโปรไฟล์นี้ถาวร</b>
        </p>

        <label className={LBL}>เลือกโปรไฟล์ปลายทาง (คนที่จะเก็บไว้)</label>
        <div className="mb-2.5 flex h-10 items-center gap-[9px] rounded-[11px] border border-violet/25 bg-card/60 px-3">
          <Ic d="M11 11m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0m10 4 4.3 4.3" className="text-violet/70" w={15} sw={1.9} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / รหัส / อีเมล..." className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground" />
        </div>
        <div className="mb-5 flex max-h-60 flex-col gap-1.5 overflow-y-auto overscroll-contain">
          {targets.length === 0 && <p className="p-3.5 text-center text-xs text-muted-foreground">ไม่พบโปรไฟล์อื่น</p>}
          {targets.map((p) => {
            const sel = p.id === toId;
            return (
              <button key={p.id} onClick={() => setToId(p.id)} className={cn("flex items-center gap-[11px] rounded-xl border px-3 py-2.5 text-left", sel ? "border-violet/50 bg-violet/[0.14]" : "border-border bg-card/60")}>
                <div className="relative h-[38px] w-[38px] shrink-0 overflow-hidden rounded-[10px] bg-muted"><Photo photo={p.photoUrl} name={p.name} fit="cover" sizes="38px" /></div>
                <div className="min-w-0 flex-1">
                  <p className="m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-foreground">{p.name}</p>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">{[p.code, p.dept || p.email].filter(Boolean).join(" · ") || "—"} · ถือครอง {p.deviceCount}</p>
                </div>
                {sel && <Ic d="M20 6 9 17l-5-5" className="text-violet" w={18} sw={2.2} />}
              </button>
            );
          })}
        </div>

        <div className="flex gap-2.5">
          <Button variant="outline" onClick={onClose} disabled={saving} className="flex-1">ยกเลิก</Button>
          <Button onClick={submit} disabled={saving || toId == null} loading={saving} className="flex-1 bg-gradient-to-br from-violet to-violet/80 text-white hover:brightness-110">ยืนยันรวมโปรไฟล์</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------- Add dialog --------------------------- */
function AddDialog({ kind, departments, jobTitles, onClose, onDone }: { kind: "employee" | "user"; departments: Dept[]; jobTitles: string[]; onClose: () => void; onDone: () => void }) {
  const roleOptions = useRoleOptions();
  const [, startTx] = useTransition();
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({ name: "", nickname: "", firstName: "", lastName: "", code: "", email: "", phone: "", jobTitle: "", departmentId: "", password: "", roleIds: defaultRoleIds(roleOptions), m365Plan: "", hireDate: "" });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (kind === "employee") {
      if (!f.name.trim()) next.name = "กรุณาระบุชื่อ-สกุล";
    } else {
      if (!f.email.trim()) next.email = "กรุณาระบุอีเมล";
      if (f.password.length < 8) next.password = "รหัสผ่านต้องมีอย่างน้อย 8 ตัว";
    }
    return next;
  }

  const submit = () => {
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSaving(true);
    startTx(async () => {
      const r = kind === "employee"
        ? await createEmployee({ fullName: f.name.trim(), employeeCode: f.code || null, email: f.email || null, phone: f.phone || null, jobTitle: f.jobTitle || null, departmentId: f.departmentId ? Number(f.departmentId) : null, nickname: f.nickname.trim() || null, m365Plan: f.m365Plan || null, hireDate: f.hireDate || null })
        : await createUser({ email: f.email.trim(), password: f.password, firstName: f.firstName || undefined, lastName: f.lastName || undefined, jobTitle: f.jobTitle || undefined, phone: f.phone || undefined, roleIds: f.roleIds });
      if (r.ok) {
        // อัปโหลดรูปที่แนบมา (ถ้ามี) ทันทีหลังสร้าง
        if (photoFile && r.id) {
          const fd = new FormData(); fd.append("file", photoFile);
          const up = kind === "employee" ? await uploadEmployeePhoto(r.id, fd) : await uploadUserPhoto(r.id, fd);
          if (!up.ok) toast.error(up.error ?? "อัปโหลดรูปไม่สำเร็จ (แต่บันทึกข้อมูลแล้ว)");
        }
        setSaving(false);
        toast.success(kind === "employee" ? "เพิ่มพนักงานแล้ว" : "เพิ่มผู้ใช้แล้ว"); onDone();
      } else { setSaving(false); toast.error(r.error ?? "ผิดพลาด"); }
    });
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !saving) onClose(); }}>
      {/* ไม่ปิดเมื่อคลิกนอกกรอบ — กันข้อมูลที่กรอกหาย (ปิดได้ด้วยปุ่มยกเลิก/✕/ESC) */}
      <DialogContent className="block max-w-[440px] rounded-[20px] border border-primary/20 p-[26px]" aria-describedby={undefined}
        onInteractOutside={(e) => e.preventDefault()}>
        <DialogTitle className="m-0 mb-[18px] text-lg font-bold">{kind === "employee" ? "เพิ่มพนักงานใหม่" : "เพิ่มผู้ใช้ใหม่"}</DialogTitle>

        {/* photo picker */}
        <div className="mb-[18px] flex justify-center">
          <input ref={photoRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => { const file = e.target.files?.[0]; if (file) setCropFile(file); if (photoRef.current) photoRef.current.value = ""; }} />
          {cropFile && <CropDialog file={cropFile} aspect={9 / 16} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); setPhotoFile(f); setPhotoPreview(URL.createObjectURL(f)); }} />}
          <button type="button" onClick={() => photoRef.current?.click()} className="relative h-24 w-24 overflow-hidden rounded-2xl border border-dashed border-primary bg-primary/[0.06] p-0">
            {photoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoPreview} alt="preview" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full flex-col items-center justify-center gap-[5px] text-primary">
                <Ic d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" w={22} sw={1.8} />
                <span className="text-[10px]">แนบรูป</span>
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-col gap-[13px]">
          {kind === "employee" ? (
            <>
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
                <Field label="ชื่อ-สกุล" required error={errors.name}>
                  <Input value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); if (errors.name) setErrors((p) => ({ ...p, name: "" })); }} placeholder="เช่น รัชชานนท์ เสือสิงห์" />
                </Field>
                <Field label="ชื่อเล่น"><Input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="นัท" /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="รหัสพนักงาน"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
                <Field label="เบอร์โทร"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              </div>
              <Field label="อีเมล"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
              <Field label="ตำแหน่งงาน"><Combobox value={f.jobTitle} onChange={(v) => setF({ ...f, jobTitle: v })} options={jobTitles} allowCreate={false} placeholder="เลือกตำแหน่งงาน" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="แผนก">
                  <Select aria-label="แผนก" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })}>
                    <option value="">— เลือกแผนก —</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </Field>
                <Field label="วันที่เริ่มงาน" hint="ปล่อยว่างได้ถ้ายังไม่ทราบ">
                  <DatePicker value={f.hireDate} onChange={(v) => setF({ ...f, hireDate: v })} min={MIN_HIRE_DATE} />
                </Field>
              </div>
              <Field label="Microsoft 365 License" hint="ปล่อยเป็น “ยังไม่ระบุ” ได้ถ้ายังไม่รู้ — กลับมาตั้งทีหลังได้">
                <Select aria-label="Microsoft 365 License" value={f.m365Plan} onChange={(e) => setF({ ...f, m365Plan: e.target.value })}>
                  <option value="">— ยังไม่ระบุ —</option>
                  <option value="none">ไม่มี M365 (ยืนยันแล้ว)</option>
                  <option value="basic">Microsoft 365 Basic</option>
                  <option value="standard">Microsoft 365 Standard</option>
                </Select>
              </Field>
            </>
          ) : (
            <>
              <Field label="อีเมล" required error={errors.email}>
                <Input value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); if (errors.email) setErrors((p) => ({ ...p, email: "" })); }} placeholder="name@semed.co.th" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="ชื่อจริง"><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
                <Field label="นามสกุล"><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="ตำแหน่งงาน"><Combobox value={f.jobTitle} onChange={(v) => setF({ ...f, jobTitle: v })} options={jobTitles} allowCreate={false} placeholder="เลือกตำแหน่งงาน" /></Field>
                <Field label="เบอร์โทร"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="รหัสผ่านเริ่มต้น (≥8 ตัว)" required error={errors.password}>
                  <Input type="password" autoComplete="new-password" value={f.password} onChange={(e) => { setF({ ...f, password: e.target.value }); if (errors.password) setErrors((p) => ({ ...p, password: "" })); }} />
                </Field>
                <Field label="สิทธิ์">
                  <RolePicker value={f.roleIds} onChange={(v) => setF({ ...f, roleIds: v })} />
                </Field>
              </div>
            </>
          )}
          {kind === "employee" && <p className="m-0 text-[12.5px] text-muted-foreground">แผนก: ปล่อยว่างได้ ไปเพิ่ม/แก้ไขภายหลังในหน้า ตั้งค่า → แผนก</p>}
        </div>
        <div className="mt-[22px] flex gap-2.5">
          <Button variant="outline" onClick={onClose} className="flex-1">ยกเลิก</Button>
          <Button onClick={submit} disabled={saving} loading={saving} className="flex-1">เพิ่ม</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const KEYFRAMES = `
@keyframes pulseDot{0%{box-shadow:0 0 0 0 hsl(var(--primary)/0.5)}70%{box-shadow:0 0 0 5px hsl(var(--primary)/0)}100%{box-shadow:0 0 0 0 hsl(var(--primary)/0)}}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes drawerIn{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes popIn{from{transform:scale(.94);opacity:0}to{transform:scale(1);opacity:1}}
.empcard{transition:transform .22s cubic-bezier(.2,.7,.3,1),box-shadow .22s,border-color .22s}
.empcard:hover{transform:translateY(-4px) scale(1.01);box-shadow:0 20px 48px -20px rgba(0,0,0,.5),0 0 0 1px hsl(var(--primary)/0.6) inset,0 0 18px -8px hsl(var(--violet)/0.4),0 0 40px -16px hsl(var(--violet)/0.2);border-color:hsl(var(--primary)/0.45)}
.empcard:focus-visible{outline:2px solid hsl(var(--primary));outline-offset:2px}
.drawer-scroll{scrollbar-width:auto;scrollbar-color:hsl(var(--primary)/0.35) transparent}
.drawer-scroll::-webkit-scrollbar{width:14px}.drawer-scroll::-webkit-scrollbar-track{background:transparent}
.drawer-scroll::-webkit-scrollbar-thumb{background:hsl(var(--primary)/0.35);border-radius:8px;border:4px solid transparent;background-clip:padding-box}
.drawer-scroll::-webkit-scrollbar-thumb:hover{background:hsl(var(--primary)/0.6);background-clip:padding-box}
`;
