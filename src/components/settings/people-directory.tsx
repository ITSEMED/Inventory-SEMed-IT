"use client";

/**
 * PeopleDirectory — การ์ดรูปเต็ม + drawer โปรไฟล์ (ดีไซน์ SEMed IT dark+green)
 * ใช้ได้ทั้งแท็บ "พนักงาน" (kind=employee) และ "ผู้ใช้งาน" (kind=user)
 * เชื่อมกับ server actions จริง + อัปโหลดรูป + เพิ่ม/แก้ไข/ลบ/เปิด-ปิด
 */

import React, { useMemo, useRef, useState, useEffect, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { UserRole } from "@prisma/client";
import {
  createEmployee, updateEmployee, deleteEmployee, setEmployeeActive, getEmployeeHistory, mergeEmployees,
} from "@/lib/actions/masterdata";
import { createUser, updateUser, deleteUser, setUserActive, resetUserPassword, grantUserFromEmployee } from "@/lib/actions/users";
import { uploadEmployeePhoto, uploadUserPhoto } from "@/lib/actions/media";
import { returnAsset } from "@/lib/actions/assets";
import dynamic from "next/dynamic";
// react-easy-crop หนักและใช้เฉพาะตอนผู้ใช้เลือกรูปจริง — โหลดตอนเปิดกล่องครอปเท่านั้น
const CropDialog = dynamic(() => import("@/components/ui/crop-dialog").then((m) => m.CropDialog), { ssr: false });

const ACCENT = "#3c78ff";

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
  team?: string | null;       // เฉพาะ kind=user — ใช้โชว์ในหน้ามอบหมายงาน/Dispatch Board
  level?: string | null;
};

type HistoryItem = { action: string; item: string; date: string };
type Dept = { id: number; name: string };

const ROLE_LABEL: Record<string, string> = { admin: "ผู้ดูแล", staff: "เจ้าหน้าที่", viewer: "ดูอย่างเดียว" };

/* --------------------------- Icons -------------------------------- */
const Verified = ({ size = 17 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flex: "none" }}>
    <path d="M12 2l2.4 1.8 3 .1 1 2.8 2.4 1.7-.9 2.9.9 2.9-2.4 1.7-1 2.8-3 .1L12 22l-2.4-1.8-3-.1-1-2.8L3.2 15.6l.9-2.9-.9-2.9 2.4-1.7 1-2.8 3-.1L12 2z" fill={ACCENT} />
    <path d="M8.5 12.2l2.3 2.3 4.7-4.7" stroke="#04102a" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Ic = ({ d, s = "#7c94c8", w = 14, sw = 1.8 }: { d: string; s?: string; w?: number; sw?: number }) => (
  <svg width={w} height={w} viewBox="0 0 24 24" fill="none" stroke={s} strokeWidth={sw} style={{ flex: "none" }}>
    <path d={d} />
  </svg>
);
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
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
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "radial-gradient(120% 90% at 50% 32%,#16203a,#0a1020)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 92, height: 92, borderRadius: 24, background: "linear-gradient(145deg,#1e2e5a,#121e36)", border: "1px solid rgba(60,120,255,.25)", color: "#9fc0ff", fontSize: 30, fontWeight: 700 }}>{initials(name)}</div>
    </div>
  );
}

const statusStyle = (on: boolean) =>
  on ? { label: "ใช้งาน", dot: ACCENT, text: "#9fc0ff", border: "rgba(60,120,255,.35)", anim: true }
     : { label: "ปิดใช้งาน", dot: "#5a6b85", text: "#9fb2d8", border: "rgba(255,255,255,.1)", anim: false };

/**
 * Microsoft 365 license — 4 สถานะ
 *
 * null กับ "none" ต่างกันคนละเรื่องและต้องแยกให้ออกด้วยตา:
 *   null   = ยังไม่ได้ตรวจคนนี้ (ค่าตั้งต้นของทุกแถวที่ยังไม่ได้กรอก)
 *   "none" = ตรวจแล้ว ยืนยันว่าไม่มี license
 * ถ้าปนกันแล้วเขียนว่า "ไม่มี" ทั้งคู่ หน้าจอจะโกหกตอนกวาดตาหาคนที่ยังไม่มี
 *
 * ใช้โทนม่วงเพราะการ์ดถูกครองด้วยน้ำเงิน ACCENT ทั้งใบ (สถานะ/บทบาท/รหัส/อุปกรณ์)
 * ถ้าใช้น้ำเงินอีกจะกลืนหายตอนกวาดตา — ม่วงมีอยู่ในพาเลตไฟล์นี้แล้ว (merge dialog)
 * Standard ทึบกว่า Basic โดยตั้งใจ เพราะแพงกว่าราว 2.5 เท่า มองทั้งกริดแล้วเห็นความเข้มข้นของค่าใช้จ่าย
 */
const M365_STYLE = {
  standard: { label: "M365 Standard", short: "Standard", dot: "#8b5cf6", text: "#ddd0ff", border: "rgba(139,92,246,.55)", bg: "rgba(139,92,246,.22)" },
  basic:    { label: "M365 Basic",    short: "Basic",    dot: "#c4b5fd", text: "#c4b5fd", border: "rgba(139,92,246,.32)", bg: "rgba(8,12,26,.5)" },
  none:     { label: "ไม่มี M365",     short: "ไม่มี",     dot: "#7f93bf", text: "#9fb2d8", border: "rgba(255,255,255,.16)", bg: "rgba(8,12,26,.5)" },
  unset:    { label: "ยังไม่ระบุ",      short: "ยังไม่ระบุ", dot: "#5a6b85", text: "#6b7ea6", border: "rgba(255,255,255,.08)", bg: "rgba(8,12,26,.42)" },
} as const;

type M365Key = keyof typeof M365_STYLE;
/** null/"" → unset · ค่าที่ไม่รู้จัก → unset (กันข้อมูลเก่าหลุดมาแล้วหน้าพัง) */
const m365Key = (plan?: string | null): M365Key =>
  plan === "standard" || plan === "basic" || plan === "none" ? plan : "unset";
export const m365Style = (plan?: string | null) => M365_STYLE[m365Key(plan)];
const hasM365 = (plan?: string | null) => plan === "basic" || plan === "standard";

/** ไอคอนตาราง 4 ช่องแบบ Microsoft — สื่อความหมายโดยไม่ต้องใช้สีแบรนด์ที่ตบกับธีม */
export function M365Ic({ color, size = 13 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} aria-hidden>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="1" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1" />
    </svg>
  );
}

/* --------------------------- Component ---------------------------- */
export function PeopleDirectory({ kind, people, departments }: { kind: "employee" | "user"; people: Person[]; departments: Dept[] }) {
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

  const deptNames = useMemo(() => Array.from(new Set(people.map((p) => p.dept).filter(Boolean))), [people]);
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
  const requestRemove = (m: Person) => { if (kind === "employee" && m.deviceCount > 0) setPending(m); else doDelete(m); };
  const toggleActive = (m: Person) => startTx(async () => {
    const r = kind === "employee" ? await setEmployeeActive(m.id, !m.isActive) : await setUserActive({ id: m.id, isActive: !m.isActive });
    if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
  });

  return (
    <div style={{ fontFamily: "inherit", color: "#e3ecff" }}>
      <style>{KEYFRAMES}</style>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, flexWrap: "wrap", marginBottom: 18 }}>
        <div>
          <p style={{ margin: 0, fontSize: 13.5, color: "#7f93bf" }}>
            {kind === "employee" ? "พนักงาน" : "ผู้ใช้งาน"}ทั้งหมด <span style={{ color: "#bcd2ff", fontWeight: 600 }}>{total}</span> คน ·{" "}
            <span style={{ color: "#9fc0ff", fontWeight: 600 }}>{online}</span> คนเปิดใช้งาน
          </p>
        </div>
        {/* เดิมไม่มี flexWrap ในกลุ่มนี้ — แถวนอก (บรรทัด 196) ห่อได้ แต่มองกลุ่มค้นหา+ปุ่มเพิ่ม
            เป็นก้อนเดียวแตกไม่ได้ รวมกันกว้างเกิน 320px */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "0 14px", height: 42, background: "#0d1526", border: "1px solid rgba(60,120,255,.16)", borderRadius: 12, width: 280, maxWidth: "60vw" }}>
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#5f86c6" strokeWidth={1.9}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อ, รหัส, แผนก, อีเมล..." style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#e3ecff", fontFamily: "inherit", fontSize: 13, minWidth: 0 }} />
          </div>
          <button onClick={() => setAddOpen(true)} style={{ display: "flex", alignItems: "center", gap: 8, height: 42, padding: "0 18px", background: ACCENT, border: "none", borderRadius: 12, color: "#04102a", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", boxShadow: "0 10px 24px -10px rgba(60,120,255,.6)", whiteSpace: "nowrap" }}>
            <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#04102a" strokeWidth={2.2}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg>
            {kind === "employee" ? "เพิ่มพนักงาน" : "เพิ่มผู้ใช้"}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {["ทั้งหมด", ...deptNames].map((name) => {
            const active = dept === name;
            return <button key={name} onClick={() => setDept(name)} style={{ padding: "8px 15px", borderRadius: 10, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${active ? ACCENT : "rgba(255,255,255,.08)"}`, background: active ? ACCENT : "#0c1424", color: active ? "#04102a" : "#9fb2d8" }}>{name}</button>;
          })}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {kind === "employee" && suspCount > 0 && (
            <button onClick={() => setSuspOnly((v) => !v)} title="แสดงเฉพาะแถวที่อาจเป็นอุปกรณ์ใส่ผิด (รหัสคล้าย asset id / ไม่มีอีเมล+แผนก)"
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 13px", borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${suspOnly ? "rgba(217,160,60,.7)" : "rgba(217,160,60,.35)"}`, background: suspOnly ? "rgba(180,120,20,.3)" : "#0c1424", color: "#f0d9a8" }}>
              ⚠ น่าสงสัย <span style={{ padding: "1px 6px", borderRadius: 999, background: "rgba(217,160,60,.25)", fontSize: 10.5 }}>{suspCount}</span>
            </button>
          )}
          {/* M365 — ชิปกรองพร้อมตัวนับ ตอบโจทย์ "กวาดตาหาว่าใครมี/ไม่มี" โดยไม่เพิ่ม UI แยก */}
          {kind === "employee" && (
            <>
              <button onClick={() => setM365Filter((v) => (v === "has" ? null : "has"))} aria-pressed={m365Filter === "has"}
                title={`ถือ Microsoft 365 อยู่ ${m365Counts.has} คน (Basic ${m365Counts.basic} · Standard ${m365Counts.standard})`}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 13px", borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${m365Filter === "has" ? "rgba(139,92,246,.75)" : "rgba(139,92,246,.32)"}`, background: m365Filter === "has" ? "rgba(139,92,246,.3)" : "#0c1424", color: "#c4b5fd" }}>
                <M365Ic color="#c4b5fd" size={12} /> มี M365
                <span style={{ padding: "1px 6px", borderRadius: 999, background: "rgba(139,92,246,.25)", fontSize: 10.5 }}>{m365Counts.has}</span>
                {m365Counts.has > 0 && <span style={{ fontSize: 10.5, fontWeight: 500, color: "#8f80c0" }}>B {m365Counts.basic} · S {m365Counts.standard}</span>}
              </button>
              <button onClick={() => setM365Filter((v) => (v === "unset" ? null : "unset"))} aria-pressed={m365Filter === "unset"}
                title="ยังไม่ได้ระบุว่ามี license หรือไม่ — คนละอย่างกับ “ยืนยันแล้วว่าไม่มี”"
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 13px", borderRadius: 10, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${m365Filter === "unset" ? "rgba(255,255,255,.28)" : "rgba(255,255,255,.1)"}`, background: m365Filter === "unset" ? "rgba(255,255,255,.08)" : "#0c1424", color: "#9fb2d8" }}>
                ยังไม่ระบุ
                <span style={{ padding: "1px 6px", borderRadius: 999, background: "rgba(255,255,255,.08)", fontSize: 10.5 }}>{m365Counts.unset}</span>
              </button>
            </>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 5, padding: 4, background: "#0c1424", border: "1px solid rgba(255,255,255,.06)", borderRadius: 11 }}>
            {([["all", "ทั้งหมด"], ["on", "ใช้งาน"], ["off", "ปิด"]] as const).map(([k, label]) => {
              const active = status === k;
              return <button key={k} onClick={() => setStatus(k)} style={{ padding: "7px 13px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: "none", cursor: "pointer", fontFamily: "inherit", background: active ? ACCENT : "transparent", color: active ? "#04102a" : "#9fb2d8" }}>{label}</button>;
            })}
          </div>
        </div>
      </div>
      <p style={{ margin: "0 0 20px", fontSize: 12, color: "#5f6f92" }}>แสดง <span style={{ color: "#9fb2d8", fontWeight: 600 }}>{team.length}</span> จาก <span style={{ color: "#9fb2d8", fontWeight: 600 }}>{total}</span> คน</p>

      {/* Grid / Empty */}
      {team.length > 0 ? (
        <div style={{ display: "grid", gap: 22, gridTemplateColumns: "repeat(auto-fill,minmax(290px,1fr))" }}>
          {team.map((m) => (
            <PersonCard key={m.id} m={m} kind={kind} onOpen={() => { setOpenId(m.id); setEditMode(false); }} onEdit={() => { setOpenId(m.id); setEditMode(true); }} onRemove={() => requestRemove(m)} onToggle={() => toggleActive(m)} />
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "70px 20px", background: "#0a1020", border: "1px dashed rgba(60,120,255,.2)", borderRadius: 22 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 18, background: "rgba(60,120,255,.08)", border: "1px solid rgba(60,120,255,.2)", marginBottom: 18 }}>
            <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#5f86c6" strokeWidth={1.7}><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-3.3 3-6 7-6s7 2.7 7 6" /><path d="M17 8h5M19.5 5.5v5" /></svg>
          </div>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "#dfe8ff" }}>{total > 0 && filtering ? "ไม่พบรายชื่อที่ตรงกับเงื่อนไข" : "ยังไม่มีรายชื่อในระบบ"}</h3>
          <p style={{ margin: "8px 0 20px", fontSize: 13, color: "#7f93bf", maxWidth: 340 }}>{total > 0 && filtering ? "ลองล้างตัวกรองหรือแก้คำค้นหา" : "เริ่มด้วยการเพิ่มรายชื่อคนแรก"}</p>
          <button onClick={() => (filtering ? (setQuery(""), setDept("ทั้งหมด"), setStatus("all"), setSuspOnly(false), setM365Filter(null)) : setAddOpen(true))} style={{ height: 42, padding: "0 20px", background: ACCENT, border: "none", borderRadius: 12, color: "#04102a", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", boxShadow: "0 10px 24px -10px rgba(60,120,255,.6)" }}>{total > 0 && filtering ? "ล้างตัวกรอง" : "+ เพิ่มรายชื่อ"}</button>
        </div>
      )}

      {/* Drawer */}
      {openMember && (
        <>
          <div onClick={() => { setOpenId(null); setEditMode(false); }} style={{ position: "fixed", inset: 0, background: "rgba(4,8,20,.66)", backdropFilter: "blur(3px)", zIndex: 60, animation: "fadeIn .2s ease" }} />
          <div className="drawer-scroll" style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 452, maxWidth: "92vw", background: "#0a1020", borderLeft: "1px solid rgba(60,120,255,.18)", boxShadow: "-30px 0 80px -30px rgba(0,0,0,.9)", zIndex: 61, overflowY: "auto", overscrollBehavior: "contain", animation: "drawerIn .3s cubic-bezier(.2,.8,.25,1)" }}>
            <ProfileDrawer key={openMember.id} m={openMember} kind={kind} departments={departments} editMode={editMode}
              onClose={() => { setOpenId(null); setEditMode(false); }} onEnterEdit={() => setEditMode(true)} onCancelEdit={() => setEditMode(false)}
              onRemove={() => requestRemove(openMember)} onSaved={() => { setEditMode(false); router.refresh(); }} onToggle={() => toggleActive(openMember)}
              onMerge={kind === "employee" ? () => { setMergeFrom(openMember); setOpenId(null); } : undefined} />
          </div>
        </>
      )}

      {/* Add dialog */}
      {addOpen && <AddDialog kind={kind} departments={departments} onClose={() => setAddOpen(false)} onDone={() => { setAddOpen(false); router.refresh(); }} />}

      {/* Merge duplicate profiles (employee) */}
      {mergeFrom && <MergeEmployeeDialog from={mergeFrom} people={people} onClose={() => setMergeFrom(null)} onDone={() => { setMergeFrom(null); router.refresh(); }} />}

      {/* Delete-with-devices warning (employee) */}
      {pending && (
        <div onClick={() => setPending(null)} style={{ position: "fixed", inset: 0, background: "rgba(4,8,20,.7)", backdropFilter: "blur(3px)", zIndex: 70, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, animation: "fadeIn .18s ease" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: 400, maxWidth: "100%", background: "#101a2e", border: "1px solid rgba(239,68,68,.28)", borderRadius: 20, boxShadow: "0 30px 80px -20px rgba(0,0,0,.9)", padding: 26, animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 52, height: 52, borderRadius: 14, background: "rgba(239,68,68,.1)", border: "1px solid rgba(239,68,68,.3)", marginBottom: 16 }}>
              <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth={1.8}><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
            </div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#eef3ff" }}>ยังถือครองอุปกรณ์อยู่</h3>
            <p style={{ margin: "10px 0 0", fontSize: 13, lineHeight: 1.6, color: "#9fb2d8" }}>
              <b style={{ color: "#eef3ff" }}>{pending.name}</b> ยังถือครอง <b style={{ color: "#f87171" }}>{pending.deviceCount} อุปกรณ์</b> — ระบบจะคืนอุปกรณ์ทั้งหมดเข้าคลังอัตโนมัติก่อนลบ
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
              <button onClick={() => setPending(null)} style={{ flex: 1, padding: 12, background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, color: "#b8c6e6", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>ยกเลิก</button>
              <button onClick={() => doDelete(pending)} style={{ flex: 1, padding: 12, background: "#ef4444", border: "none", borderRadius: 12, color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>คืนอุปกรณ์แล้วลบ</button>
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
    <div className="empcard" onClick={onOpen} role="button" tabIndex={0} aria-label={`ดูโปรไฟล์ ${m.name}`}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      title="คลิกเพื่อดูโปรไฟล์เต็ม" style={{ position: "relative", height: 472, background: "#0d1526", border: "1px solid rgba(255,255,255,.06)", borderRadius: 22, overflow: "hidden", boxShadow: "0 20px 46px -28px rgba(0,0,0,.8)", cursor: "pointer", ["--accent" as string]: ACCENT }}>
      <Photo photo={m.photoUrl} name={m.name} fit="cover" />
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(to bottom,transparent 26%,rgba(10,16,34,.4) 50%,rgba(10,16,34,.9) 74%,#0d1526 96%)" }} />
      <button type="button" aria-label={m.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"} title={m.isActive ? "คลิกเพื่อปิดใช้งาน" : "คลิกเพื่อเปิดใช้งาน"} onClick={(e) => { e.stopPropagation(); onToggle(); }} style={{ position: "absolute", top: 12, left: 12, display: "flex", alignItems: "center", gap: 6, padding: "5px 10px 5px 8px", background: "rgba(8,12,26,.62)", backdropFilter: "blur(8px)", border: `1px solid ${s.border}`, borderRadius: 999, cursor: "pointer", fontFamily: "inherit" }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot, animation: s.anim ? "pulseDot 2s infinite" : undefined }} />
        <span style={{ fontSize: 10, fontWeight: 600, color: s.text }}>{s.label}</span>
      </button>
      <div style={{ position: "absolute", top: 12, right: 12, display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", background: "rgba(8,12,26,.62)", backdropFilter: "blur(8px)", border: `1px solid ${m.isAdmin ? "rgba(60,120,255,.35)" : "rgba(255,255,255,.1)"}`, borderRadius: 999, fontSize: 10, fontWeight: 600, color: m.isAdmin ? "#9fc0ff" : "#b8c6e6", pointerEvents: "none" }}>
        <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
        {m.permLabel}
      </div>
      {susp && (
        <div title="อาจเป็นอุปกรณ์ที่ใส่ผิดช่องพนักงาน — ตรวจสอบและย้าย/ลบ" style={{ position: "absolute", top: 44, right: 12, display: "flex", alignItems: "center", gap: 4, padding: "4px 9px", background: "rgba(180,120,20,.35)", backdropFilter: "blur(8px)", border: "1px solid rgba(217,160,60,.5)", borderRadius: 999, fontSize: 9.5, fontWeight: 700, color: "#f0d9a8", pointerEvents: "none" }}>
          ⚠ น่าสงสัย
        </div>
      )}

      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "0 18px 18px", pointerEvents: "none" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#eef3ff", textShadow: "0 1px 12px rgba(0,0,0,.5)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.name}</h3>
          {m.isAdmin && <Verified />}
        </div>
        <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#9fb2d8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.subtitle || "—"}</p>
        {m.code && (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 8, padding: "3px 9px", background: "rgba(8,12,26,.5)", backdropFilter: "blur(6px)", border: "1px solid rgba(60,120,255,.2)", borderRadius: 999 }}>
            <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.8}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h4M7 13h7M7 17h5" /></svg>
            <span style={{ fontSize: 11, fontWeight: 600, color: "#9fc0ff", fontFamily: "var(--font-plex-mono),ui-monospace,monospace", letterSpacing: ".02em" }}>{m.code}</span>
          </div>
        )}

        <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", background: "rgba(8,12,26,.5)", backdropFilter: "blur(6px)", border: `1px solid ${hasDv ? "rgba(60,120,255,.22)" : "rgba(255,255,255,.08)"}`, borderRadius: 999 }}>
            <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={hasDv ? "#9fc0ff" : "#6b7ea6"} strokeWidth={1.8}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M2 20h20" /></svg>
            <span style={{ fontSize: 11, fontWeight: 600, color: hasDv ? "#9fc0ff" : "#6b7ea6" }}>{hasDv ? `ถือครอง ${m.deviceCount}` : "ไม่มีอุปกรณ์"}</span>
          </span>
          {/* M365 — render ทุกสถานะเพื่อให้ตำแหน่งชิปคงที่ทุกใบ กวาดตาเป็นคอลัมน์ได้
              เฉพาะ employee เพราะ userToPerson ไม่ได้ส่ง m365Plan มา (จะขึ้น "ยังไม่ระบุ" ผิดทุกใบ) */}
          {kind === "employee" && (() => {
            const g = m365Style(m.m365Plan);
            return (
              <span title={`Microsoft 365: ${g.label}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", background: g.bg, backdropFilter: "blur(6px)", border: `1px solid ${g.border}`, borderRadius: 999 }}>
                <M365Ic color={g.dot} />
                <span style={{ fontSize: 11, fontWeight: 600, color: g.text }}>{g.short}</span>
              </span>
            );
          })()}
          {m.disbursed != null && m.disbursed > 0 && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", background: "rgba(8,12,26,.5)", backdropFilter: "blur(6px)", border: "1px solid rgba(255,255,255,.08)", borderRadius: 999 }}>
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#7c94c8" strokeWidth={1.8}><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              <span style={{ fontSize: 11, fontWeight: 600, color: "#9fb2d8" }}>เบิก {m.disbursed}</span>
            </span>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 12 }}>
          {m.email && <div style={{ display: "flex", alignItems: "center", gap: 9 }}><Ic d="M3 5h18v14H3zM3 7l9 6 9-6" /><span style={{ fontSize: 12, color: "#b8c6e6", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.email}</span></div>}
          {m.phone && <div style={{ display: "flex", alignItems: "center", gap: 9 }}><Ic d="M4 5c0 9 6 15 15 15l1.5-3.5-4-2-2 2c-2-1-4-3-5-5l2-2-2-4L4 5z" /><span style={{ fontSize: 12, color: "#b8c6e6" }}>{m.phone}</span></div>}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 9, marginTop: 16, pointerEvents: "auto" }}>
          <button aria-label="แก้ไข" title="แก้ไข" onClick={(e) => { e.stopPropagation(); onEdit(); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, background: "rgba(8,12,26,.55)", backdropFilter: "blur(6px)", border: "1px solid rgba(60,120,255,.3)", borderRadius: 12, cursor: "pointer", padding: 0 }}>
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.9}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
          </button>
          <button aria-label="ลบ" title="ลบ" onClick={(e) => { e.stopPropagation(); onRemove(); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 40, height: 40, background: "rgba(40,10,10,.55)", backdropFilter: "blur(6px)", border: "1px solid rgba(239,68,68,.4)", borderRadius: 12, cursor: "pointer", padding: 0 }}>
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth={1.9}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M10 11v6M14 11v6" /></svg>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------- Drawer --------------------------- */
const FIELD: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "11px 13px", background: "#0d1526", border: "1px solid rgba(60,120,255,.18)", borderRadius: 11, color: "#e3ecff", fontFamily: "inherit", fontSize: 13, outline: "none" };
const LBL: React.CSSProperties = { display: "block", fontSize: 11, color: "#6b7ea6", marginBottom: 6 };
const CARD: React.CSSProperties = { padding: "12px 14px", background: "#0d1526", border: "1px solid rgba(255,255,255,.06)", borderRadius: 13 };

function ProfileDrawer({ m, kind, departments, editMode, onClose, onEnterEdit, onCancelEdit, onRemove, onSaved, onToggle, onMerge }: {
  m: Person; kind: "employee" | "user"; departments: Dept[]; editMode: boolean;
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
  const [f, setF] = useState({
    firstName: m.firstName ?? "", lastName: m.lastName ?? "", name: m.name, role: m.role,
    code: m.employeeCode ?? "", nickname: m.nickname ?? "", m365Plan: m.m365Plan ?? "",
    email: m.email, phone: m.phone, departmentId: m.departmentId ? String(m.departmentId) : "",
    userRole: (m.userRole ?? "staff") as UserRole,
    team: m.team ?? "", level: m.level ?? "",
  });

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

  const save = () => {
    setSaving(true);
    startTx(async () => {
      const r = kind === "employee"
        ? await updateEmployee({ id: m.id, fullName: f.name.trim(), employeeCode: f.code.trim() || null, email: f.email || null, phone: f.phone || null, jobTitle: f.role || null, departmentId: f.departmentId ? Number(f.departmentId) : null, nickname: f.nickname.trim() || null, m365Plan: f.m365Plan || null })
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

  return (
    <>
      {/* Photo */}
      <div style={{ position: "relative", width: "100%", height: 344, background: "radial-gradient(120% 90% at 50% 32%,#16203a,#0a1020)" }}>
        <Photo photo={m.photoUrl} name={m.name} fit="contain" />
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(to bottom,rgba(11,19,14,.4) 0%,transparent 20%,transparent 84%,#0a1020 100%)" }} />
        <button onClick={onClose} title="ปิด" style={{ position: "absolute", top: 14, right: 14, display: "flex", alignItems: "center", justifyContent: "center", width: 34, height: 34, background: "rgba(8,12,26,.7)", backdropFilter: "blur(8px)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 10, cursor: "pointer" }}>
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#cdd8f0" strokeWidth={2}><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
        {/* upload photo */}
        <input ref={photoRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const file = e.target.files?.[0]; if (file) setCropFile(file); if (photoRef.current) photoRef.current.value = ""; }} />
        {cropFile && <CropDialog file={cropFile} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); uploadPhoto(f); }} />}
        <button onClick={() => photoRef.current?.click()} disabled={uploading} title="อัปโหลดรูป" style={{ position: "absolute", bottom: 14, right: 14, display: "flex", alignItems: "center", gap: 7, padding: "8px 12px", background: "rgba(8,12,26,.7)", backdropFilter: "blur(8px)", border: "1px solid rgba(60,120,255,.3)", borderRadius: 10, color: "#9fc0ff", fontFamily: "inherit", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.9}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>
          {uploading ? "กำลังอัปโหลด..." : "อัปโหลดรูป"}
        </button>
        <div style={{ position: "absolute", top: 14, left: 14, display: "flex", alignItems: "center", gap: 6, padding: "5px 11px 5px 8px", background: "rgba(8,12,26,.66)", backdropFilter: "blur(8px)", border: `1px solid ${s.border}`, borderRadius: 999 }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot }} />
          <span style={{ fontSize: 10.5, fontWeight: 600, color: s.text }}>{s.label}</span>
        </div>
      </div>

      {/* Name header */}
      <div style={{ padding: "18px 22px 2px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 23, fontWeight: 700, color: "#eef3ff" }}>{m.name}</h2>
          {m.isAdmin && <Verified size={19} />}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 7, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "#a9bce0" }}>{m.subtitle || "—"}</span>
          <span style={{ padding: "2px 9px", borderRadius: 999, fontSize: 10.5, fontWeight: 600, background: m.isAdmin ? "rgba(60,120,255,.12)" : "rgba(255,255,255,.05)", border: `1px solid ${m.isAdmin ? "rgba(60,120,255,.3)" : "rgba(255,255,255,.1)"}`, color: m.isAdmin ? "#9fc0ff" : "#9fb2d8" }}>{m.permLabel}</span>
          <button onClick={onToggle} style={{ padding: "2px 9px", borderRadius: 999, fontSize: 10.5, fontWeight: 600, background: "transparent", border: "1px solid rgba(255,255,255,.12)", color: "#9fb2d8", cursor: "pointer", fontFamily: "inherit" }}>{m.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}</button>
        </div>
      </div>

      <div style={{ padding: "20px 22px 28px" }}>
        {!editMode ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 22 }}>
              <div style={CARD}><p style={{ margin: 0, fontSize: 10.5, color: "#5f6f92" }}>{kind === "employee" || m.employeeCode ? "รหัสพนักงาน" : "บัญชี"}</p><p style={{ margin: "5px 0 0", font: "600 13px var(--font-plex-mono),monospace", color: "#cdd8f0" }}>{m.code}</p></div>
              <div style={CARD}><p style={{ margin: 0, fontSize: 10.5, color: "#5f6f92" }}>เบอร์โทร</p><p style={{ margin: "5px 0 0", fontSize: 13, color: "#cdd8f0" }}>{m.phone || "-"}</p></div>
              <div style={{ ...CARD, gridColumn: "1 / -1" }}><p style={{ margin: 0, fontSize: 10.5, color: "#5f6f92" }}>อีเมล</p><p style={{ margin: "5px 0 0", fontSize: 13, color: "#cdd8f0" }}>{m.email || "-"}</p></div>
              {kind === "employee" && (() => {
                const g = m365Style(m.m365Plan);
                return (
                  <div style={{ ...CARD, gridColumn: "1 / -1" }}>
                    <p style={{ margin: 0, fontSize: 10.5, color: "#5f6f92" }}>Microsoft 365</p>
                    <p style={{ margin: "5px 0 0", display: "flex", alignItems: "center", gap: 7, fontSize: 13, color: g.text }}>
                      <span style={{ width: 7, height: 7, borderRadius: "50%", background: g.dot, flex: "none" }} />
                      {g.label}
                      {m.m365Plan == null && <span style={{ fontSize: 11, color: "#5f6f92" }}>— กด “แก้ไขข้อมูล” เพื่อระบุ</span>}
                    </p>
                  </div>
                );
              })()}
              {kind === "user" && (m.team || m.level) && (
                <div style={{ ...CARD, gridColumn: "1 / -1" }}>
                  <p style={{ margin: 0, fontSize: 10.5, color: "#5f6f92" }}>ทีมงาน / ระดับ</p>
                  <p style={{ margin: "5px 0 0", fontSize: 13, color: "#cdd8f0" }}>{[m.team, m.level].filter(Boolean).join(" · ")}</p>
                </div>
              )}
            </div>

            {/* Devices */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "#dfe8ff" }}>อุปกรณ์ที่ถือครอง</h4>
              <span style={{ padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600, background: "rgba(60,120,255,.1)", border: "1px solid rgba(60,120,255,.25)", color: "#9fc0ff" }}>{m.deviceCount} รายการ</span>
            </div>
            {kind === "user" && m.assets.length === 0 ? (
              <div style={{ padding: 16, textAlign: "center", background: "#0d1526", border: "1px dashed rgba(255,255,255,.08)", borderRadius: 13, marginBottom: 24, fontSize: 12.5, color: "#6b7ea6" }}>
                {m.deviceCount > 0 ? "ดูรายการอุปกรณ์ได้ที่แท็บ “พนักงาน”" : "ไม่มีอุปกรณ์ที่ถือครอง"}
              </div>
            ) : m.assets.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 9, marginBottom: 24 }}>
                {m.assets.map((a) => (
                  <div key={a.tag} style={{ display: "flex", alignItems: "center", gap: 12, ...CARD }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 38, height: 38, flex: "none", borderRadius: 10, background: "rgba(60,120,255,.08)", border: "1px solid rgba(60,120,255,.18)" }}>
                      <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.7}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M2 20h20" /></svg>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#dfe8ff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.model}</p>
                      <p style={{ margin: "3px 0 0", fontSize: 11, color: "#6b7ea6" }}>{a.type} · SN {a.serial}</p>
                    </div>
                    <span style={{ font: "600 10.5px var(--font-plex-mono),monospace", color: "#9fc0ff", flex: "none" }}>{a.tag}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirm(`ยกเลิกการถือครอง "${a.model}" (${a.tag})?\nอุปกรณ์จะกลายเป็นสถานะ "สำรอง" และไม่มีเจ้าของ`)) return;
                        startTx(async () => {
                          const res = await returnAsset({ assetId: a.id, revalidatePaths: ["/settings"] });
                          if (res.ok) {
                            toast.success(`ยกเลิกถือครอง ${a.tag} แล้ว (เป็นสำรอง)`);
                            router.refresh();
                          } else {
                            toast.error(res.error ?? "ยกเลิกไม่สำเร็จ");
                          }
                        });
                      }}
                      disabled={isPending}
                      title="คืนอุปกรณ์เข้าคลัง (สำรอง)"
                      style={{ flex: "none", padding: "5px 9px", background: "rgba(239,68,68,.08)", border: "1px solid rgba(239,68,68,.28)", borderRadius: 9, color: "#f0a8a8", fontFamily: "inherit", fontSize: 10.5, fontWeight: 600, cursor: isPending ? "default" : "pointer", opacity: isPending ? .5 : 1 }}
                    >
                      ยกเลิกถือครอง
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: 16, textAlign: "center", background: "#0d1526", border: "1px dashed rgba(255,255,255,.08)", borderRadius: 13, marginBottom: 24, fontSize: 12.5, color: "#6b7ea6" }}>ไม่มีอุปกรณ์ที่ถือครอง</div>
            )}

            {/* History (employee) */}
            {kind === "employee" && (
              <>
                <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600, color: "#dfe8ff" }}>ประวัติเบิก-จ่าย</h4>
                <div style={{ display: "flex", flexDirection: "column", marginBottom: 26 }}>
                  {history == null ? <p style={{ fontSize: 12, color: "#5f6f92" }}>กำลังโหลด...</p>
                    : history.length === 0 ? <p style={{ fontSize: 12, color: "#5f6f92" }}>ยังไม่มีประวัติ</p>
                    : history.map((h, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "11px 0", borderBottom: "1px solid rgba(255,255,255,.05)" }}>
                      <span style={{ marginTop: 2, padding: "2px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 600, background: "rgba(60,120,255,.14)", color: "#9fc0ff", flex: "none" }}>{h.action}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 12.5, color: "#b8c6e6" }}>{h.item}</p>
                        {h.date && <p style={{ margin: "3px 0 0", fontSize: 11, color: "#5f6f92" }}>{h.date}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* User controls */}
            {kind === "user" && (
              <div style={{ marginBottom: 24 }}>
                <button onClick={() => setPwOpen((v) => !v)} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 11, background: "rgba(60,120,255,.08)", border: "1px solid rgba(60,120,255,.25)", borderRadius: 12, color: "#9fc0ff", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                  <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.9}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                  รีเซ็ตรหัสผ่าน
                </button>
                {pwOpen && (
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <input value={pw} onChange={(e) => setPw(e.target.value)} placeholder="รหัสผ่านใหม่ (≥8)" style={{ ...FIELD, flex: 1 }} />
                    <button onClick={resetPw} disabled={pw.length < 8} style={{ padding: "0 16px", background: ACCENT, border: "none", borderRadius: 11, color: "#04102a", fontWeight: 600, fontSize: 12.5, cursor: pw.length < 8 ? "not-allowed" : "pointer", opacity: pw.length < 8 ? 0.5 : 1 }}>ตั้ง</button>
                  </div>
                )}
              </div>
            )}

            {/* Employee → grant user access */}
            {kind === "employee" && (
              <div style={{ marginBottom: 12 }}>
                <button onClick={() => setGrantOpen((v) => !v)} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 11, background: "rgba(60,120,255,.08)", border: "1px solid rgba(60,120,255,.25)", borderRadius: 12, color: "#9fc0ff", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                  <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.9}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg>
                  ให้สิทธิ์ผู้ใช้งาน (สร้างบัญชีล็อกอิน)
                </button>
                {grantOpen && (
                  <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                    {!m.email && <p style={{ margin: 0, fontSize: 11, color: "#e0b13a" }}>พนักงานคนนี้ยังไม่มีอีเมล — เพิ่มอีเมลก่อน (แก้ไขข้อมูล)</p>}
                    <div style={{ display: "flex", gap: 8 }}>
                      <input type="password" autoComplete="new-password" value={grantPw} onChange={(e) => setGrantPw(e.target.value)} placeholder="รหัสผ่านเริ่มต้น (≥8)" style={{ ...FIELD, flex: 1 }} />
                      <select aria-label="สิทธิ์การใช้งาน" value={grantRole} onChange={(e) => setGrantRole(e.target.value as UserRole)} style={{ ...FIELD, width: 120 }}>
                        {(["staff", "admin", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                      <button onClick={doGrant} disabled={grantPw.length < 8 || !m.email} style={{ padding: "0 16px", background: ACCENT, border: "none", borderRadius: 11, color: "#04102a", fontWeight: 600, fontSize: 12.5, cursor: grantPw.length < 8 || !m.email ? "not-allowed" : "pointer", opacity: grantPw.length < 8 || !m.email ? 0.5 : 1 }}>ให้สิทธิ์</button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {onMerge && (
              <button onClick={onMerge} style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 11, marginBottom: 12, background: "rgba(120,90,200,.1)", border: "1px solid rgba(150,120,230,.3)", borderRadius: 12, color: "#c4b5fd", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#c4b5fd" strokeWidth={1.9}><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3M12 8v8M8 12h8" /></svg>
                รวมโปรไฟล์ซ้ำ (ย้ายอุปกรณ์ไปคนเดียว)
              </button>
            )}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={onEnterEdit} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 12, background: "rgba(60,120,255,.1)", border: "1px solid rgba(60,120,255,.3)", borderRadius: 12, color: "#9fc0ff", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.9}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
                แก้ไขข้อมูล
              </button>
              <button onClick={onRemove} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "12px 16px", background: "rgba(40,10,10,.5)", border: "1px solid rgba(239,68,68,.4)", borderRadius: 12, color: "#f87171", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth={1.9}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M10 11v6M14 11v6" /></svg>
                ลบ
              </button>
            </div>
          </>
        ) : (
          <>
            <h4 style={{ margin: "0 0 18px", fontSize: 15, fontWeight: 700, color: "#eef3ff" }}>แก้ไขข้อมูล</h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
              {kind === "employee" ? (
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
                  <div><label style={LBL}>ชื่อ-สกุล</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={FIELD} /></div>
                  <div><label style={LBL}>ชื่อเล่น</label><input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="เช่น นัท" style={FIELD} /></div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div><label style={LBL}>ชื่อจริง</label><input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} style={FIELD} /></div>
                  <div><label style={LBL}>นามสกุล</label><input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} style={FIELD} /></div>
                </div>
              )}
              <div><label style={LBL}>ตำแหน่งงาน</label><input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} style={FIELD} /></div>
              {kind === "employee" ? (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div><label style={LBL}>รหัสพนักงาน</label><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="เว้นว่าง = ออกอัตโนมัติ" style={{ ...FIELD, fontFamily: "var(--font-plex-mono),monospace" }} /></div>
                    <div><label style={LBL}>แผนก</label>
                      <select aria-label="แผนก" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })} style={FIELD}>
                        <option value="">— เลือกแผนก —</option>
                        {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div><label style={LBL}>อีเมล</label><input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} style={FIELD} /></div>
                    <div><label style={LBL}>เบอร์โทร</label><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} style={FIELD} /></div>
                  </div>
                  <div><label style={LBL}>Microsoft 365 License</label>
                    <select aria-label="Microsoft 365 License" value={f.m365Plan} onChange={(e) => setF({ ...f, m365Plan: e.target.value })} style={FIELD}>
                      <option value="">— ยังไม่ระบุ —</option>
                      <option value="none">ไม่มี M365 (ยืนยันแล้ว)</option>
                      <option value="basic">Microsoft 365 Basic</option>
                      <option value="standard">Microsoft 365 Standard</option>
                    </select>
                    <p style={{ margin: "4px 0 0", fontSize: 11, color: "#5f6f92" }}>“ยังไม่ระบุ” = ยังไม่ได้ตรวจ · “ไม่มี (ยืนยันแล้ว)” = ตรวจแล้วว่าไม่มี — Basic/Standard จะไปนับ seat ในหน้า Software License อัตโนมัติ</p>
                  </div>
                </>
              ) : (
                <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div><label style={LBL}>รหัสพนักงาน</label><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} style={FIELD} placeholder="EMP-00000" /></div>
                  <div><label style={LBL}>เบอร์โทร</label><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} style={FIELD} /></div>
                </div>
                <div><label style={LBL}>สิทธิ์</label>
                  <select aria-label="สิทธิ์" value={f.userRole} onChange={(e) => setF({ ...f, userRole: e.target.value as UserRole })} style={FIELD}>
                    {(["admin", "staff", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                </div>
                <p style={{ margin: 0, fontSize: 11, color: "#5f6f92" }}>รหัสพนักงานจะบันทึกไปที่ทะเบียนพนักงานที่ผูกกับผู้ใช้นี้</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div><label style={LBL}>ทีมงาน</label><input value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })} placeholder="เช่น ทีม Service Desk" style={FIELD} /></div>
                  <div><label style={LBL}>ระดับ</label><input value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} placeholder="เช่น L1" style={FIELD} /></div>
                </div>
                <p style={{ margin: 0, fontSize: 11, color: "#5f6f92" }}>ใช้แสดงในหน้ามอบหมายงาน/กระดานมอบหมายงาน — พิมพ์เองได้อิสระ</p>
                </>
              )}
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button onClick={save} disabled={saving} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 12, background: ACCENT, border: "none", borderRadius: 12, color: "#04102a", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", boxShadow: "0 8px 20px -8px rgba(60,120,255,.6)" }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#04102a" strokeWidth={2.2}><path d="M20 6 9 17l-5-5" /></svg>
                {saving ? "กำลังบันทึก..." : "บันทึก"}
              </button>
              <button onClick={onCancelEdit} style={{ padding: "12px 18px", background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, color: "#b8c6e6", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>ยกเลิก</button>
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
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(4,8,20,.7)", backdropFilter: "blur(3px)", zIndex: 80, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, animation: "fadeIn .18s ease" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 460, maxWidth: "100%", maxHeight: "90vh", overflowY: "auto", overscrollBehavior: "contain", background: "#101a2e", border: "1px solid rgba(150,120,230,.28)", borderRadius: 20, boxShadow: "0 30px 80px -20px rgba(0,0,0,.9)", padding: 26, animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
        <h3 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 700, color: "#eef3ff" }}>รวมโปรไฟล์ซ้ำ</h3>
        <p style={{ margin: "0 0 16px", fontSize: 12.5, lineHeight: 1.6, color: "#9fb2d8" }}>
          รวม <b style={{ color: "#c4b5fd" }}>{from.name}</b>{from.code ? <span style={{ font: "600 11px var(--font-plex-mono),monospace", color: "#8f80c0" }}> ({from.code})</span> : null} — ถือครอง <b style={{ color: "#eef3ff" }}>{from.deviceCount} อุปกรณ์</b> — เข้ากับอีกโปรไฟล์ อุปกรณ์และประวัติทั้งหมดจะย้ายไปคนปลายทาง แล้ว<b style={{ color: "#f87171" }}>ลบโปรไฟล์นี้ถาวร</b>
        </p>

        <label style={LBL}>เลือกโปรไฟล์ปลายทาง (คนที่จะเก็บไว้)</label>
        <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "0 12px", height: 40, background: "#0d1526", border: "1px solid rgba(150,120,230,.2)", borderRadius: 11, marginBottom: 10 }}>
          <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#8f86c0" strokeWidth={1.9}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / รหัส / อีเมล..." style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#e3ecff", fontFamily: "inherit", fontSize: 13, minWidth: 0 }} />
        </div>
        <div style={{ maxHeight: 240, overflowY: "auto", overscrollBehavior: "contain", display: "flex", flexDirection: "column", gap: 6, marginBottom: 20 }}>
          {targets.length === 0 && <p style={{ fontSize: 12, color: "#5f6f92", textAlign: "center", padding: 14 }}>ไม่พบโปรไฟล์อื่น</p>}
          {targets.map((p) => {
            const sel = p.id === toId;
            return (
              <button key={p.id} onClick={() => setToId(p.id)} style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 12px", textAlign: "left", background: sel ? "rgba(120,90,200,.14)" : "#0d1526", border: `1px solid ${sel ? "rgba(150,120,230,.5)" : "rgba(255,255,255,.06)"}`, borderRadius: 12, cursor: "pointer", fontFamily: "inherit" }}>
                <div style={{ position: "relative", width: 38, height: 38, flex: "none", borderRadius: 10, overflow: "hidden", background: "#16203a" }}><Photo photo={p.photoUrl} name={p.name} fit="cover" /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#dfe8ff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</p>
                  <p style={{ margin: "2px 0 0", fontSize: 11, color: "#6b7ea6" }}>{[p.code, p.dept || p.email].filter(Boolean).join(" · ") || "—"} · ถือครอง {p.deviceCount}</p>
                </div>
                {sel && <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#c4b5fd" strokeWidth={2.2}><path d="M20 6 9 17l-5-5" /></svg>}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={onClose} disabled={saving} style={{ flex: 1, padding: 12, background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, color: "#b8c6e6", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>ยกเลิก</button>
          <button onClick={submit} disabled={saving || toId == null} style={{ flex: 1, padding: 12, background: toId == null ? "rgba(150,120,230,.3)" : "#8b5cf6", border: "none", borderRadius: 12, color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: toId == null ? "not-allowed" : "pointer", opacity: toId == null ? 0.6 : 1 }}>{saving ? "กำลังรวม..." : "ยืนยันรวมโปรไฟล์"}</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------- Add dialog --------------------------- */
function AddDialog({ kind, departments, onClose, onDone }: { kind: "employee" | "user"; departments: Dept[]; onClose: () => void; onDone: () => void }) {
  const [, startTx] = useTransition();
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({ name: "", nickname: "", firstName: "", lastName: "", code: "", email: "", phone: "", jobTitle: "", departmentId: "", password: "", role: "staff" as UserRole, m365Plan: "" });
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);

  // ปิดด้วย ESC (คลิกนอกกรอบไม่ปิด — กันข้อมูลหาย)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const valid = kind === "employee" ? f.name.trim() : (f.email.trim() && f.password.length >= 8);

  const submit = () => {
    setSaving(true);
    startTx(async () => {
      const r = kind === "employee"
        ? await createEmployee({ fullName: f.name.trim(), employeeCode: f.code || null, email: f.email || null, phone: f.phone || null, jobTitle: f.jobTitle || null, departmentId: f.departmentId ? Number(f.departmentId) : null, nickname: f.nickname.trim() || null, m365Plan: f.m365Plan || null })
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
    <div style={{ position: "fixed", inset: 0, background: "rgba(4,8,20,.7)", backdropFilter: "blur(3px)", zIndex: 70, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, animation: "fadeIn .18s ease" }}>
      {/* ไม่ปิดเมื่อคลิกนอกกรอบ — กันข้อมูลที่กรอกหาย (ปิดได้ด้วยปุ่มยกเลิก/ESC) */}
      <div style={{ width: 440, maxWidth: "100%", maxHeight: "90vh", overflowY: "auto", overscrollBehavior: "contain", background: "#101a2e", border: "1px solid rgba(60,120,255,.22)", borderRadius: 20, boxShadow: "0 30px 80px -20px rgba(0,0,0,.9)", padding: 26, animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
        <h3 style={{ margin: "0 0 18px", fontSize: 18, fontWeight: 700, color: "#eef3ff" }}>{kind === "employee" ? "เพิ่มพนักงานใหม่" : "เพิ่มผู้ใช้ใหม่"}</h3>

        {/* photo picker */}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          <input ref={photoRef} type="file" accept="image/*" style={{ display: "none" }}
            onChange={(e) => { const file = e.target.files?.[0]; if (file) setCropFile(file); if (photoRef.current) photoRef.current.value = ""; }} />
          {cropFile && <CropDialog file={cropFile} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); setPhotoFile(f); setPhotoPreview(URL.createObjectURL(f)); }} />}
          <button type="button" onClick={() => photoRef.current?.click()} style={{ position: "relative", width: 96, height: 96, borderRadius: 24, border: `1px dashed ${ACCENT}`, background: "rgba(60,120,255,.06)", cursor: "pointer", overflow: "hidden", padding: 0 }}>
            {photoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoPreview} alt="preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <span style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 5, width: "100%", height: "100%", color: "#9fc0ff" }}>
                <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#9fc0ff" strokeWidth={1.8}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>
                <span style={{ fontSize: 10 }}>แนบรูป</span>
              </span>
            )}
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
          {kind === "employee" ? (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
                <div><label style={LBL}>ชื่อ-สกุล *</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={FIELD} placeholder="เช่น รัชชานนท์ เสือสิงห์" /></div>
                <div><label style={LBL}>ชื่อเล่น</label><input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} style={FIELD} placeholder="นัท" /></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label style={LBL}>รหัสพนักงาน</label><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} style={FIELD} /></div>
                <div><label style={LBL}>เบอร์โทร</label><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} style={FIELD} /></div>
              </div>
              <div><label style={LBL}>อีเมล</label><input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} style={FIELD} /></div>
              <div><label style={LBL}>ตำแหน่งงาน</label><input value={f.jobTitle} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} style={FIELD} /></div>
              <div><label style={LBL}>แผนก</label>
                <select aria-label="แผนก" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })} style={FIELD}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div><label style={LBL}>Microsoft 365 License</label>
                <select aria-label="Microsoft 365 License" value={f.m365Plan} onChange={(e) => setF({ ...f, m365Plan: e.target.value })} style={FIELD}>
                  <option value="">— ยังไม่ระบุ —</option>
                  <option value="none">ไม่มี M365 (ยืนยันแล้ว)</option>
                  <option value="basic">Microsoft 365 Basic</option>
                  <option value="standard">Microsoft 365 Standard</option>
                </select>
                <p style={{ margin: "4px 0 0", fontSize: 11, color: "#5f6f92" }}>ปล่อยเป็น “ยังไม่ระบุ” ได้ถ้ายังไม่รู้ — กลับมาตั้งทีหลังได้</p>
              </div>
            </>
          ) : (
            <>
              <div><label style={LBL}>อีเมล *</label><input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} style={FIELD} placeholder="name@semed.co.th" /></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label style={LBL}>ชื่อจริง</label><input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} style={FIELD} /></div>
                <div><label style={LBL}>นามสกุล</label><input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} style={FIELD} /></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label style={LBL}>ตำแหน่งงาน</label><input value={f.jobTitle} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} style={FIELD} /></div>
                <div><label style={LBL}>เบอร์โทร</label><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} style={FIELD} /></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label style={LBL}>รหัสผ่านเริ่มต้น * (≥8)</label><input type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} style={FIELD} /></div>
                <div><label style={LBL}>สิทธิ์</label>
                  <select aria-label="สิทธิ์" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as UserRole })} style={FIELD}>
                    {(["staff", "admin", "viewer"] as UserRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}
          {kind === "employee" && <p style={{ margin: 0, fontSize: 11, color: "#5f6f92" }}>แผนก: ปล่อยว่างได้ ไปเพิ่ม/แก้ไขภายหลังในหน้า ตั้งค่า → แผนก</p>}
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 12, background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, color: "#b8c6e6", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>ยกเลิก</button>
          <button onClick={submit} disabled={!valid || saving} style={{ flex: 1, padding: 12, background: ACCENT, border: "none", borderRadius: 12, color: "#04102a", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: !valid || saving ? "not-allowed" : "pointer", opacity: !valid || saving ? 0.5 : 1 }}>{saving ? "กำลังบันทึก..." : "เพิ่ม"}</button>
        </div>
      </div>
    </div>
  );
}

const KEYFRAMES = `
@keyframes pulseDot{0%{box-shadow:0 0 0 0 rgba(60,120,255,.5)}70%{box-shadow:0 0 0 5px rgba(60,120,255,0)}100%{box-shadow:0 0 0 0 rgba(60,120,255,0)}}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes drawerIn{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes popIn{from{transform:scale(.94);opacity:0}to{transform:scale(1);opacity:1}}
.empcard{transition:transform .22s cubic-bezier(.2,.7,.3,1),box-shadow .22s,border-color .22s}
.empcard:hover{transform:translateY(-4px) scale(1.01);box-shadow:0 20px 48px -20px rgba(0,0,0,.8),0 0 0 1px var(--accent,#3c78ff) inset,0 0 18px -8px rgba(120,110,235,.32),0 0 40px -16px rgba(150,90,210,.16);border-color:rgba(150,150,255,.45)}
.empcard:focus-visible{outline:2px solid #6ea0ff;outline-offset:2px}
.drawer-scroll::-webkit-scrollbar{width:8px}.drawer-scroll::-webkit-scrollbar-thumb{background:rgba(60,120,255,.25);border-radius:4px}
`;
