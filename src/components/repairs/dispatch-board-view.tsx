"use client";

import { useMemo, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/user-display";
import { assignRequest } from "@/lib/actions/repair-requests";
import { SlaBar } from "@/app/(main)/repairs/requests/sla-bar";
import { PRIORITY_META, PRIORITY_RANK, fmtDue, type Row, type Staff } from "@/app/(main)/repairs/requests/shared";
import "@/components/service-desk/nx-requests.css";
import "@/components/service-desk/nx-dispatch.css";

type Labels = { priority: Record<string, string>; status: Record<string, string> };

/** เส้นตายที่ "กำลังเดินอยู่" ของใบนั้น — ยังไม่มีใครตอบรับ = นับ SLA ตอบรับ ตอบรับแล้ว = นับ SLA แก้ไขเสร็จ */
const clockOf = (r: Row) => (r.respondedAt ? { due: r.dueDate, late: r.overdue, label: "แก้ไขเสร็จ" } : { due: r.responseDueDate, late: r.responseOverdue, label: "ตอบรับ" });

/**
 * กระดานมอบหมายงาน (ธีม nx) — แบบที่อนุมัติ: docs/mockups/dispatch-nx-minimal.html
 *
 * ซ้าย = คิวที่ยังไม่มีเจ้าของ · ขวา = ภาระงานของทีม (1 ช่อง = 1 งาน) แสดงทุกคนรวมคนที่ว่าง
 * ปุ่มหลักของแต่ละใบมอบให้ "คนที่เลือกทางขวา" ถ้ายังไม่เลือกจะแนะนำคนที่ถืองานน้อยที่สุด
 * ตัวย่อ class ของหน้านี้คือ nxdp- (ป้าย/ปุ่ม/แถบ SLA ใช้ nxr- ร่วมกับกระดานคำร้อง)
 */
export function DispatchBoardView({ rows, staff, itReceiverEmails, labels, serverNow }: {
  rows: Row[]; staff: Staff[]; itReceiverEmails: string[]; labels: Labels; serverNow: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [lateOnly, setLateOnly] = useState(false);
  const [highOnly, setHighOnly] = useState(false);
  const [problemType, setProblemType] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  /** คนที่เลือกไว้ทางขวา (ปุ่มมอบงานจะชี้ไปที่คนนี้) และคนที่กางรายการงานอยู่ */
  const [pick, setPick] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  /** ใบที่เพิ่งมอบในรอบนี้ — ช่องของใบนั้นในแถบของผู้รับจะเลื่อนเข้า */
  const [freshId, setFreshId] = useState<number | null>(null);

  const people = useMemo(
    () => staff.filter((s): s is Staff & { email: string } => !!s.email).map((s) => ({ email: s.email, name: s.fullName?.trim() || s.email, sub: [s.team, s.level].filter(Boolean).join(" ") })),
    [staff]
  );
  const nameOf = (email: string) => people.find((p) => p.email === email)?.name ?? email;
  const prioLabel = (k: string) => labels.priority[k] ?? PRIORITY_META[k]?.short ?? k;

  const queueAll = useMemo(
    () => rows.filter((r) => !r.assignedToEmail).sort((a, b) => {
      const pr = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      return pr !== 0 ? pr : new Date(clockOf(a).due).getTime() - new Date(clockOf(b).due).getTime();
    }),
    [rows]
  );
  const lateCount = queueAll.filter((r) => clockOf(r).late).length;
  const highCount = queueAll.filter((r) => r.priority === "high").length;
  const problemTypes = useMemo(() => Array.from(new Set(queueAll.flatMap((r) => r.problemTypes))).sort(), [queueAll]);
  const departments = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of queueAll) if (r.departmentId != null && r.departmentName) m.set(r.departmentId, r.departmentName);
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "th"));
  }, [queueAll]);
  const queue = queueAll.filter((r) =>
    (!lateOnly || clockOf(r).late) && (!highOnly || r.priority === "high") &&
    (!problemType || r.problemTypes.includes(problemType)) && (!departmentId || String(r.departmentId ?? "") === departmentId)
  );

  // งานที่แต่ละคนถืออยู่ — แสดงทุกคนรวมคนที่ว่าง (เดิมแสดงเฉพาะคนที่มีงาน จึงมองไม่เห็นว่าใครรับเพิ่มได้)
  const team = useMemo(() => {
    const held = new Map<string, Row[]>();
    for (const r of rows) if (r.assignedToEmail) held.set(r.assignedToEmail, [...(held.get(r.assignedToEmail) ?? []), r]);
    // คนที่ถืองานอยู่แต่ไม่อยู่ในรายชื่อบัญชีที่ใช้งาน (บัญชีถูกปิด) ต้องยังเห็น ไม่งั้นงานนั้นหายจากกระดาน
    const extra = [...held.keys()].filter((e) => !people.some((p) => p.email === e)).map((e) => ({ email: e, name: e, sub: "บัญชีไม่ได้ใช้งาน" }));
    return [...people, ...extra]
      .map((p, i) => ({ ...p, i, jobs: held.get(p.email) ?? [] }))
      .sort((a, b) => b.jobs.length - a.jobs.length || a.i - b.i);
  }, [rows, people]);
  const heldTotal = team.reduce((n, p) => n + p.jobs.length, 0);
  const heldLate = team.reduce((n, p) => n + p.jobs.filter((r) => r.overdue).length, 0);
  // คนที่ถืองานน้อยที่สุดในบรรดา "คนรับงาน IT" ที่ใช้งานอยู่ (เท่ากันเรียงตามชื่อ) — ไม่แนะนำโปรแกรมเมอร์/กราฟิก
  const least = useMemo(() => {
    const active = team.filter((p) => itReceiverEmails.includes(p.email) && people.some((x) => x.email === p.email));
    return active.length ? active.reduce((m, p) => (p.jobs.length < m.jobs.length || (p.jobs.length === m.jobs.length && p.i < m.i) ? p : m)).email : null;
  }, [team, people, itReceiverEmails]);
  const target = pick ?? least;

  function give(r: Row, email: string) {
    setBusyId(r.id);
    start(async () => {
      const res = await assignRequest(r.id, email);
      setBusyId(null);
      if (res.success) {
        toast.success(`มอบ ${r.requestNo} ให้ ${nameOf(email)} แล้ว`);
        setFreshId(r.id); setOpen(email);
        router.refresh();
      } else toast.error(res.error ?? "มอบหมายไม่สำเร็จ");
    });
  }

  return (
    <div className="nxr">
      <div className="nxr-wrap nx-enter">
        <div className="nxr-sum">
          <div className={cn("nxr-hero", lateCount > 0 && "crit")}>
            <b>{queueAll.length}</b>
            <div>
              <strong>{queueAll.length ? "รอมอบหมาย" : "ไม่มีงานรอมอบหมาย"}</strong>
              <span>
                {queueAll.length
                  ? `${lateCount ? `เกินกำหนด ${lateCount} ใบ` : "ไม่มีใบเกินกำหนด"} · ความสำคัญสูง ${highCount} ใบ`
                  : "ทุกคำร้องที่เปิดอยู่มีผู้รับผิดชอบแล้ว"}
              </span>
            </div>
          </div>
          <div className="nxdp-filters" role="group" aria-label="ตัวกรอง">
            <button type="button" className={cn("nxr-chip", lateCount > 0 && "alert")} onClick={() => setLateOnly(!lateOnly)} aria-pressed={lateOnly}>เกินกำหนด<i>{lateCount}</i></button>
            <button type="button" className="nxr-chip" onClick={() => setHighOnly(!highOnly)} aria-pressed={highOnly}>ความสำคัญสูง<i>{highCount}</i></button>
            <span className="nxdp-sel">
              <Select aria-label="ประเภทปัญหา" value={problemType} onChange={(e) => setProblemType(e.target.value)}>
                <option value="">ทุกประเภทปัญหา</option>
                {problemTypes.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </span>
            <span className="nxdp-sel">
              <Select aria-label="แผนก" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">ทุกแผนก</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </span>
          </div>
        </div>

        <div className="nxdp-grid">
          <section className="nx-card nxdp-col" aria-labelledby="nxdp-hq">
            <div className="nxdp-h">
              <h2 id="nxdp-hq">คิวรอมอบหมาย</h2>
              {queue.length > 0 && target && (
                <span>{pick ? <>ปุ่มมอบให้ <b>{nameOf(pick)}</b> (คนที่เลือกทางขวา)</> : <>ปุ่มแนะนำ <b>{nameOf(target)}</b> ซึ่งถืองานน้อยที่สุด</>}</span>
              )}
            </div>
            <ul className="nxdp-q">
              {queue.length === 0 ? (
                <li className="nxdp-empty">
                  <b>{queueAll.length ? "ไม่มีใบที่ตรงกับตัวกรอง" : "คิวว่าง"}</b>
                  {queueAll.length ? "ลองปิดตัวกรองด้านบน" : "คำร้องใหม่ที่ยังไม่มีผู้รับผิดชอบจะขึ้นที่นี่"}
                </li>
              ) : queue.map((r) => {
                const c = clockOf(r);
                const busy = pending && busyId === r.id;
                return (
                  <li key={r.id} className={cn("nxdp-item", c.late && "late", busy && "busy")}>
                    <div className="nxdp-main">
                      <div className="nxdp-top">
                        <Link href={`/repairs/requests/${r.id}`} translate="no">{r.requestNo}</Link>
                        <span className={cn("nxr-pr", r.priority)}>{prioLabel(r.priority)}</span>
                        {r.problemTypes.slice(0, 2).map((t) => <span key={t} className="nxr-tag">{t}</span>)}
                      </div>
                      <div className="nxdp-t">{r.description || "ไม่ได้ระบุอาการ"}</div>
                      <div className="nxr-who"><b>{r.reporterName}</b>{r.departmentName ? ` · ${r.departmentName}` : ""}{r.location ? ` · ${r.location}` : ""}</div>
                      <div className="nxdp-sla">
                        <span>{c.label}</span>
                        <SlaBar streamCode={r.streamCode} startIso={r.createdAt} dueIso={c.due} nowMs={serverNow} closed={false} label={`SLA ${c.label}ของคำร้อง ${r.requestNo}`} />
                      </div>
                    </div>
                    <div className="nxdp-do">
                      {target && (
                        <button type="button" className="nxr-btn pri" disabled={busy} onClick={() => give(r, target)} title={`มอบให้ ${nameOf(target)}`}>
                          <span>มอบให้ {nameOf(target).split(/\s+/)[0]}</span>
                        </button>
                      )}
                      <span className="nxdp-sel">
                        <Select aria-label={`มอบ ${r.requestNo} ให้คนอื่น`} value="" disabled={busy} onChange={(e) => { if (e.target.value) give(r, e.target.value); }}>
                          <option value="">เลือกคนอื่น</option>
                          {team.filter((p) => people.some((x) => x.email === p.email)).map((p) => <option key={p.email} value={p.email}>{p.name} · {p.jobs.length} งาน</option>)}
                        </Select>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="nx-card nxdp-col" aria-labelledby="nxdp-ht">
            <div className="nxdp-h">
              <h2 id="nxdp-ht">ภาระงานของทีม</h2>
              <span>ถืออยู่รวม <b>{heldTotal}</b> งาน{heldLate > 0 && <> · เกินกำหนด <b style={{ color: "var(--nx-crit)" } as CSSProperties}>{heldLate}</b></>}</span>
            </div>
            <div className="nxdp-side">
              <ul className="nxdp-team">
                {team.map((p) => {
                  const late = p.jobs.filter((r) => r.overdue).length;
                  const high = p.jobs.filter((r) => r.priority === "high").length;
                  const on = pick === p.email;
                  const expanded = open === p.email && p.jobs.length > 0;
                  const jobs = [...p.jobs].sort((a, b) => Number(b.overdue) - Number(a.overdue) || (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0));
                  const note = p.jobs.length === 0 ? "ว่าง ยังไม่ถืองาน"
                    : [late ? `เกินกำหนด ${late}` : "", high ? `ความสำคัญสูง ${high}` : ""].filter(Boolean).join(" · ") || "งานปกติทั้งหมด";
                  return (
                    <li key={p.email} className={cn("nxdp-p", on && "on")}>
                      <button type="button" className="nxdp-pb" aria-pressed={on} aria-expanded={expanded}
                        onClick={() => {
                          if (on) { setPick(null); setOpen(open === p.email ? null : p.email); }
                          else { setPick(p.email); setOpen(p.email); }
                        }}>
                        <span className="nxdp-av" aria-hidden="true">{initials(p.name, p.email).slice(0, 1)}</span>
                        <span className="nxdp-nm">
                          <b>{p.name}</b>
                          <span>{p.sub ? `${p.sub} · ` : ""}{note}{on ? " · เลือกอยู่" : ""}</span>
                        </span>
                        <span className={cn("nxdp-n", p.jobs.length === 0 && "zero")}>{p.jobs.length}</span>
                        <span className="nxdp-cap" aria-hidden="true">
                          {jobs.length === 0 ? <i className="free" /> : jobs.map((r) => (
                            <i key={r.id} className={cn(r.overdue ? "late" : r.priority === "high" && "high", r.id === freshId && "new")} />
                          ))}
                        </span>
                      </button>
                      {expanded && (
                        <ul className="nxdp-jobs">
                          {jobs.map((r) => (
                            <li key={r.id}>
                              <Link href={`/repairs/requests/${r.id}`}><code translate="no">{r.requestNo}</code>{r.description || "—"}</Link>
                              <em className={cn(r.overdue && "late")}>{r.status === "waiting_parts" ? `${labels.status.waiting_parts ?? "รออะไหล่"} · ` : ""}{fmtDue(r.dueDate)}</em>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="nxdp-lgd"><span><i />1 ช่อง = 1 งานที่ถืออยู่</span><span><i className="high" />ความสำคัญสูง</span><span><i className="late" />เกินกำหนด</span></div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
