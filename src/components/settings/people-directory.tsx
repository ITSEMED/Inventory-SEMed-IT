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
import type { UserRole } from "@prisma/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import {
  createEmployee, updateEmployee, deleteEmployee, setEmployeeActive, getEmployeeHistory, mergeEmployees,
} from "@/lib/actions/masterdata";
import { createUser, updateUser, deleteUser, setUserActive, setUserRole, resetUserPassword, grantUserFromEmployee } from "@/lib/actions/users";
import { uploadEmployeePhoto, uploadUserPhoto, removeUserPhoto } from "@/lib/actions/media";
import { returnAsset } from "@/lib/actions/assets";
import { employeeDisplayName, todayISOInThailand } from "@/lib/utils";
import dynamic from "next/dynamic";
// react-easy-crop หนักและใช้เฉพาะตอนผู้ใช้เลือกรูปจริง — โหลดตอนเปิดกล่องครอปเท่านั้น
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
  userRole?: UserRole;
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
};

type HistoryItem = { action: string; item: string; date: string };
type Dept = { id: number; name: string };

const ROLE_LABEL: Record<string, string> = { admin: "ผู้ดูแล", staff: "เจ้าหน้าที่", viewer: "ดูอย่างเดียว" };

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

function Photo({ photo, name, fit }: { photo?: string | null; name: string; fit: "cover" | "contain" }) {
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    // next/image: lazy-load (โหลดเฉพาะที่เลื่อนเห็น) + ย่อขนาดตามที่แสดงจริง (AVIF/WebP) → หน้าตั้งค่าเบา/เร็วขึ้น
    return (
      <Image
        src={photo}
        alt={name}
        fill
        sizes="(max-width: 640px) 50vw, 320px"
        onError={() => setBroken(true)}
        style={{ objectFit: fit, objectPosition: "center top" }}
      />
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

const statusStyle = (on: boolean) =>
  on
    ? { label: "ใช้งาน", dot: "bg-primary", text: "text-primary", border: "border-primary/35", anim: true }
    : { label: "ปิดใช้งาน", dot: "bg-muted-foreground/60", text: "text-muted-foreground", border: "border-border", anim: false };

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
export function PeopleDirectory({ kind, people, departments, jobTitles }: { kind: "employee" | "user"; people: Person[]; departments: Dept[]; jobTitles: string[] }) {
  const router = useRouter();
  const [, startTx] = useTransition();
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("ทั้งหมด");
  const [status, setStatus] = useState<"all" | "on" | "off">("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [pending, setPending] = useState<Person | null>(null); // delete-with-devices warning
  const [mergeFrom, setMergeFrom] = useState<Person | null>(null); // รวมโปรไฟล์ซ้ำ (employee)
  const [resignFor, setResignFor] = useState<Person | null>(null); // ถามวันที่พ้นสภาพก่อนปิดใช้งาน (employee)

  const deptNames = useMemo(() => Array.from(new Set(people.map((p) => p.dept).filter(Boolean))), [people]);
  // ทีมงาน/ระดับ ที่เคยกรอกไว้จริง — ใช้ทำ Combobox กันพิมพ์ซ้ำ (ตำแหน่งงานมาจาก master list "Position" แทน ดู jobTitles prop)
  const teamOptions = useMemo(() => Array.from(new Set(people.map((p) => p.team).filter((v): v is string => !!v))), [people]);
  const levelOptions = useMemo(() => Array.from(new Set(people.map((p) => p.level).filter((v): v is string => !!v))), [people]);
  const total = people.length;
  const online = people.filter((m) => m.isActive).length;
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

  const q = query.trim().toLowerCase();
  const team = people
    .filter((m) => dept === "ทั้งหมด" || m.dept === dept)
    .filter((m) => status === "all" || (status === "on") === m.isActive)
    .filter((m) => !suspOnly || isSuspicious(m))
    .filter((m) => m365Filter === null || (m365Filter === "has" ? hasM365(m.m365Plan) : m.m365Plan == null))
    .filter((m) => !q || [m.name, m.code, m.role, m.dept, m.email].some((f) => (f ?? "").toLowerCase().includes(q)));
  const filtering = q !== "" || dept !== "ทั้งหมด" || status !== "all" || suspOnly || m365Filter !== null;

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
  // ปิดใช้งานพนักงาน (isActive → false) ต้องถามวันที่พ้นสภาพก่อนเสมอ — เปิด dialog ก่อนแล้วค่อย
  // startTransition ตอนกดยืนยัน (เปิด dialog จากใน transition ทำให้ปุ่มค้างเงียบๆ บน React 19)
  const toggleActive = (m: Person) => {
    if (kind === "employee" && m.isActive) { setResignFor(m); return; }
    startTx(async () => {
      const r = kind === "employee" ? await setEmployeeActive(m.id, true) : await setUserActive({ id: m.id, isActive: !m.isActive });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const confirmResign = (resignDate: string) => {
    const m = resignFor;
    setResignFor(null);
    if (!m) return;
    startTx(async () => {
      const r = await setEmployeeActive(m.id, false, resignDate);
      if (r.ok) { toast.success(`ปิดใช้งาน ${m.name} แล้ว`); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };

  return (
    <div>
      <style>{KEYFRAMES}</style>

      {/* Header */}
      <div className="mb-[18px] flex flex-wrap items-end justify-between gap-5">
        <p className="m-0 text-[13.5px] text-muted-foreground">
          {kind === "employee" ? "พนักงาน" : "ผู้ใช้งาน"}ทั้งหมด <span className="font-semibold text-foreground">{total}</span> คน ·{" "}
          <span className="font-semibold text-primary">{online}</span> คนเปิดใช้งาน
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-[42px] w-[280px] max-w-[60vw] items-center gap-[9px] rounded-xl border border-primary/15 bg-card/70 px-3.5">
            <Ic d="M11 11m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0m10 4 4.3 4.3" className="text-muted-foreground" w={16} sw={1.9} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อ, รหัส, แผนก, อีเมล..."
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <Button onClick={() => setAddOpen(true)} className="h-[42px] whitespace-nowrap px-[18px] text-[13.5px]">
            <Ic d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6" w={17} sw={2.2} />
            {kind === "employee" ? "เพิ่มพนักงาน" : "เพิ่มผู้ใช้"}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {["ทั้งหมด", ...deptNames].map((name) => {
            const active = dept === name;
            return (
              <button
                key={name}
                onClick={() => setDept(name)}
                className={cn(
                  "rounded-[10px] border px-[15px] py-2 text-[12.5px] font-semibold transition-colors",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          {kind === "employee" && suspCount > 0 && (
            <button
              onClick={() => setSuspOnly((v) => !v)}
              title="แสดงเฉพาะแถวที่อาจเป็นอุปกรณ์ใส่ผิด (รหัสคล้าย asset id / ไม่มีอีเมล+แผนก)"
              className={cn(
                "flex items-center gap-1.5 rounded-[10px] border px-[13px] py-2 text-xs font-semibold text-warm",
                suspOnly ? "border-warm/70 bg-warm/20" : "border-warm/35 bg-card/60"
              )}
            >
              ⚠ น่าสงสัย <span className="rounded-full bg-warm/25 px-1.5 py-px text-[10.5px]">{suspCount}</span>
            </button>
          )}
          {/* M365 — ชิปกรองพร้อมตัวนับ ตอบโจทย์ "กวาดตาหาว่าใครมี/ไม่มี" โดยไม่เพิ่ม UI แยก */}
          {kind === "employee" && (
            <>
              <button
                onClick={() => setM365Filter((v) => (v === "has" ? null : "has"))}
                aria-pressed={m365Filter === "has"}
                title={`ถือ Microsoft 365 อยู่ ${m365Counts.has} คน (Basic ${m365Counts.basic} · Standard ${m365Counts.standard})`}
                className={cn(
                  "flex items-center gap-1.5 rounded-[10px] border px-[13px] py-2 text-xs font-semibold text-violet",
                  m365Filter === "has" ? "border-violet/75 bg-violet/25" : "border-violet/30 bg-card/60"
                )}
              >
                <M365Ic size={12} /> มี M365
                <span className="rounded-full bg-violet/25 px-1.5 py-px text-[10.5px]">{m365Counts.has}</span>
                {m365Counts.has > 0 && <span className="text-[10.5px] font-medium text-violet/80">B {m365Counts.basic} · S {m365Counts.standard}</span>}
              </button>
              <button
                onClick={() => setM365Filter((v) => (v === "unset" ? null : "unset"))}
                aria-pressed={m365Filter === "unset"}
                title="ยังไม่ได้ระบุว่ามี license หรือไม่ — คนละอย่างกับ “ยืนยันแล้วว่าไม่มี”"
                className={cn(
                  "flex items-center gap-1.5 rounded-[10px] border px-[13px] py-2 text-xs font-semibold text-muted-foreground",
                  m365Filter === "unset" ? "border-border-strong bg-foreground/[0.08]" : "border-border bg-card/60"
                )}
              >
                ยังไม่ระบุ
                <span className="rounded-full bg-foreground/[0.08] px-1.5 py-px text-[10.5px]">{m365Counts.unset}</span>
              </button>
            </>
          )}
          <div className="flex items-center gap-[5px] rounded-[11px] border border-border bg-card/60 p-1">
            {([["all", "ทั้งหมด"], ["on", "ใช้งาน"], ["off", "ปิด"]] as const).map(([k, label]) => {
              const active = status === k;
              return (
                <button
                  key={k}
                  onClick={() => setStatus(k)}
                  // ชิปกรองสถานะ — สูง 44px บนมือถือตาม DESIGN.md §6 (เดิม ~36px) sm: ขึ้นไปเท่าเดิม
                  className={cn(
                    "inline-flex min-h-11 touch-manipulation items-center rounded-lg px-[13px] py-[7px] text-xs font-semibold transition-colors sm:min-h-0",
                    active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <p className="mb-5 text-xs text-muted-foreground">
        แสดง <span className="font-semibold text-muted-foreground">{team.length}</span> จาก <span className="font-semibold text-muted-foreground">{total}</span> คน
      </p>

      {/* Grid / Empty */}
      {team.length > 0 ? (
        <div className="grid gap-[22px]" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(290px,1fr))" }}>
          {team.map((m) => (
            <PersonCard key={m.id} m={m} kind={kind} onOpen={() => { setOpenId(m.id); setEditMode(false); }} onEdit={() => { setOpenId(m.id); setEditMode(true); }} onRemove={() => requestRemove(m)} onToggle={() => toggleActive(m)} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-primary/25 bg-card/40 px-5 py-[70px] text-center">
          <div className="mb-[18px] flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/[0.08]">
            <Ic d="M9 8m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M2 20c0-3.3 3-6 7-6s7 2.7 7 6M17 8h5M19.5 5.5v5" className="text-muted-foreground" w={28} sw={1.7} />
          </div>
          <h3 className="m-0 text-lg font-semibold text-foreground">{total > 0 && filtering ? "ไม่พบรายชื่อที่ตรงกับเงื่อนไข" : "ยังไม่มีรายชื่อในระบบ"}</h3>
          <p className="mx-auto mb-5 mt-2 max-w-[340px] text-[13px] text-muted-foreground">{total > 0 && filtering ? "ลองล้างตัวกรองหรือแก้คำค้นหา" : "เริ่มด้วยการเพิ่มรายชื่อคนแรก"}</p>
          <Button onClick={() => (filtering ? (setQuery(""), setDept("ทั้งหมด"), setStatus("all"), setSuspOnly(false), setM365Filter(null)) : setAddOpen(true))} className="h-[42px] px-5 text-[13.5px]">
            {total > 0 && filtering ? "ล้างตัวกรอง" : "+ เพิ่มรายชื่อ"}
          </Button>
        </div>
      )}

      {/* Drawer */}
      {openMember && (
        <>
          <div onClick={() => { setOpenId(null); setEditMode(false); }} className="fixed inset-0 z-[60] bg-background/70 backdrop-blur-[3px]" style={{ animation: "fadeIn .2s ease" }} />
          <div className="drawer-scroll fixed inset-y-0 right-0 z-[61] w-[452px] max-w-[92vw] overflow-y-auto overscroll-contain border-l border-primary/15 bg-card shadow-2xl" style={{ animation: "drawerIn .3s cubic-bezier(.2,.8,.25,1)" }}>
            <ProfileDrawer key={openMember.id} m={openMember} kind={kind} departments={departments} editMode={editMode}
              jobTitles={jobTitles} teamOptions={teamOptions} levelOptions={levelOptions}
              onClose={() => { setOpenId(null); setEditMode(false); }} onEnterEdit={() => setEditMode(true)} onCancelEdit={() => setEditMode(false)}
              onRemove={() => requestRemove(openMember)} onSaved={() => { setEditMode(false); router.refresh(); }} onToggle={() => toggleActive(openMember)}
              onMerge={kind === "employee" ? () => { setMergeFrom(openMember); setOpenId(null); } : undefined} />
          </div>
        </>
      )}

      {/* Add dialog */}
      {addOpen && <AddDialog kind={kind} departments={departments} jobTitles={jobTitles} onClose={() => setAddOpen(false)} onDone={() => { setAddOpen(false); router.refresh(); }} />}

      {/* Merge duplicate profiles (employee) */}
      {mergeFrom && <MergeEmployeeDialog from={mergeFrom} people={people} onClose={() => setMergeFrom(null)} onDone={() => { setMergeFrom(null); router.refresh(); }} />}

      {/* ถามวันที่พ้นสภาพก่อนปิดใช้งาน (employee) */}
      {resignFor && <ResignDateDialog person={resignFor} onClose={() => setResignFor(null)} onConfirm={confirmResign} />}

      {/* ยืนยันก่อนลบเสมอ (employee/user) — ข้อความเปลี่ยนตามว่าถือครองอุปกรณ์อยู่หรือไม่ */}
      {pending && (
        <div onClick={() => setPending(null)} className="fixed inset-0 z-[70] flex items-center justify-center bg-background/70 p-5 backdrop-blur-[3px]" style={{ animation: "fadeIn .18s ease" }}>
          <div onClick={(e) => e.stopPropagation()} className="w-[400px] max-w-full rounded-[20px] border border-destructive/30 bg-card p-[26px] shadow-2xl" style={{ animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
            <div className="mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/10">
              <Ic d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" className="text-destructive" w={26} sw={1.8} />
            </div>
            {pending.deviceCount > 0 ? (
              <>
                <h3 className="m-0 text-lg font-bold text-foreground">ยังถือครองอุปกรณ์อยู่</h3>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
                  <b className="text-foreground">{pending.name}</b> ยังถือครอง <b className="text-destructive">{pending.deviceCount} อุปกรณ์</b> — ระบบจะคืนอุปกรณ์ทั้งหมดเข้าคลังอัตโนมัติก่อนลบ
                </p>
              </>
            ) : (
              <>
                <h3 className="m-0 text-lg font-bold text-foreground">ยืนยันการลบ</h3>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
                  ต้องการลบ <b className="text-foreground">{pending.name}</b> ใช่ไหม — กู้คืนได้ภายหลังที่ถังขยะ (Settings &gt; ถังขยะ)
                </p>
              </>
            )}
            <div className="mt-[22px] flex gap-2.5">
              <Button variant="outline" onClick={() => setPending(null)} className="flex-1">ยกเลิก</Button>
              <Button variant="destructive" onClick={() => doDelete(pending)} className="flex-1">{pending.deviceCount > 0 ? "คืนอุปกรณ์แล้วลบ" : "ลบ"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------- Card --------------------------- */
/** แถวที่น่าจะเป็นอุปกรณ์ใส่ผิดช่องพนักงาน: รหัสเป็นตัวเลขล้วน 6-8 หลัก (คล้าย asset id) หรือ ไม่มีอีเมล+ไม่มีแผนก */
function isSuspicious(m: Person): boolean {
  const codeLikeAsset = /^\d{6,8}$/.test((m.employeeCode ?? "").trim());
  const noContactNoDept = !m.email && !m.dept;
  return codeLikeAsset || noContactNoDept;
}

function PersonCard({ m, kind, onOpen, onEdit, onRemove, onToggle }: { m: Person; kind: "employee" | "user"; onOpen: () => void; onEdit: () => void; onRemove: () => void; onToggle: () => void }) {
  const s = statusStyle(m.isActive);
  const hasDv = m.deviceCount > 0;
  const susp = kind === "employee" && isSuspicious(m);
  return (
    <div
      className="empcard relative h-[472px] overflow-hidden rounded-[16px] border border-border bg-card shadow-2xl"
      onClick={onOpen} role="button" tabIndex={0} aria-label={`ดูโปรไฟล์ ${m.name}`}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      title="คลิกเพื่อดูโปรไฟล์เต็ม"
    >
      <Photo photo={m.photoUrl} name={m.name} fit="cover" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-card/60 to-card" style={{ backgroundImage: "linear-gradient(to bottom,transparent 26%,hsl(var(--card)/.4) 50%,hsl(var(--card)/.9) 74%,hsl(var(--card)) 96%)" }} />
      <button
        type="button" aria-label={m.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"} title={m.isActive ? "คลิกเพื่อปิดใช้งาน" : "คลิกเพื่อเปิดใช้งาน"}
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        className={cn("tap-target absolute left-3 top-3 flex items-center gap-1.5 rounded-full border bg-background/70 py-[5px] pl-2 pr-2.5 backdrop-blur-md", s.border)}
      >
        <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} style={s.anim ? { animation: "pulseDot 2s infinite" } : undefined} />
        <span className={cn("text-[10px] font-semibold", s.text)}>{s.label}</span>
      </button>
      <div className={cn("pointer-events-none absolute right-3 top-3 flex items-center gap-[5px] rounded-full border bg-background/70 px-2.5 py-[5px] text-[10px] font-semibold backdrop-blur-md", m.isAdmin ? "border-primary/35 text-primary" : "border-border text-muted-foreground")}>
        <Ic d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" w={11} sw={2} />
        {m.permLabel}
      </div>
      {susp && (
        <div title="อาจเป็นอุปกรณ์ที่ใส่ผิดช่องพนักงาน — ตรวจสอบและย้าย/ลบ" className="pointer-events-none absolute right-3 top-11 flex items-center gap-1 rounded-full border border-warm/50 bg-warm/25 px-2.5 py-1 text-[9.5px] font-bold text-warm backdrop-blur-md">
          ⚠ น่าสงสัย
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 px-[18px] pb-[18px]">
        <div className="flex items-center gap-[7px]">
          <h3 className="m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[19px] font-bold text-foreground" style={{ textShadow: "0 1px 12px hsl(var(--background)/.5)" }}>{employeeDisplayName(m.name, m.nickname)}</h3>
          {m.isAdmin && <Verified />}
        </div>
        <p className="mt-1 line-clamp-2 text-[12.5px] text-muted-foreground">{m.subtitle || "—"}</p>
        {m.code && (
          <div className="mt-2 inline-flex items-center gap-[5px] rounded-full border border-primary/20 bg-background/50 px-[9px] py-[3px] backdrop-blur-sm">
            <Ic d="M3 4h18v16H3zM7 9h4M7 13h7M7 17h5" className="text-primary" w={11} sw={1.8} />
            <span className="font-mono text-[11px] font-semibold tracking-wide text-primary">{m.code}</span>
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border bg-background/50 px-2.5 py-1 backdrop-blur-sm", hasDv ? "border-primary/22 text-primary" : "border-border text-muted-foreground")}>
            <Ic d="M2 4h20v13H2zM2 20h20" w={13} sw={1.8} />
            <span className="text-[11px] font-semibold">{hasDv ? `ถือครอง ${m.deviceCount}` : "ไม่มีอุปกรณ์"}</span>
          </span>
          {/* M365 — render ทุกสถานะเพื่อให้ตำแหน่งชิปคงที่ทุกใบ กวาดตาเป็นคอลัมน์ได้
              เฉพาะ employee เพราะ userToPerson ไม่ได้ส่ง m365Plan มา (จะขึ้น "ยังไม่ระบุ" ผิดทุกใบ) */}
          {kind === "employee" && (() => {
            const g = m365Style(m.m365Plan);
            return (
              <span title={`Microsoft 365: ${g.label}`} className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 backdrop-blur-sm", g.border, g.bg)}>
                <M365Ic className={g.text} />
                <span className={cn("text-[11px] font-semibold", g.text)}>{g.short}</span>
              </span>
            );
          })()}
          {m.disbursed != null && m.disbursed > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/50 px-2.5 py-1 backdrop-blur-sm">
              <Ic d="M12 19V5M5 12l7-7 7 7" className="text-muted-foreground" w={13} sw={1.8} />
              <span className="text-[11px] font-semibold text-muted-foreground">เบิก {m.disbursed}</span>
            </span>
          )}
        </div>

        <div className="mt-3 flex flex-col gap-1.5">
          {m.email && <div className="flex items-center gap-[9px]"><Ic d="M3 5h18v14H3zM3 7l9 6 9-6" className="text-muted-foreground" /><span className="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-foreground">{m.email}</span></div>}
          {m.phone && <div className="flex items-center gap-[9px]"><Ic d="M4 5c0 9 6 15 15 15l1.5-3.5-4-2-2 2c-2-1-4-3-5-5l2-2-2-4L4 5z" className="text-muted-foreground" /><span className="text-xs text-muted-foreground">{m.phone}</span></div>}
        </div>

        <div className="pointer-events-auto mt-4 flex justify-end gap-[9px]">
          <button aria-label="แก้ไข" title="แก้ไข" onClick={(e) => { e.stopPropagation(); onEdit(); }} className="tap-target flex h-10 w-10 items-center justify-center rounded-xl border border-primary/30 bg-background/60 text-primary backdrop-blur-sm">
            <Ic d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" w={16} sw={1.9} />
          </button>
          <button aria-label="ลบ" title="ลบ" onClick={(e) => { e.stopPropagation(); onRemove(); }} className="tap-target flex h-10 w-10 items-center justify-center rounded-xl border border-destructive/40 bg-destructive/10 text-destructive backdrop-blur-sm">
            <Ic d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" w={16} sw={1.9} />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------- Drawer --------------------------- */
const LBL = "mb-1.5 block text-xs text-muted-foreground";
const INFO_CARD = "rounded-[13px] border border-border bg-card/60 px-3.5 py-3";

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
  const [grantRole, setGrantRole] = useState<UserRole>("staff");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const doGrant = () => {
    if (grantPw.length < 8) return;
    startTx(async () => {
      const r = await grantUserFromEmployee({ employeeId: m.id, password: grantPw, role: grantRole });
      if (r.ok) { toast.success("ให้สิทธิ์ผู้ใช้แล้ว — เข้าสู่ระบบด้วยอีเมลพนักงาน"); setGrantOpen(false); setGrantPw(""); onSaved(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  const [cropFile, setCropFile] = useState<File | null>(null);
  const s = statusStyle(m.isActive);

  // edit form
  const seedForm = () => ({
    firstName: m.firstName ?? "", lastName: m.lastName ?? "", name: m.name, role: m.role,
    code: m.employeeCode ?? "", nickname: m.nickname ?? "", m365Plan: m.m365Plan ?? "",
    email: m.email, phone: m.phone, departmentId: m.departmentId ? String(m.departmentId) : "",
    userRole: (m.userRole ?? "staff") as UserRole,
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

  // เปลี่ยนสิทธิ์แบบเร็ว (ไม่ต้องเข้าโหมดแก้ไขทั้งฟอร์ม) — เฉพาะ kind=user
  // ยืนยันก่อนเสมอเมื่อเกี่ยวข้องกับสิทธิ์ผู้ดูแลระบบ (ให้/ถอด) เพราะกระทบสิทธิ์เข้าถึงทั้งระบบ
  const [changingRole, setChangingRole] = useState(false);
  const changeRole = async (role: UserRole) => {
    if (role === m.userRole) return;
    // ⚠️ confirm() ต้องอยู่นอก startTransition เสมอ — ดูคำอธิบายที่ unassignAsset() ด้านล่าง
    if (role === "admin" || m.userRole === "admin") {
      const ok = await confirm({
        title: role === "admin" ? `ให้สิทธิ์ผู้ดูแลระบบแก่ "${m.name}"?` : `ถอดสิทธิ์ผู้ดูแลระบบของ "${m.name}"?`,
        description: role === "admin" ? "ผู้ใช้จะเข้าถึง/แก้ไขข้อมูลได้ทุกส่วนของระบบ" : "ผู้ใช้จะไม่สามารถเข้าถึงสิทธิ์ผู้ดูแลระบบได้อีก",
        confirmLabel: "ยืนยัน",
        tone: "destructive",
      });
      if (!ok) return;
    }
    startTx(async () => {
      setChangingRole(true);
      const r = await setUserRole({ id: m.id, role });
      setChangingRole(false);
      if (r.ok) { toast.success(`เปลี่ยนสิทธิ์เป็น "${ROLE_LABEL[role]}" แล้ว`); router.refresh(); } else toast.error(r.error ?? "เปลี่ยนสิทธิ์ไม่สำเร็จ");
    });
  };

  const save = () => {
    setSaving(true);
    startTx(async () => {
      const r = kind === "employee"
        ? await updateEmployee({ id: m.id, fullName: f.name.trim(), employeeCode: f.code.trim() || null, email: f.email || null, phone: f.phone || null, jobTitle: f.role || null, departmentId: f.departmentId ? Number(f.departmentId) : null, nickname: f.nickname.trim() || null, m365Plan: f.m365Plan || null, hireDate: f.hireDate || null, resignDate: m.isActive ? null : (f.resignDate || null) })
        : await updateUser({ id: m.id, firstName: f.firstName || undefined, lastName: f.lastName || undefined, jobTitle: f.role || undefined, phone: f.phone || undefined, role: f.userRole, employeeCode: f.code, team: f.team, level: f.level });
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

  return (
    <>
      {confirmDialog}
      {/* Photo */}
      <div className="relative h-[344px] w-full bg-gradient-to-b from-muted/60 to-card">
        <Photo photo={m.photoUrl} name={m.name} fit="contain" />
        <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: "linear-gradient(to bottom,hsl(var(--card)/.4) 0%,transparent 20%,transparent 84%,hsl(var(--card)) 100%)" }} />
        <button onClick={onClose} title="ปิด" className="absolute right-3.5 top-3.5 flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border border-border bg-background/70 backdrop-blur-md">
          <Ic d="M18 6 6 18M6 6l12 12" className="text-foreground/80" w={16} sw={2} />
        </button>
        {/* upload photo */}
        <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) setCropFile(file); if (photoRef.current) photoRef.current.value = ""; }} />
        {cropFile && <CropDialog file={cropFile} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); uploadPhoto(f); }} />}
        <div className="absolute bottom-3.5 right-3.5 flex items-center gap-2">
          {kind === "user" && m.photoUrl && (
            <button onClick={removePhoto} disabled={removingPhoto} title="ลบรูปโปรไฟล์" aria-label="ลบรูปโปรไฟล์" className="flex items-center gap-[7px] rounded-[10px] border border-destructive/35 bg-background/70 px-3 py-2 text-xs font-semibold text-destructive backdrop-blur-md disabled:opacity-60">
              <Ic d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" w={15} sw={1.9} />
              {removingPhoto ? "กำลังลบ..." : "ลบรูป"}
            </button>
          )}
          <button onClick={() => photoRef.current?.click()} disabled={uploading} title="อัปโหลดรูป" className="flex items-center gap-[7px] rounded-[10px] border border-primary/30 bg-background/70 px-3 py-2 text-xs font-semibold text-primary backdrop-blur-md disabled:opacity-60">
            <Ic d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" w={15} sw={1.9} />
            {uploading ? "กำลังอัปโหลด..." : "อัปโหลดรูป"}
          </button>
        </div>
        <div className={cn("absolute left-3.5 top-3.5 flex items-center gap-1.5 rounded-full border bg-background/70 py-[5px] pl-2 pr-[11px] backdrop-blur-md", s.border)}>
          <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
          <span className={cn("text-[10.5px] font-semibold", s.text)}>{s.label}</span>
        </div>
      </div>

      {/* Name header */}
      <div className="px-[22px] pb-0.5 pt-[18px]">
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-[23px] font-bold text-foreground">{employeeDisplayName(m.name, m.nickname)}</h2>
          {m.isAdmin && <Verified size={19} />}
        </div>
        <div className="mt-[7px] flex flex-wrap items-center gap-[9px]">
          <span className="text-[13px] text-muted-foreground">{m.subtitle || "—"}</span>
          {kind === "user" ? (
            <Select
              aria-label="สิทธิ์การใช้งาน"
              value={m.userRole ?? "staff"}
              onChange={(e) => changeRole(e.target.value as UserRole)}
              disabled={changingRole}
              className="h-[23px] w-auto rounded-full border-primary/30 bg-primary/10 px-[9px] py-0 text-[10.5px] font-semibold text-primary"
            >
              {(["admin", "staff", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </Select>
          ) : (
            <span className={cn("rounded-full border px-[9px] py-0.5 text-[10.5px] font-semibold", m.isAdmin ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-foreground/[0.04] text-muted-foreground")}>{m.permLabel}</span>
          )}
          <button onClick={onToggle} className="rounded-full border border-border px-[9px] py-0.5 text-[10.5px] font-semibold text-muted-foreground hover:text-foreground">{m.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}</button>
        </div>
      </div>

      <div className="px-[22px] pb-7 pt-5">
        {!editMode ? (
          <>
            <div className="mb-[22px] grid grid-cols-2 gap-3">
              <div className={INFO_CARD}><p className="m-0 text-[10.5px] text-muted-foreground">{kind === "employee" || m.employeeCode ? "รหัสพนักงาน" : "บัญชี"}</p><p className="mt-[5px] font-mono text-[13px] font-semibold text-foreground">{m.code}</p></div>
              <div className={INFO_CARD}><p className="m-0 text-[10.5px] text-muted-foreground">เบอร์โทร</p><p className="mt-[5px] text-[13px] text-foreground">{m.phone || "-"}</p></div>
              <div className={cn(INFO_CARD, "col-span-2")}><p className="m-0 text-[10.5px] text-muted-foreground">อีเมล</p><p className="mt-[5px] text-[13px] text-foreground">{m.email || "-"}</p></div>
              {kind === "employee" && (() => {
                const g = m365Style(m.m365Plan);
                return (
                  <div className={cn(INFO_CARD, "col-span-2")}>
                    <p className="m-0 text-[10.5px] text-muted-foreground">Microsoft 365</p>
                    <p className={cn("mt-[5px] flex items-center gap-[7px] text-[13px]", g.text)}>
                      <span className={cn("h-[7px] w-[7px] shrink-0 rounded-full", g.dot)} />
                      {g.label}
                      {m.m365Plan == null && <span className="text-[11px] text-muted-foreground">— กด “แก้ไขข้อมูล” เพื่อระบุ</span>}
                      {m.m365Plan != null && (
                        <span className="text-[11px] text-muted-foreground">
                          {m.m365PlanManualOverride
                            ? "· ✍️ กรอกเอง (ระบบจะไม่ sync ทับ)"
                            : m.m365LastSyncAt
                              ? "· 🔄 sync จาก Microsoft 365"
                              : ""}
                        </span>
                      )}
                    </p>
                  </div>
                );
              })()}
              {kind === "employee" && (m.currentSystems?.length ?? 0) > 0 && (
                <div className={cn(INFO_CARD, "col-span-2")}>
                  <p className="m-0 text-[10.5px] text-muted-foreground">สิทธิ์ระบบที่ใช้อยู่</p>
                  <div className="mt-[7px] flex flex-wrap gap-[6px]">
                    {m.currentSystems!.map((s) => (
                      <span key={s} className="rounded-full border border-border bg-foreground/[0.04] px-[9px] py-0.5 text-[11px] text-foreground">{s}</span>
                    ))}
                  </div>
                </div>
              )}
              {kind === "user" && (m.team || m.level) && (
                <div className={cn(INFO_CARD, "col-span-2")}>
                  <p className="m-0 text-[10.5px] text-muted-foreground">ทีมงาน / ระดับ</p>
                  <p className="mt-[5px] text-[13px] text-foreground">{[m.team, m.level].filter(Boolean).join(" · ")}</p>
                </div>
              )}
              {kind === "employee" && (m.hireDate || m.resignDate) && (
                <>
                  <div className={INFO_CARD}><p className="m-0 text-[10.5px] text-muted-foreground">วันที่เริ่มงาน</p><p className="mt-[5px] text-[13px] text-foreground">{m.hireDate ? formatDateTH(m.hireDate) : "ยังไม่ระบุ"}</p></div>
                  <div className={INFO_CARD}><p className="m-0 text-[10.5px] text-muted-foreground">{m.isActive ? "อายุงาน" : "วันที่พ้นสภาพ"}</p><p className="mt-[5px] text-[13px] text-foreground">{m.isActive ? (formatTenure(m.hireDate) ?? "-") : (m.resignDate ? formatDateTH(m.resignDate) : "-")}</p></div>
                </>
              )}
            </div>

            {/* Devices */}
            <div className="mb-3 flex items-center justify-between">
              <h4 className="m-0 text-sm font-semibold text-foreground">อุปกรณ์ที่ถือครอง</h4>
              <span className="rounded-full border border-primary/25 bg-primary/10 px-2.5 py-[3px] text-[11px] font-semibold text-primary">{m.deviceCount} รายการ</span>
            </div>
            {kind === "user" && m.assets.length === 0 ? (
              <div className="mb-6 rounded-[13px] border border-dashed border-border bg-card/60 p-4 text-center text-[12.5px] text-muted-foreground">
                {m.deviceCount > 0 ? "ดูรายการอุปกรณ์ได้ที่แท็บ “พนักงาน”" : "ไม่มีอุปกรณ์ที่ถือครอง"}
              </div>
            ) : m.assets.length > 0 ? (
              <div className="mb-6 flex flex-col gap-[9px]">
                {m.assets.map((a) => (
                  <div key={a.tag} className={cn("flex items-center gap-3", INFO_CARD)}>
                    <div className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-primary/18 bg-primary/[0.08]">
                      <Ic d="M2 4h20v13H2zM2 20h20" className="text-primary" w={18} sw={1.7} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-foreground">{a.model}</p>
                      <p className="mt-[3px] text-[11px] text-muted-foreground">{a.type} · SN {a.serial}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] font-semibold text-primary">{a.tag}</span>
                    <button
                      type="button"
                      onClick={() => unassignAsset(a)}
                      disabled={isPending}
                      title="คืนอุปกรณ์เข้าคลัง (สำรอง)"
                      className="shrink-0 rounded-[9px] border border-destructive/28 bg-destructive/[0.08] px-[9px] py-[5px] text-[10.5px] font-semibold text-destructive disabled:cursor-default disabled:opacity-50"
                    >
                      ยกเลิกถือครอง
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mb-6 rounded-[13px] border border-dashed border-border bg-card/60 p-4 text-center text-[12.5px] text-muted-foreground">ไม่มีอุปกรณ์ที่ถือครอง</div>
            )}

            {/* History (employee) */}
            {kind === "employee" && (
              <>
                <h4 className="m-0 mb-3 text-sm font-semibold text-foreground">ประวัติเบิก-จ่าย</h4>
                <div className="mb-[26px] flex flex-col">
                  {history == null ? <p className="text-xs text-muted-foreground">กำลังโหลด...</p>
                    : history.length === 0 ? <p className="text-xs text-muted-foreground">ยังไม่มีประวัติ</p>
                    : history.map((h, i) => (
                    <div key={i} className="flex items-start gap-3 border-b border-border py-[11px] last:border-b-0">
                      <span className="mt-0.5 shrink-0 rounded-md bg-primary/[0.14] px-2 py-0.5 text-[10.5px] font-semibold text-primary">{h.action}</span>
                      <div className="min-w-0 flex-1">
                        <p className="m-0 text-[12.5px] text-muted-foreground">{h.item}</p>
                        {h.date && <p className="mt-[3px] text-[11px] text-muted-foreground">{h.date}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* User controls */}
            {kind === "user" && (
              <div className="mb-6">
                <button onClick={() => setPwOpen((v) => !v)} className="flex w-full items-center justify-center gap-[7px] rounded-xl border border-primary/25 bg-primary/[0.08] p-[11px] text-[13px] font-semibold text-primary">
                  <Ic d="M3 11h18v11H3zM7 11V7a5 5 0 0 1 10 0v4" w={15} sw={1.9} />
                  รีเซ็ตรหัสผ่าน
                </button>
                {pwOpen && (
                  <div className="mt-2.5 flex gap-2">
                    <Input value={pw} onChange={(e) => setPw(e.target.value)} placeholder="รหัสผ่านใหม่ (≥8)" className="flex-1" />
                    <Button onClick={resetPw} disabled={pw.length < 8}>ตั้ง</Button>
                  </div>
                )}
              </div>
            )}

            {/* Employee → grant user access */}
            {kind === "employee" && (
              <div className="mb-3">
                <button onClick={() => setGrantOpen((v) => !v)} className="flex w-full items-center justify-center gap-[7px] rounded-xl border border-primary/25 bg-primary/[0.08] p-[11px] text-[13px] font-semibold text-primary">
                  <Ic d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6" w={15} sw={1.9} />
                  ให้สิทธิ์ผู้ใช้งาน (สร้างบัญชีล็อกอิน)
                </button>
                {grantOpen && (
                  <div className="mt-2.5 flex flex-col gap-2">
                    {!m.email && <p className="m-0 text-[11px] text-warm">พนักงานคนนี้ยังไม่มีอีเมล — เพิ่มอีเมลก่อน (แก้ไขข้อมูล)</p>}
                    <div className="flex gap-2">
                      <Input type="password" autoComplete="new-password" value={grantPw} onChange={(e) => setGrantPw(e.target.value)} placeholder="รหัสผ่านเริ่มต้น (≥8)" className="flex-1" />
                      <Select aria-label="สิทธิ์การใช้งาน" value={grantRole} onChange={(e) => setGrantRole(e.target.value as UserRole)} className="w-[120px]">
                        {(["staff", "admin", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </Select>
                      <Button onClick={doGrant} disabled={grantPw.length < 8 || !m.email}>ให้สิทธิ์</Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {onMerge && (
              <button onClick={onMerge} className="mb-3 flex w-full items-center justify-center gap-[7px] rounded-xl border border-violet/30 bg-violet/10 p-[11px] text-[13px] font-semibold text-violet">
                <Ic d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3M12 8v8M8 12h8" w={15} sw={1.9} />
                รวมโปรไฟล์ซ้ำ (ย้ายอุปกรณ์ไปคนเดียว)
              </button>
            )}
            <div className="flex gap-2.5">
              <Button variant="outline" onClick={onEnterEdit} className="flex-1 border-primary/30 bg-primary/10 text-primary">
                <Ic d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" w={15} sw={1.9} />
                แก้ไขข้อมูล
              </Button>
              <Button variant="outline" onClick={onRemove} className="border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15">
                <Ic d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" w={15} sw={1.9} />
                ลบ
              </Button>
            </div>
          </>
        ) : (
          <>
            <h4 className="m-0 mb-[18px] text-[15px] font-bold text-foreground">แก้ไขข้อมูล</h4>
            <div className="flex flex-col gap-[15px]">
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
                  <Select aria-label="สิทธิ์" value={f.userRole} onChange={(e) => setF({ ...f, userRole: e.target.value as UserRole })}>
                    {(["admin", "staff", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </Select>
                </Field>
                <p className="m-0 text-[11px] text-muted-foreground">รหัสพนักงานจะบันทึกไปที่ทะเบียนพนักงานที่ผูกกับผู้ใช้นี้</p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="ทีมงาน"><Combobox value={f.team} onChange={(v) => setF({ ...f, team: v })} options={teamOptions} placeholder="เลือก/พิมพ์ทีมงาน" /></Field>
                  <Field label="ระดับ"><Combobox value={f.level} onChange={(v) => setF({ ...f, level: v })} options={levelOptions} placeholder="เลือก/พิมพ์ระดับ" /></Field>
                </div>
                <p className="m-0 text-[11px] text-muted-foreground">ใช้แสดงในหน้ามอบหมายงาน/กระดานมอบหมายงาน — พิมพ์เองได้อิสระ</p>
                </>
              )}
            </div>
            <div className="mt-6 flex gap-2.5">
              <Button onClick={save} loading={saving} className="flex-1">
                <Ic d="M20 6 9 17l-5-5" w={15} sw={2.2} />
                {saving ? "กำลังบันทึก..." : "บันทึก"}
              </Button>
              <Button variant="outline" onClick={onCancelEdit}>ยกเลิก</Button>
            </div>
          </>
        )}
      </div>
    </>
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
    <div onClick={onClose} className="fixed inset-0 z-[80] flex items-center justify-center bg-background/70 p-5 backdrop-blur-[3px]" style={{ animation: "fadeIn .18s ease" }}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[90dvh] w-[460px] max-w-full overflow-y-auto overscroll-contain rounded-[20px] border border-violet/30 bg-card p-[26px] shadow-2xl" style={{ animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
        <h3 className="m-0 mb-1.5 text-lg font-bold text-foreground">รวมโปรไฟล์ซ้ำ</h3>
        <p className="m-0 mb-4 text-[12.5px] leading-relaxed text-muted-foreground">
          รวม <b className="text-violet">{from.name}</b>{from.code ? <span className="font-mono text-[11px] font-semibold text-violet/80"> ({from.code})</span> : null} — ถือครอง <b className="text-foreground">{from.deviceCount} อุปกรณ์</b> — เข้ากับอีกโปรไฟล์ อุปกรณ์และประวัติทั้งหมดจะย้ายไปคนปลายทาง แล้ว<b className="text-destructive">ลบโปรไฟล์นี้ถาวร</b>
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
                <div className="relative h-[38px] w-[38px] shrink-0 overflow-hidden rounded-[10px] bg-muted"><Photo photo={p.photoUrl} name={p.name} fit="cover" /></div>
                <div className="min-w-0 flex-1">
                  <p className="m-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-foreground">{p.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{[p.code, p.dept || p.email].filter(Boolean).join(" · ") || "—"} · ถือครอง {p.deviceCount}</p>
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
      </div>
    </div>
  );
}

/* ---------------- ถามวันที่พ้นสภาพก่อนปิดใช้งาน ------------------ */
function ResignDateDialog({ person, onClose, onConfirm }: { person: Person; onClose: () => void; onConfirm: (resignDate: string) => void }) {
  const [date, setDate] = useState(todayISOInThailand);
  return (
    <div onClick={onClose} className="fixed inset-0 z-[80] flex items-center justify-center bg-background/70 p-5 backdrop-blur-[3px]" style={{ animation: "fadeIn .18s ease" }}>
      <div onClick={(e) => e.stopPropagation()} className="w-[380px] max-w-full rounded-[20px] border border-border bg-card p-[26px] shadow-2xl" style={{ animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
        <h3 className="m-0 mb-1.5 text-lg font-bold text-foreground">ปิดใช้งาน {person.name}</h3>
        <p className="m-0 mb-4 text-[12.5px] leading-relaxed text-muted-foreground">
          ระบุวันที่พ้นสภาพ — ใช้คำนวณกราฟคนเข้า-ออกที่หน้าภาพรวมพนักงาน แก้ไขภายหลังได้ที่โปรไฟล์
        </p>
        <label className={LBL}>วันที่พ้นสภาพ</label>
        <DatePicker value={date} onChange={setDate} clearable={false} className="mb-5" />
        <div className="flex gap-2.5">
          <Button variant="outline" onClick={onClose} className="flex-1">ยกเลิก</Button>
          <Button variant="destructive" onClick={() => onConfirm(date)} disabled={!date} className="flex-1">ยืนยันปิดใช้งาน</Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------- Add dialog --------------------------- */
function AddDialog({ kind, departments, jobTitles, onClose, onDone }: { kind: "employee" | "user"; departments: Dept[]; jobTitles: string[]; onClose: () => void; onDone: () => void }) {
  const [, startTx] = useTransition();
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({ name: "", nickname: "", firstName: "", lastName: "", code: "", email: "", phone: "", jobTitle: "", departmentId: "", password: "", role: "staff" as UserRole, m365Plan: "", hireDate: "" });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // ปิดด้วย ESC (คลิกนอกกรอบไม่ปิด — กันข้อมูลหาย)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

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
        : await createUser({ email: f.email.trim(), password: f.password, firstName: f.firstName || undefined, lastName: f.lastName || undefined, jobTitle: f.jobTitle || undefined, phone: f.phone || undefined, role: f.role });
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
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/70 p-5 backdrop-blur-[3px]" style={{ animation: "fadeIn .18s ease" }}>
      {/* ไม่ปิดเมื่อคลิกนอกกรอบ — กันข้อมูลที่กรอกหาย (ปิดได้ด้วยปุ่มยกเลิก/ESC) */}
      <div className="max-h-[90dvh] w-[440px] max-w-full overflow-y-auto overscroll-contain rounded-[20px] border border-primary/20 bg-card p-[26px] shadow-2xl" style={{ animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
        <h3 className="m-0 mb-[18px] text-lg font-bold text-foreground">{kind === "employee" ? "เพิ่มพนักงานใหม่" : "เพิ่มผู้ใช้ใหม่"}</h3>

        {/* photo picker */}
        <div className="mb-[18px] flex justify-center">
          <input ref={photoRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => { const file = e.target.files?.[0]; if (file) setCropFile(file); if (photoRef.current) photoRef.current.value = ""; }} />
          {cropFile && <CropDialog file={cropFile} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); setPhotoFile(f); setPhotoPreview(URL.createObjectURL(f)); }} />}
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
                  <Select aria-label="สิทธิ์" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as UserRole })}>
                    {(["staff", "admin", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </Select>
                </Field>
              </div>
            </>
          )}
          {kind === "employee" && <p className="m-0 text-[11px] text-muted-foreground">แผนก: ปล่อยว่างได้ ไปเพิ่ม/แก้ไขภายหลังในหน้า ตั้งค่า → แผนก</p>}
        </div>
        <div className="mt-[22px] flex gap-2.5">
          <Button variant="outline" onClick={onClose} className="flex-1">ยกเลิก</Button>
          <Button onClick={submit} disabled={saving} loading={saving} className="flex-1">เพิ่ม</Button>
        </div>
      </div>
    </div>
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
