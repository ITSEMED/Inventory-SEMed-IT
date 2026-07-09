"use client";

/**
 * EmployeeDirectory — หน้ารายชื่อพนักงาน (โทน SEMed IT: dark + green)
 * ------------------------------------------------------------------
 * วิธีใช้ (Next.js App Router):
 *   1) วางไฟล์นี้ไว้เช่น  components/EmployeeDirectory.tsx
 *   2) เพิ่มฟอนต์ใน app/layout.tsx (แนะนำ IBM Plex Sans Thai):
 *        import { IBM_Plex_Sans_Thai } from "next/font/google";
 *        const thai = IBM_Plex_Sans_Thai({ subsets: ["thai","latin"], weight: ["400","500","600","700"] });
 *        <body className={thai.className}> ... </body>
 *   3) ใช้งานในหน้า:
 *        import EmployeeDirectory from "@/components/EmployeeDirectory";
 *        export default function Page() { return <EmployeeDirectory />; }
 *
 * ส่งข้อมูลจริงเข้ามาได้ผ่าน prop `initialEmployees` (ดู type Employee ด้านล่าง)
 * ใส่รูปพนักงานที่ฟิลด์ `photo` (URL หรือ path ใน /public)
 */

import React, { useMemo, useRef, useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast as notify } from "sonner";
import { createEmployee, updateEmployee, deleteEmployee, getEmployeeHistory } from "@/lib/actions/masterdata";
import { uploadEmployeePhoto } from "@/lib/actions/media";

/* ----------------------------- Types ----------------------------- */
export type EmpStatus = "on" | "off";
export type EmpPerm = "ผู้ดูแล" | "ผู้ใช้งาน";

export interface Asset {
  type: string;
  model: string;
  tag: string;
  serial: string;
}
export interface HistoryItem {
  action: string;
  item: string;
  date: string;
}
export interface Employee {
  id: number;              // employee.id จริง (ฐานข้อมูล)
  empId: string;
  name: string;
  role: string;
  dept: string;
  departmentId?: number | null;
  email: string;
  phone: string;
  perm: EmpPerm;
  status: EmpStatus;
  deviceCount: number;
  photo?: string;
  assets?: Asset[];
  history?: HistoryItem[];
}

interface Props {
  initialEmployees?: Employee[];
  departments?: { id: number; name: string }[];
  accent?: string;
  minCardWidth?: number;
  showContact?: boolean;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "");
}

/* --------------------------- Icons -------------------------------- */
const Verified = ({ size = 17 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flex: "none" }}>
    <path d="M12 2l2.4 1.8 3 .1 1 2.8 2.4 1.7-.9 2.9.9 2.9-2.4 1.7-1 2.8-3 .1L12 22l-2.4-1.8-3-.1-1-2.8L3.2 15.6l.9-2.9-.9-2.9 2.4-1.7 1-2.8 3-.1L12 2z" fill="#23c552" />
    <path d="M8.5 12.2l2.3 2.3 4.7-4.7" stroke="#04140a" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Ic = ({ d, s = "#7bb691", w = 14, sw = 1.8 }: { d: string; s?: string; w?: number; sw?: number }) => (
  <svg width={w} height={w} viewBox="0 0 24 24" fill="none" stroke={s} strokeWidth={sw} style={{ flex: "none" }}>
    <path d={d} />
  </svg>
);

/* --------------------------- Component ---------------------------- */
export default function EmployeeDirectory({
  initialEmployees = [],
  departments = [],
  accent = "#23c552",
  minCardWidth = 290,
  showContact = true,
}: Props) {
  const router = useRouter();
  const [, startTx] = useTransition();
  const DEPTS = useMemo(() => departments.map((d) => d.name), [departments]);
  const deptIdByName = useMemo(() => new Map(departments.map((d) => [d.name, d.id])), [departments]);
  const employees = initialEmployees;
  const [edits, setEdits] = useState<Record<string, Partial<Employee>>>({});
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("ทั้งหมด");
  const [status, setStatus] = useState<"all" | "on" | "off">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<Partial<Employee> | null>(null);
  const [pending, setPending] = useState<{ id: string; name: string; dv: number; dbId: number } | null>(null);
  const [toast, setToast] = useState<{ id: string; name: string; dbId: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applied = useMemo(
    () => employees.map((m) => ({ ...m, ...edits[m.empId] })),
    [employees, edits]
  );
  const base = useMemo(() => applied.filter((m) => !removed[m.empId]), [applied, removed]);
  const total = base.length;
  const online = base.filter((m) => m.status === "on").length;

  const q = query.trim().toLowerCase();
  const team = base
    .filter((m) => dept === "ทั้งหมด" || m.dept === dept)
    .filter((m) => status === "all" || m.status === status)
    .filter((m) => !q || [m.name, m.empId, m.role, m.dept, m.email].some((f) => f.toLowerCase().includes(q)));

  const filtering = q !== "" || dept !== "ทั้งหมด" || status !== "all";

  /* actions */
  // ลบแบบมี undo-window: ซ่อนทันที, ลบจริงบนเซิร์ฟเวอร์เมื่อครบ 6 วิ (เลิกทำ = ยกเลิกลบจริง)
  const doRemove = (empId: string, name: string, dbId: number) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setRemoved((r) => ({ ...r, [empId]: true }));
    setToast({ id: empId, name, dbId });
    setOpenId(null);
    setEditMode(false);
    setDraft(null);
    setPending(null);
    toastTimer.current = setTimeout(() => {
      setToast(null);
      startTx(async () => {
        const r = await deleteEmployee(dbId);
        if (!r.ok) { setRemoved((s) => { const n = { ...s }; delete n[empId]; return n; }); notify.error(r.error ?? "ลบไม่สำเร็จ"); }
        else { notify.success("ลบพนักงานแล้ว"); router.refresh(); }
      });
    }, 6000);
  };
  const requestRemove = (m: Employee) => {
    if (m.deviceCount > 0) setPending({ id: m.empId, name: m.name, dv: m.deviceCount, dbId: m.id });
    else doRemove(m.empId, m.name, m.id);
  };
  const undo = () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setRemoved((r) => { const n = { ...r }; if (toast) delete n[toast.id]; return n; });
    setToast(null); // ยกเลิกก่อนลบจริง → ไม่ยิง deleteEmployee
  };
  const addEmployee = () => {
    const name = window.prompt("ชื่อ-นามสกุลพนักงานใหม่");
    if (!name?.trim()) return;
    startTx(async () => {
      const r = await createEmployee({ fullName: name.trim() });
      if (r.ok) { notify.success("เพิ่มพนักงานแล้ว — กด “ดูโปรไฟล์เต็ม” เพื่อแก้ไขรายละเอียด"); router.refresh(); }
      else notify.error(r.error ?? "เพิ่มไม่สำเร็จ");
    });
  };
  const uploadPhotoFor = (empId: number, file: File) => {
    const fd = new FormData(); fd.append("file", file);
    startTx(async () => { const r = await uploadEmployeePhoto(empId, fd); if (!r.ok) notify.error(r.error ?? "อัปโหลดไม่สำเร็จ"); else { notify.success("อัปโหลดรูปแล้ว"); router.refresh(); } });
  };
  const openProfile = (m: Employee) => { setOpenId(m.empId); setEditMode(false); setDraft(null); };
  const closeProfile = () => { setOpenId(null); setEditMode(false); setDraft(null); };
  const startEdit = (m: Employee) => {
    setOpenId(m.empId);
    setEditMode(true);
    setDraft({ name: m.name, role: m.role, dept: m.dept, email: m.email, phone: m.phone, perm: m.perm, status: m.status });
  };
  const saveEdit = () => {
    if (!openId || !draft) return;
    const emp = employees.find((e) => e.empId === openId);
    const d = draft;
    setEdits((e) => ({ ...e, [openId]: { ...e[openId], ...d } })); // optimistic
    setEditMode(false);
    setDraft(null);
    if (emp) startTx(async () => {
      const r = await updateEmployee({
        id: emp.id,
        fullName: d.name ?? emp.name,
        email: d.email ?? emp.email,
        departmentId: d.dept ? (deptIdByName.get(d.dept) ?? null) : emp.departmentId ?? null,
        phone: d.phone ?? emp.phone,
        jobTitle: d.role ?? emp.role,
        isActive: (d.status ?? emp.status) === "on",
      });
      if (!r.ok) notify.error(r.error ?? "บันทึกไม่สำเร็จ"); else { notify.success("บันทึกแล้ว"); router.refresh(); }
    });
  };
  const cancelEdit = () => { setEditMode(false); setDraft(null); };
  const setF = (k: keyof Employee, v: string) => setDraft((d) => ({ ...(d ?? {}), [k]: v }));

  const openMember = openId ? base.find((m) => m.empId === openId) ?? null : null;

  /* status style */
  const st = (s: EmpStatus) =>
    s === "on"
      ? { label: "กำลังทำงาน", dot: "#23c552", text: "#8fe6a9", border: "rgba(35,197,82,.35)", anim: true }
      : { label: "ออฟไลน์", dot: "#6b7d72", text: "#9bb0a4", border: "rgba(255,255,255,.1)", anim: false };

  return (
    <div style={{ minHeight: "100vh", background: "#050a07", color: "#eaf2ec", fontFamily: "'IBM Plex Sans Thai', system-ui, sans-serif", backgroundImage: "linear-gradient(rgba(35,197,82,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(35,197,82,.04) 1px,transparent 1px)", backgroundSize: "40px 40px" }}>
      <style>{KEYFRAMES}</style>

      <div style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 40px 90px" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, flexWrap: "wrap", marginBottom: 22 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, color: "#f0f6f2", letterSpacing: "-.01em" }}>รายชื่อพนักงาน</h1>
            <p style={{ margin: "7px 0 0", fontSize: 13.5, color: "#89a094" }}>
              พนักงานทั้งหมด <span style={{ color: "#c3d4c9", fontWeight: 600 }}>{total}</span> คน ·{" "}
              <span style={{ color: "#8fe6a9", fontWeight: 600 }}>{online}</span> คนกำลังทำงาน
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "0 14px", height: 42, background: "#0e1712", border: "1px solid rgba(35,197,82,.16)", borderRadius: 12, width: 280 }}>
              <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#5f9c76" strokeWidth={1.9}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อ, รหัส, แผนก, อีเมล..." style={{ flex: 1, background: "none", border: "none", outline: "none", color: "#eaf2ec", fontFamily: "inherit", fontSize: 13, minWidth: 0 }} />
            </div>
            <button onClick={addEmployee} style={{ display: "flex", alignItems: "center", gap: 8, height: 42, padding: "0 18px", background: accent, border: "none", borderRadius: 12, color: "#04140a", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", boxShadow: "0 10px 24px -10px rgba(35,197,82,.6)", whiteSpace: "nowrap" }}>
              <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#04140a" strokeWidth={2.2}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg>
              เพิ่มผู้ใช้
            </button>
          </div>
        </div>

        {/* Filters */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {["ทั้งหมด", ...DEPTS].map((name) => {
              const active = dept === name;
              return (
                <button key={name} onClick={() => setDept(name)} style={{ padding: "8px 15px", borderRadius: 10, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${active ? accent : "rgba(255,255,255,.08)"}`, background: active ? accent : "#0c1610", color: active ? "#04140a" : "#a7bcae" }}>{name}</button>
              );
            })}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5, padding: 4, background: "#0c1610", border: "1px solid rgba(255,255,255,.06)", borderRadius: 11 }}>
            {([["all", "ทั้งหมด"], ["on", "กำลังทำงาน"], ["off", "ออฟไลน์"]] as const).map(([k, label]) => {
              const active = status === k;
              return (
                <button key={k} onClick={() => setStatus(k)} style={{ padding: "7px 13px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: "none", cursor: "pointer", fontFamily: "inherit", background: active ? accent : "transparent", color: active ? "#04140a" : "#a7bcae" }}>{label}</button>
              );
            })}
          </div>
        </div>
        <p style={{ margin: "0 0 22px", fontSize: 12, color: "#6f8478" }}>แสดง <span style={{ color: "#a7bcae", fontWeight: 600 }}>{team.length}</span> จาก <span style={{ color: "#a7bcae", fontWeight: 600 }}>{total}</span> คน</p>

        {/* Grid / Empty */}
        {team.length > 0 ? (
          <div style={{ display: "grid", gap: 22, gridTemplateColumns: `repeat(auto-fill,minmax(${minCardWidth}px,1fr))` }}>
            {team.map((m) => {
              const s = st(m.status);
              const hasDv = m.deviceCount > 0;
              return (
                <div key={m.empId} className="empcard" style={{ position: "relative", height: 472, background: "#0e1712", border: "1px solid rgba(255,255,255,.06)", borderRadius: 22, overflow: "hidden", boxShadow: "0 20px 46px -28px rgba(0,0,0,.8)", ["--accent" as any]: accent }}>
                  <Photo photo={m.photo} name={m.name} fit="cover" />
                  <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(to bottom,transparent 26%,rgba(14,23,18,.4) 50%,rgba(14,23,18,.9) 74%,#0e1712 96%)" }} />
                  <div style={{ position: "absolute", top: 12, left: 12, display: "flex", alignItems: "center", gap: 6, padding: "5px 10px 5px 8px", background: "rgba(6,14,9,.62)", backdropFilter: "blur(8px)", border: `1px solid ${s.border}`, borderRadius: 999, pointerEvents: "none" }}>
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot, animation: s.anim ? "pulseDot 2s infinite" : undefined }} />
                    <span style={{ fontSize: 10, fontWeight: 600, color: s.text }}>{s.label}</span>
                  </div>
                  <div style={{ position: "absolute", top: 12, right: 12, padding: "5px 9px", background: "rgba(6,14,9,.62)", backdropFilter: "blur(8px)", border: "1px solid rgba(255,255,255,.08)", borderRadius: 999, font: "600 10px 'IBM Plex Mono',monospace", color: "#cdddd3", pointerEvents: "none" }}>{m.empId}</div>

                  <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "0 18px 18px", pointerEvents: "none" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: "#f4faf6", textShadow: "0 1px 12px rgba(0,0,0,.5)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.name}</h3>
                      <Verified />
                    </div>
                    <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#a7bcae", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.role} · {m.dept}</p>

                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 10, padding: "4px 10px", background: "rgba(6,14,9,.5)", backdropFilter: "blur(6px)", border: `1px solid ${hasDv ? "rgba(35,197,82,.22)" : "rgba(255,255,255,.08)"}`, borderRadius: 999 }}>
                      <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={hasDv ? "#8fe6a9" : "#7d9285"} strokeWidth={1.8}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M2 20h20" /></svg>
                      <span style={{ fontSize: 11, fontWeight: 600, color: hasDv ? "#8fe6a9" : "#7d9285" }}>{hasDv ? `ถือครอง ${m.deviceCount} อุปกรณ์` : "ไม่มีอุปกรณ์"}</span>
                    </div>

                    {showContact && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                          <Ic d="M3 5h18v14H3zM3 7l9 6 9-6" />
                          <span style={{ fontSize: 12, color: "#cbdcd1", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.email}</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                          <Ic d="M4 5c0 9 6 15 15 15l1.5-3.5-4-2-2 2c-2-1-4-3-5-5l2-2-2-4L4 5z" />
                          <span style={{ fontSize: 12, color: "#cbdcd1" }}>{m.phone}</span>
                        </div>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 9, marginTop: 16, pointerEvents: "auto" }}>
                      <button onClick={() => openProfile(m)} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 11, background: accent, border: "none", borderRadius: 12, color: "#04140a", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", boxShadow: "0 8px 20px -8px rgba(0,0,0,.6)" }}>
                        <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#04140a" strokeWidth={2}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></svg>
                        ดูโปรไฟล์เต็ม
                      </button>
                      <button title="แก้ไข" onClick={() => startEdit(m)} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 44, padding: 11, background: "rgba(6,14,9,.55)", backdropFilter: "blur(6px)", border: "1px solid rgba(35,197,82,.3)", borderRadius: 12, cursor: "pointer" }}>
                        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#8fe6a9" strokeWidth={1.9}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
                      </button>
                      <button title="ลบพนักงาน (ลาออก)" onClick={() => requestRemove(m)} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 44, padding: 11, background: "rgba(40,10,10,.55)", backdropFilter: "blur(6px)", border: "1px solid rgba(239,68,68,.4)", borderRadius: 12, cursor: "pointer" }}>
                        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth={1.9}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M10 11v6M14 11v6" /></svg>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "70px 20px", background: "#0b130e", border: "1px dashed rgba(35,197,82,.2)", borderRadius: 22 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 18, background: "rgba(35,197,82,.08)", border: "1px solid rgba(35,197,82,.2)", marginBottom: 18 }}>
              <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#5f9c76" strokeWidth={1.7}><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-3.3 3-6 7-6s7 2.7 7 6" /><path d="M17 8h5M19.5 5.5v5" /></svg>
            </div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: "#e6efe9" }}>{total > 0 && filtering ? "ไม่พบพนักงานที่ตรงกับเงื่อนไข" : "ยังไม่มีพนักงานในระบบ"}</h3>
            <p style={{ margin: "8px 0 20px", fontSize: 13, color: "#89a094", maxWidth: 340 }}>{total > 0 && filtering ? "ลองล้างตัวกรองหรือแก้คำค้นหา แล้วดูอีกครั้ง" : "เริ่มต้นด้วยการเพิ่มพนักงานคนแรกเข้าสู่ระบบ"}</p>
            <button onClick={() => { if (filtering) { setQuery(""); setDept("ทั้งหมด"); setStatus("all"); } else { addEmployee(); } }} style={{ display: "flex", alignItems: "center", gap: 8, height: 42, padding: "0 20px", background: accent, border: "none", borderRadius: 12, color: "#04140a", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", boxShadow: "0 10px 24px -10px rgba(35,197,82,.6)" }}>{total > 0 && filtering ? "ล้างตัวกรอง" : "+ เพิ่มผู้ใช้"}</button>
          </div>
        )}
      </div>

      {/* Drawer */}
      {openMember && (
        <>
          <div onClick={closeProfile} style={{ position: "fixed", inset: 0, background: "rgba(3,7,5,.66)", backdropFilter: "blur(3px)", zIndex: 60, animation: "fadeIn .2s ease" }} />
          <div className="drawer-scroll" style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 452, maxWidth: "92vw", background: "#0b130e", borderLeft: "1px solid rgba(35,197,82,.18)", boxShadow: "-30px 0 80px -30px rgba(0,0,0,.9)", zIndex: 61, overflowY: "auto", animation: "drawerIn .3s cubic-bezier(.2,.8,.25,1)" }}>
            <ProfileDrawer
              m={openMember}
              accent={accent}
              editMode={editMode}
              draft={draft}
              departments={departments}
              onClose={closeProfile}
              onEdit={() => startEdit(openMember)}
              onRemove={() => requestRemove(openMember)}
              onSave={saveEdit}
              onCancel={cancelEdit}
              setF={setF}
              st={st}
              onUploadPhoto={(file) => uploadPhotoFor(openMember.id, file)}
            />
          </div>
        </>
      )}

      {/* Delete warning */}
      {pending && (
        <div onClick={() => setPending(null)} style={{ position: "fixed", inset: 0, background: "rgba(3,7,5,.7)", backdropFilter: "blur(3px)", zIndex: 70, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, animation: "fadeIn .18s ease" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: 400, maxWidth: "100%", background: "#101a13", border: "1px solid rgba(239,68,68,.28)", borderRadius: 20, boxShadow: "0 30px 80px -20px rgba(0,0,0,.9)", padding: 26, animation: "popIn .22s cubic-bezier(.2,.8,.3,1)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 52, height: 52, borderRadius: 14, background: "rgba(239,68,68,.1)", border: "1px solid rgba(239,68,68,.3)", marginBottom: 16 }}>
              <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth={1.8}><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
            </div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#f4faf6" }}>ยังถือครองอุปกรณ์อยู่</h3>
            <p style={{ margin: "10px 0 0", fontSize: 13, lineHeight: 1.6, color: "#a7bcae" }}>
              <b style={{ color: "#f4faf6" }}>{pending.name}</b> ยังถือครอง <b style={{ color: "#f87171" }}>{pending.dv} อุปกรณ์</b> กรุณาตรวจสอบการคืนอุปกรณ์เข้าคลังก่อนลบพนักงานออกจากระบบ
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
              <button onClick={() => setPending(null)} style={{ flex: 1, padding: 12, background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, color: "#cbdcd1", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>ยกเลิก</button>
              <button onClick={() => doRemove(pending.id, pending.name, pending.dbId)} style={{ flex: 1, padding: 12, background: "#ef4444", border: "none", borderRadius: 12, color: "#fff", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>ลบทั้งที่ยังถืออุปกรณ์</button>
            </div>
          </div>
        </div>
      )}

      {/* Undo toast */}
      {toast && (
        <div style={{ position: "fixed", left: "50%", bottom: 28, transform: "translateX(-50%)", display: "flex", alignItems: "center", gap: 16, padding: "12px 12px 12px 18px", background: "#111d15", border: "1px solid rgba(35,197,82,.24)", borderRadius: 14, boxShadow: "0 24px 60px -20px rgba(0,0,0,.85)", animation: "toastIn .28s cubic-bezier(.2,.8,.3,1)", zIndex: 80 }}>
          <span style={{ fontSize: 13, color: "#dbe8df" }}>ลบ <b style={{ color: "#f4faf6" }}>{toast.name}</b> ออกจากระบบแล้ว</span>
          <button onClick={undo} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", background: "rgba(35,197,82,.12)", border: "1px solid rgba(35,197,82,.3)", borderRadius: 10, color: "#8fe6a9", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#8fe6a9" strokeWidth={2}><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-1" /></svg>
            เลิกทำ
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------ Photo sub-component --------------------- */
function Photo({ photo, name, fit }: { photo?: string; name: string; fit: "cover" | "contain" }) {
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt={name} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: fit, objectPosition: "center top" }} />;
  }
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "radial-gradient(120% 90% at 50% 32%,#16241b,#0b130e)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 92, height: 92, borderRadius: 24, background: "linear-gradient(145deg,#1e3a29,#12241a)", border: "1px solid rgba(35,197,82,.25)", color: "#8fe6a9", fontSize: 30, fontWeight: 700 }}>{initials(name)}</div>
    </div>
  );
}

/* ---------------------- Drawer sub-component ---------------------- */
function ProfileDrawer(props: {
  m: Employee;
  accent: string;
  editMode: boolean;
  draft: Partial<Employee> | null;
  departments: { id: number; name: string }[];
  onClose: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onSave: () => void;
  onCancel: () => void;
  setF: (k: keyof Employee, v: string) => void;
  st: (s: EmpStatus) => { label: string; dot: string; text: string; border: string; anim: boolean };
  onUploadPhoto: (file: File) => void;
}) {
  const { m, accent, editMode, draft, departments, onClose, onEdit, onRemove, onSave, onCancel, setF, st, onUploadPhoto } = props;
  const s = st(m.status);
  const isAdmin = m.perm === "ผู้ดูแล";
  const assets = m.assets ?? [];
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [histLoading, setHistLoading] = useState(true);
  useEffect(() => {
    let on = true; setHistLoading(true);
    getEmployeeHistory(m.id).then((h) => { if (on) { setHistory(h); setHistLoading(false); } }).catch(() => { if (on) setHistLoading(false); });
    return () => { on = false; };
  }, [m.id]);
  const photoRef = useRef<HTMLInputElement>(null);
  const field = { width: "100%", boxSizing: "border-box" as const, padding: "11px 13px", background: "#0e1712", border: "1px solid rgba(35,197,82,.18)", borderRadius: 11, color: "#eaf2ec", fontFamily: "inherit", fontSize: 13, outline: "none" };
  const lbl = { display: "block", fontSize: 11, color: "#7d9285", marginBottom: 6 };
  const card = { padding: "12px 14px", background: "#0e1712", border: "1px solid rgba(255,255,255,.06)", borderRadius: 13 };

  return (
    <>
      {/* Photo */}
      <div style={{ position: "relative", width: "100%", height: 344, background: "radial-gradient(120% 90% at 50% 32%,#16241b,#0b130e)" }}>
        <Photo photo={m.photo} name={m.name} fit="contain" />
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "linear-gradient(to bottom,rgba(11,19,14,.4) 0%,transparent 20%,transparent 84%,#0b130e 100%)" }} />
        <button onClick={onClose} title="ปิด" style={{ position: "absolute", top: 14, right: 14, display: "flex", alignItems: "center", justifyContent: "center", width: 34, height: 34, background: "rgba(6,14,9,.7)", backdropFilter: "blur(8px)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 10, cursor: "pointer" }}>
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#dbe8df" strokeWidth={2}><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
        <input ref={photoRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) onUploadPhoto(f); if (photoRef.current) photoRef.current.value = ""; }} />
        <button onClick={() => photoRef.current?.click()} title="อัปโหลดรูป" style={{ position: "absolute", bottom: 14, right: 14, display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", background: "rgba(6,14,9,.7)", backdropFilter: "blur(8px)", border: "1px solid rgba(35,197,82,.35)", borderRadius: 10, color: "#8fe6a9", fontFamily: "inherit", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#8fe6a9" strokeWidth={1.8}><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>
          อัปโหลดรูป
        </button>
        <div style={{ position: "absolute", top: 14, left: 14, display: "flex", alignItems: "center", gap: 6, padding: "5px 11px 5px 8px", background: "rgba(6,14,9,.66)", backdropFilter: "blur(8px)", border: `1px solid ${s.border}`, borderRadius: 999 }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot, animation: s.anim ? "pulseDot 2s infinite" : undefined }} />
          <span style={{ fontSize: 10.5, fontWeight: 600, color: s.text }}>{s.label}</span>
        </div>
      </div>

      {/* Name header */}
      <div style={{ padding: "18px 22px 2px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 23, fontWeight: 700, color: "#f4faf6" }}>{m.name}</h2>
          <Verified size={19} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 7, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "#b7c8bd" }}>{m.role} · {m.dept}</span>
          <span style={{ padding: "2px 9px", borderRadius: 999, fontSize: 10.5, fontWeight: 600, background: isAdmin ? "rgba(35,197,82,.12)" : "rgba(255,255,255,.05)", border: `1px solid ${isAdmin ? "rgba(35,197,82,.3)" : "rgba(255,255,255,.1)"}`, color: isAdmin ? "#8fe6a9" : "#a7bcae" }}>{m.perm}</span>
        </div>
      </div>

      <div style={{ padding: "20px 22px 22px" }}>
        {!editMode ? (
          <>
            {/* Contact + ID */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 22 }}>
              <div style={card}><p style={{ margin: 0, fontSize: 10.5, color: "#6f8478" }}>รหัสพนักงาน</p><p style={{ margin: "5px 0 0", font: "600 13px 'IBM Plex Mono',monospace", color: "#dbe8df" }}>{m.empId}</p></div>
              <div style={card}><p style={{ margin: 0, fontSize: 10.5, color: "#6f8478" }}>เบอร์โทร</p><p style={{ margin: "5px 0 0", fontSize: 13, color: "#dbe8df" }}>{m.phone}</p></div>
              <div style={{ ...card, gridColumn: "1 / -1" }}><p style={{ margin: 0, fontSize: 10.5, color: "#6f8478" }}>อีเมล</p><p style={{ margin: "5px 0 0", fontSize: 13, color: "#dbe8df" }}>{m.email}</p></div>
            </div>

            {/* Devices */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "#e6efe9" }}>อุปกรณ์ที่ถือครอง</h4>
              <span style={{ padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600, background: "rgba(35,197,82,.1)", border: "1px solid rgba(35,197,82,.25)", color: "#8fe6a9" }}>{m.deviceCount} รายการ</span>
            </div>
            {m.deviceCount > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 9, marginBottom: 24 }}>
                {assets.map((a) => (
                  <div key={a.tag} style={{ display: "flex", alignItems: "center", gap: 12, ...card }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 38, height: 38, flex: "none", borderRadius: 10, background: "rgba(35,197,82,.08)", border: "1px solid rgba(35,197,82,.18)" }}>
                      <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#8fe6a9" strokeWidth={1.7}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M2 20h20" /></svg>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#e6efe9", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.model}</p>
                      <p style={{ margin: "3px 0 0", fontSize: 11, color: "#7d9285" }}>{a.type} · SN {a.serial}</p>
                    </div>
                    <span style={{ font: "600 10.5px 'IBM Plex Mono',monospace", color: "#8fe6a9", flex: "none" }}>{a.tag}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: 16, textAlign: "center", background: "#0e1712", border: "1px dashed rgba(255,255,255,.08)", borderRadius: 13, marginBottom: 24, fontSize: 12.5, color: "#7d9285" }}>ไม่มีอุปกรณ์ที่ถือครอง</div>
            )}

            {/* History */}
            <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600, color: "#e6efe9" }}>ประวัติเบิก-จ่าย</h4>
            <div style={{ display: "flex", flexDirection: "column", marginBottom: 26 }}>
              {histLoading ? (
                <p style={{ margin: "8px 0", fontSize: 12.5, color: "#6f8478" }}>กำลังโหลดประวัติ…</p>
              ) : history.length === 0 ? (
                <p style={{ margin: "8px 0", fontSize: 12.5, color: "#6f8478" }}>ยังไม่มีประวัติเบิก-จ่าย</p>
              ) : history.map((h, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "11px 0", borderBottom: "1px solid rgba(255,255,255,.05)" }}>
                  <span style={{ marginTop: 2, padding: "2px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 600, background: h.action === "เบิก" ? "rgba(35,197,82,.14)" : "rgba(255,255,255,.06)", color: h.action === "เบิก" ? "#8fe6a9" : "#7d9285", flex: "none" }}>{h.action}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 12.5, color: "#cbdcd1" }}>{h.item}</p>
                    {h.date && <p style={{ margin: "3px 0 0", fontSize: 11, color: "#6f8478" }}>{h.date}</p>}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={onEdit} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 12, background: "rgba(35,197,82,.1)", border: "1px solid rgba(35,197,82,.3)", borderRadius: 12, color: "#8fe6a9", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#8fe6a9" strokeWidth={1.9}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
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
            {/* Edit form */}
            <h4 style={{ margin: "0 0 18px", fontSize: 15, fontWeight: 700, color: "#f0f6f2" }}>แก้ไขข้อมูลส่วนตัว</h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
              <div><label style={lbl}>ชื่อ-นามสกุล</label><input value={draft?.name ?? ""} onChange={(e) => setF("name", e.target.value)} style={field} /></div>
              <div><label style={lbl}>ตำแหน่ง</label><input value={draft?.role ?? ""} onChange={(e) => setF("role", e.target.value)} style={field} /></div>
              <div><label style={lbl}>แผนก</label>
                <select value={draft?.dept ?? ""} onChange={(e) => setF("dept", e.target.value)} style={field}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div><label style={lbl}>อีเมล</label><input value={draft?.email ?? ""} onChange={(e) => setF("email", e.target.value)} style={field} /></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label style={lbl}>เบอร์โทร</label><input value={draft?.phone ?? ""} onChange={(e) => setF("phone", e.target.value)} style={field} /></div>
                <div><label style={lbl}>สถานะ</label>
                  <select value={draft?.status ?? "on"} onChange={(e) => setF("status", e.target.value)} style={field}>
                    <option value="on">กำลังทำงาน</option><option value="off">ออฟไลน์</option>
                  </select>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
              <button onClick={onSave} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: 12, background: accent, border: "none", borderRadius: 12, color: "#04140a", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", boxShadow: "0 8px 20px -8px rgba(35,197,82,.6)" }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#04140a" strokeWidth={2.2}><path d="M20 6 9 17l-5-5" /></svg>
                บันทึก
              </button>
              <button onClick={onCancel} style={{ padding: "12px 18px", background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, color: "#cbdcd1", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>ยกเลิก</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

/* ----------------------------- CSS -------------------------------- */
const KEYFRAMES = `
@keyframes pulseDot{0%{box-shadow:0 0 0 0 rgba(35,197,82,.5)}70%{box-shadow:0 0 0 5px rgba(35,197,82,0)}100%{box-shadow:0 0 0 0 rgba(35,197,82,0)}}
@keyframes toastIn{from{transform:translate(-50%,20px);opacity:0}to{transform:translate(-50%,0);opacity:1}}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes drawerIn{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes popIn{from{transform:scale(.94);opacity:0}to{transform:scale(1);opacity:1}}
.empcard{transition:transform .22s cubic-bezier(.2,.7,.3,1),box-shadow .22s,border-color .22s}
.empcard:hover{transform:translateY(-4px);box-shadow:0 30px 60px -30px rgba(0,0,0,.85),0 0 0 1px var(--accent,#23c552) inset;border-color:var(--accent,#23c552)}
.drawer-scroll::-webkit-scrollbar{width:8px}.drawer-scroll::-webkit-scrollbar-thumb{background:rgba(35,197,82,.25);border-radius:4px}
`;
