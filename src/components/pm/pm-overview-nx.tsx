"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Layers, Plus, Printer, Search, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { cn } from "@/lib/utils";
import { deletePmBatch } from "@/lib/actions/pm";
import {
  cellOf, dueText, FY_MONTH_LABELS, fyMonthIndex, fyPct, groupFindings, groupSpots, matchQueue, PM_CELL_LABEL, roundMark, shortDate,
  type Coverage, type PmCell, type PmStatusValue, type PmTone, type QueueFilter,
} from "@/lib/pm/pm-view.pure";
import { AddPmModal } from "@/app/(main)/pm/add-pm-modal";
import { BulkPmModal } from "@/app/(main)/pm/bulk-pm-modal";
import { PmToolsMenu } from "@/app/(main)/pm/pm-tools-menu";
import { CopyPmRoundDialog } from "@/components/pm/copy-pm-round-dialog";
import type { PmTemplateOption } from "@/components/pm/template-checklist-box";
import type { DepartmentOption, EmployeeOption, PmAssetOption, PmCategoryOption } from "@/components/pm/pm-options";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/repairs/nx-repair-report.css";
import "./nx-pm.css";

export type PmTaskView = {
  id: number;
  pmNo: string;
  batchId: number | null;
  batchNo: string | null;
  deviceName: string;
  typeLabel: string;
  /** รหัสเครื่อง (Asset.assetId) — null = งานที่ไม่ผูกเครื่องในระบบ */
  assetId: string | null;
  place: string;
  assignedToName: string | null;
  dueKey: string;
  doneKey: string | null;
  status: PmStatusValue;
  answered: number;
  total: number;
  /** ผลรวมจากรายข้อ (evaluateClose) — มีความหมายเฉพาะงานที่ปิดแล้ว */
  failed: boolean;
  failLabels: string[];
  ticketNo: string | null;
};
export type PmRoundView = { id: number; batchNo: string; title: string; assignedToName: string | null; dueKey: string };

const TONE: Record<PmTone, string> = { ok: "var(--nx-ok)", warn: "var(--nx-warn)", crit: "var(--nx-crit)", info: "var(--nx-info)", muted: "var(--nx-muted)" };
const CELL_COLOR: Record<PmCell, string> = { ok: TONE.ok, bad: TONE.crit, live: TONE.info, late: TONE.crit, plan: TONE.muted };
const QUEUE: [QueueFilter, string][] = [["all", "ทั้งหมด"], ["late", "เลยกำหนด"], ["soon", "ภายใน 7 วัน"], ["live", "ตรวจค้างไว้"], ["mine", "ของฉัน"]];
type CovKey = "done" | "bad" | "wait" | "none";
type ResKey = "" | "pass" | "fail" | "noticket";
const SPOT_LIMIT = 8, ROUND_LIMIT = 12, DEPT_LIMIT = 10;
const vars = (v: Record<string, string | number>) => v as CSSProperties;
const taskHref = (pmNo: string) => `/pm/task/${encodeURIComponent(pmNo)}`;

function Cells({ cells }: { cells: PmCell[] }) {
  const n: Partial<Record<PmCell, number>> = {};
  for (const c of cells) n[c] = (n[c] ?? 0) + 1;
  const label = (Object.keys(n) as PmCell[]).map((k) => `${PM_CELL_LABEL[k]} ${n[k]}`).join(" · ");
  return <span className="nxpm-cells" role="img" aria-label={label}>{cells.map((c, i) => <i key={i} className={c} />)}</span>;
}

/**
 * หน้าแผนงานบำรุงรักษา (PM) ธีม nx — แบบที่อนุมัติ: docs/mockups/pm-nx-minimal-b.html (แบบ B "ใบเดินตรวจ")
 * PM คืองานที่ IT เดินไปตรวจเองตามรอบ หน้านี้จึงเรียงตามสิ่งที่ต้องลงมือก่อน: ตอนนี้ต้องเดินไปจุดไหน → ทั้งปีงบวางรอบไว้อย่างไร
 * และแผนกไหนยังไม่มีแผน → การตรวจเจออะไรซ้ำ ๆ → ตรวจแล้ว · ตรรกะทั้งหมดอยู่ที่ lib/pm/pm-view.pure.ts ห้ามคิดสถานะเองในหน้าจอ
 * บันทึกผลรายข้อทำที่ /pm/task/[pmNo] (กดเครื่องไหนก็พาไปหน้านั้น)
 */
export function PmOverviewNx({
  tasks, rounds, coverage, fyBE, fyRangeLabel, daysLeft, todayKey, meName, initialSearch = "", canCreate, canDelete,
  employees, assetOptions, departments, pmCategories, templates,
}: {
  /** งานที่ยังไม่ปิดทั้งหมด + งานที่ปิดแล้วย้อนหลัง 18 เดือน */
  tasks: PmTaskView[];
  rounds: PmRoundView[];
  /** เครื่องที่ตั้ง pmRequired ตรวจไปถึงไหนในปีงบนี้ */
  coverage: Coverage;
  fyBE: number;
  fyRangeLabel: string;
  daysLeft: number;
  todayKey: string;
  /** ชื่อพนักงานของผู้ที่ล็อกอินอยู่ — ใช้กับตัวกรอง "ของฉัน" (null = ไม่พบ ตัวกรองนับ 0) */
  meName: string | null;
  /** ลิงก์จากปฏิทิน (/pm?q=PM-xxxx) */
  initialSearch?: string;
  canCreate: boolean;
  canDelete: boolean;
  employees: EmployeeOption[];
  assetOptions: PmAssetOption[];
  departments: DepartmentOption[];
  pmCategories: PmCategoryOption[];
  templates: PmTemplateOption[];
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [deleting, startDelete] = useTransition();
  const [addOpen, setAddOpen] = useState(false);
  const [bulk, setBulk] = useState<{ seq: number; deptId: string; search: string } | null>(null);
  const [query, setQuery] = useState(initialSearch);
  const [queue, setQueue] = useState<QueueFilter>("all");
  const [month, setMonth] = useState<number | null>(null);
  const [cov, setCov] = useState<CovKey | null>(null);
  const [walkOpen, setWalkOpen] = useState<string | null>(null);
  const [allSpots, setAllSpots] = useState(false);
  const [roundOpen, setRoundOpen] = useState<number | null>(null);
  const [allRounds, setAllRounds] = useState(false);
  const [allDepts, setAllDepts] = useState(false);
  const [res, setRes] = useState<ResKey>("");
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const openBulk = (deptId = "", search = "") => setBulk((b) => ({ seq: (b?.seq ?? 0) + 1, deptId, search }));
  const q = query.trim().toLowerCase();
  const hit = (t: PmTaskView) => !q || [t.pmNo, t.deviceName, t.place, t.assignedToName, t.assetId, t.batchNo].filter(Boolean).join(" ").toLowerCase().includes(q);
  const inMonth = (t: PmTaskView) => month == null || fyMonthIndex(t.dueKey, fyBE) === month;

  // ── เดินตรวจตอนนี้ ──
  const open = useMemo(() => tasks.filter((t) => t.status !== "done"), [tasks]);
  const openShown = open.filter((t) => inMonth(t) && hit(t));
  const queueCount = (f: QueueFilter) => openShown.filter((t) => matchQueue(t, f, todayKey, meName)).length;
  const spots = groupSpots(openShown.filter((t) => matchQueue(t, queue, todayKey, meName)), todayKey);
  const spotsShown = allSpots ? spots : spots.slice(0, SPOT_LIMIT);

  // ── ปีงบ ──
  const months = useMemo(() => {
    const m = Array.from({ length: 12 }, () => ({ done: 0, total: 0 }));
    for (const t of tasks) {
      const i = fyMonthIndex(t.dueKey, fyBE);
      if (i < 0) continue;
      m[i].total++;
      if (t.status === "done") m[i].done++;
    }
    return m;
  }, [tasks, fyBE]);
  const curMonth = fyMonthIndex(todayKey, fyBE);
  const nowPct = `${fyPct(todayKey, fyBE)}%`;
  const byRound = useMemo(() => {
    const m = new Map<number, PmTaskView[]>();
    for (const t of tasks) if (t.batchId != null) m.set(t.batchId, [...(m.get(t.batchId) ?? []), t]);
    return m;
  }, [tasks]);
  // รอบที่กำหนดอยู่ในปีงบนี้ + รอบเก่าที่ยังมีเครื่องค้าง (วางชิดขอบซ้ายของแกน)
  const roundRows = useMemo(() => rounds
    .map((r) => ({ r, ts: byRound.get(r.id) ?? [] }))
    .filter(({ r, ts }) => ts.length > 0 && (fyMonthIndex(r.dueKey, fyBE) >= 0 || ts.some((t) => t.status !== "done")))
    .sort((a, b) => a.r.dueKey.localeCompare(b.r.dueKey) || a.r.id - b.r.id), [rounds, byRound, fyBE]);
  const roundsShown = allRounds ? roundRows : roundRows.slice(0, ROUND_LIMIT);
  const unplanned = coverage.depts.filter((d) => d.none > 0);
  const covSeg: Record<CovKey, string[]> = { done: ["ok", "bad"], bad: ["bad"], wait: ["wait"], none: ["none"] };
  const seg = (k: string, cls: string, n: number) => n > 0 && <i key={k} className={cn(cls, cov && covSeg[cov].includes(k) && "hit")} style={vars({ "--n": n })} title={`${n} เครื่อง`} />;

  // ── ตรวจแล้ว ──
  const closed = useMemo(() => tasks.filter((t) => t.status === "done"), [tasks]);
  const closedBase = closed.filter((t) => inMonth(t) && hit(t));
  const findings = groupFindings(closedBase.filter((t) => t.failed));
  const maxFinding = findings[0]?.count ?? 1;
  const resMatch = (t: PmTaskView, k: ResKey) => (k === "pass" ? !t.failed : k === "fail" ? t.failed : k === "noticket" ? t.failed && !t.ticketNo : true);
  const closedList = closedBase.filter((t) => resMatch(t, res)).sort((a, b) => (b.doneKey ?? b.dueKey).localeCompare(a.doneKey ?? a.dueKey) || b.id - a.id);
  const pages = Math.max(1, Math.ceil(closedList.length / pageSize));
  const page = Math.min(pageNo, pages);
  const pageRows = closedList.slice((page - 1) * pageSize, page * pageSize);
  const pickRes = (k: ResKey) => { setRes(res === k ? "" : k); setPageNo(1); };

  async function removeRound(r: PmRoundView, count: number) {
    if (!(await confirm({ title: `ลบรอบ PM ${r.batchNo}?`, description: `"${r.title}" และงานทั้งหมด ${count} เครื่องในรอบนี้จะถูกย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ`, confirmLabel: "ลบทั้งรอบ", tone: "destructive" }))) return;
    startDelete(async () => {
      const x = await deletePmBatch(r.id);
      if (!x.success) { toast.error(x.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบรอบ ${r.batchNo} แล้ว`);
      setRoundOpen(null);
      router.refresh();
    });
  }

  const mini = (t: PmTaskView) => {
    const c = cellOf(t, todayKey);
    const text = c === "bad" ? `ไม่ผ่าน ${t.failLabels.length || 1} ข้อ` : c === "live" ? `ตรวจค้างไว้ ${t.answered}/${t.total}` : PM_CELL_LABEL[c];
    return <Link key={t.id} href={taskHref(t.pmNo)} className="nxpm-mini"><b>{t.deviceName}</b><span style={vars({ "--c": CELL_COLOR[c] })}>{text}</span></Link>;
  };
  const monthNote = month != null ? ` · เฉพาะที่กำหนดตรวจ ${FY_MONTH_LABELS[month]}` : "";

  return (
    <div className="nxr nxrp nxpm">
      <div className="nxr-wrap nx-enter">
        <header className="nxrp-title">
          <div>
            <h1>แผนงานบำรุงรักษา (PM)</h1>
            <p>งานที่ฝ่าย IT ตรวจเองตามรอบ · ปีงบ <b>{fyBE}</b> · {fyRangeLabel}</p>
          </div>
          <div className="nxpm-acts">
            <PmToolsMenu nx />
            {canCreate && <button type="button" className="nxr-btn" onClick={() => setAddOpen(true)}><Plus aria-hidden="true" />PM เดี่ยว</button>}
            {canCreate && <button type="button" className={cn("nxr-btn", open.length === 0 && "pri")} onClick={() => openBulk()}><Layers aria-hidden="true" />สร้างรอบ PM</button>}
          </div>
        </header>

        <section className="nxpm-sec" aria-label="เดินตรวจตอนนี้">
          <div className="nxpm-sech">
            <h2>เดินตรวจตอนนี้<b>{queueCount("all")}</b></h2>
            <p>เครื่องที่มีแผนแล้วและยังไม่ปิดงาน จัดเป็นจุดให้เดินครั้งเดียวจบ{monthNote}</p>
          </div>
          <div className="nxpm-panel nx-still">
            <div className="nxpm-tools">
              <div className="nxpm-chips" role="group" aria-label="กรองเครื่องที่รอตรวจ">
                {QUEUE.map(([k, label]) => <button key={k} type="button" aria-pressed={queue === k} onClick={() => setQueue(k)}>{label} <b>{queueCount(k)}</b></button>)}
              </div>
              <label className="nxr-search">
                <Search aria-hidden="true" />
                <input type="search" value={query} placeholder="ค้นหาเลขที่ เครื่อง สถานที่ หรือผู้รับผิดชอบ" aria-label="ค้นหางาน PM ทั้งที่รอตรวจและตรวจแล้ว" onChange={(e) => { setQuery(e.target.value); setPageNo(1); }} />
              </label>
            </div>
            {spots.length === 0 && (
              <p className="nxpm-none">
                {tasks.length === 0 ? `ยังไม่มีเครื่องที่ต้องเดินตรวจ เพราะยังไม่ได้ตั้งรอบ PM ของปีงบนี้`
                  : open.length === 0 ? "ไม่มีเครื่องที่รอตรวจ ทุกงานที่ตั้งไว้ปิดแล้ว" : "ไม่มีเครื่องในตัวกรองนี้"}
              </p>
            )}
            {spotsShown.map((s, i) => {
              const isOpen = walkOpen === s.place;
              const start = s.tasks.find((t) => t.status === "in_progress") ?? s.tasks[0];
              const who = [...new Set(s.tasks.map((t) => t.assignedToName ?? "ยังไม่ระบุผู้รับผิดชอบ"))].join(" · ");
              const from = [...new Set(s.tasks.map((t) => t.batchNo ?? "PM เดี่ยว"))].join(" · ");
              return (
                <div key={s.place} className={cn("nxpm-walk", i === 0 && "first")}>
                  <div className="nxpm-id"><b>{s.place}</b><span>{who} · <span translate="no">{from}</span></span></div>
                  <Cells cells={s.tasks.map((t) => cellOf(t, todayKey))} />
                  <div className="nxpm-wn">
                    <b>{s.tasks.length}<small>เครื่องรอตรวจ</small></b>
                    <span className="nxrp-pill" style={vars({ "--c": TONE[s.tone] })}>{s.note}</span>
                  </div>
                  <div className="nxpm-wact">
                    <button type="button" className="nxr-btn" aria-expanded={isOpen} onClick={() => setWalkOpen(isOpen ? null : s.place)}>{isOpen ? "ซ่อนรายเครื่อง" : "รายเครื่อง"}</button>
                    <Link href={taskHref(start.pmNo)} className={cn("nxr-btn", i === 0 && "pri")}>{s.live ? "ตรวจต่อจุดนี้" : "เริ่มตรวจจุดนี้"}<ChevronRight aria-hidden="true" /></Link>
                  </div>
                  {isOpen && (
                    <div className="nxpm-in-round">
                      {s.tasks.map((t) => {
                        const w = dueText(t, todayKey);
                        return <Link key={t.id} href={taskHref(t.pmNo)} className="nxpm-mini"><b>{t.deviceName}</b><span style={vars({ "--c": TONE[w.tone] })}>{w.text} · กำหนด {shortDate(t.dueKey)}</span></Link>;
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {spots.length > SPOT_LIMIT && (
              <div className="nxpm-more"><button type="button" className="nxr-btn" onClick={() => setAllSpots(!allSpots)}>{allSpots ? `แสดงเฉพาะ ${SPOT_LIMIT} จุดแรก` : `ดูครบทั้ง ${spots.length} จุด`}</button></div>
            )}
          </div>
        </section>

        <section className="nxpm-sec" aria-label={`ปีงบ ${fyBE}`}>
          <div className="nxpm-sech">
            <h2>ปีงบ {fyBE}</h2>
            <p>รอบ PM วางตามวันกำหนด · เส้นตั้งคือวันนี้ · เส้นแดงคือระยะที่เลยกำหนดมาแล้ว</p>
          </div>
          <div className="nxpm-panel nxpm-fy nx-still">
            <div className="nxpm-fyh">
              <div className="nxpm-fyt">
                <b>{coverage.done}</b>
                <span>จาก {coverage.total} เครื่องที่ต้องทำ PM ตรวจแล้ว · {coverage.total ? Math.round((coverage.done / coverage.total) * 100) : 0}%</span>
                <em>เหลือ {daysLeft} วันถึงสิ้นปีงบ</em>
              </div>
              <div className={cn("nxpm-prop", cov && "dim")} role="img" aria-label={`ตรวจแล้วผ่าน ${coverage.done - coverage.bad} ไม่ผ่าน ${coverage.bad} มีแผนรอตรวจ ${coverage.wait} ยังไม่มีแผน ${coverage.none}`}>
                {seg("ok", "ok", coverage.done - coverage.bad)}{seg("bad", "bad", coverage.bad)}{seg("wait", "wait", coverage.wait)}{seg("none", "", coverage.none)}
              </div>
            </div>
            <div className="nxpm-strip" role="group" aria-label="เครื่องที่ต้องทำ PM แยกตามสถานะ">
              {([
                ["done", "ตรวจแล้ว", coverage.done, `ผ่าน ${coverage.done - coverage.bad} · ไม่ผ่าน ${coverage.bad}`],
                ["bad", "ไม่ผ่าน ต้องตามต่อ", coverage.bad, coverage.bad ? "มีข้อตรวจที่ไม่ผ่านอย่างน้อย 1 ข้อ" : "ไม่มีเครื่องที่ตรวจไม่ผ่าน"],
                ["wait", "มีแผน รอตรวจ", coverage.wait, coverage.late ? `เลยกำหนดแล้ว ${coverage.late} เครื่อง` : "ยังไม่มีเครื่องที่เลยกำหนด"],
                ["none", "ยังไม่มีแผน", coverage.none, coverage.none ? `ใน ${unplanned.length} แผนก` : "ทุกเครื่องมีแผนแล้ว"],
              ] as [CovKey, string, number, string][]).map(([k, label, n, sub]) => (
                <button key={k} type="button" className="nxpm-cell" aria-pressed={cov === k} onClick={() => setCov(cov === k ? null : k)}><em>{label}</em><b>{n}</b><span>{sub}</span></button>
              ))}
            </div>
            <div className="nxpm-gantt">
              <div className="nxpm-grow head">
                <div className="nxpm-glab"><span>รอบ PM · กำหนดตรวจ</span></div>
                <div className="nxpm-gtrk" style={vars({ "--now": nowPct })}>
                  <div className="nxpm-gmos" role="group" aria-label="กรองตามเดือนที่กำหนดตรวจ">
                    {months.map((m, i) => (
                      <button key={i} type="button" disabled={!m.total} aria-pressed={m.total ? month === i : undefined} className={i === curMonth ? "now" : undefined}
                        aria-label={`${FY_MONTH_LABELS[i]} กำหนดตรวจ ${m.total} เครื่อง ตรวจแล้ว ${m.done}`} onClick={() => { setMonth(month === i ? null : i); setPageNo(1); }}>
                        <span>{FY_MONTH_LABELS[i]}</span><b>{m.total ? `${m.done}/${m.total}` : " "}</b>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {roundsShown.map(({ r, ts }) => {
                const mk = roundMark(ts.map((t) => cellOf(t, todayKey)), r.dueKey, todayKey);
                const isOpen = roundOpen === r.id;
                const place = ts[0]?.place;
                return (
                  <div key={r.id} style={{ display: "contents" }}>
                    <div className="nxpm-grow">
                      <div className="nxpm-glab">
                        <b>{r.title}</b>
                        <span><span translate="no">{r.batchNo}</span>{r.assignedToName ? ` · ${r.assignedToName}` : ""}</span>
                        <span className="nxpm-gdate">กำหนด {shortDate(r.dueKey)} · {mk.note}</span>
                      </div>
                      <div className="nxpm-gtrk" style={vars({ "--now": nowPct, "--a": `${fyPct(r.dueKey, fyBE)}%` })}>
                        {mk.overdue && <span className="nxpm-tail" />}
                        <button type="button" className={cn("nxpm-mark", mk.full && !mk.bad && "full", mk.done === 0 && !mk.overdue && "todo")} style={vars({ "--c": TONE[mk.tone === "muted" ? "muted" : mk.tone] })}
                          aria-expanded={isOpen} title={`${r.title} · กำหนด ${shortDate(r.dueKey)} · ${mk.note}`}
                          aria-label={`${r.title} กำหนด ${shortDate(r.dueKey)} ตรวจแล้ว ${mk.done} จาก ${mk.total} เครื่อง ${mk.note}`} onClick={() => setRoundOpen(isOpen ? null : r.id)}>
                          {mk.done}/{mk.total}
                        </button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="nxpm-unplan">
                        <p><b>{r.title}</b>{place ? ` · ${place}` : ""} · กำหนด {shortDate(r.dueKey)} · {mk.note}</p>
                        <div className="nxpm-in-round">{ts.map(mini)}</div>
                        <div className="nxpm-acts">
                          <Link href={`/pm/round/${encodeURIComponent(r.batchNo)}/print`} className="nxr-btn"><Printer aria-hidden="true" />พิมพ์สรุปรอบ</Link>
                          <Link href={`/pm/round/${encodeURIComponent(r.batchNo)}/print?devices=1`} className="nxr-btn"><Printer aria-hidden="true" />สรุป + ใบรายเครื่อง</Link>
                          {canCreate && mk.full && <CopyPmRoundDialog source={{ kind: "batch", id: r.id }} subject={`${r.batchNo} ${r.title}`} variant="button" />}
                          {canDelete && <button type="button" className="nxr-btn dng" disabled={deleting} onClick={() => removeRound(r, ts.length)}><Trash2 aria-hidden="true" />ลบทั้งรอบ</button>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {roundRows.length > ROUND_LIMIT && (
              <div className="nxpm-more"><button type="button" className="nxr-btn" onClick={() => setAllRounds(!allRounds)}>{allRounds ? `แสดงเฉพาะ ${ROUND_LIMIT} รอบแรก` : `ดูครบทั้ง ${roundRows.length} รอบ`}</button></div>
            )}
            {unplanned.length > 0 && (
              <div className="nxpm-unplan">
                <p><b>ยังไม่ได้ลงแผน {coverage.none} เครื่อง</b>{canCreate ? " · กดแผนกเพื่อสร้างรอบ PM ให้เครื่องของแผนกนั้น" : ""}</p>
                <div className="nxpm-chips">
                  {(allDepts ? unplanned : unplanned.slice(0, DEPT_LIMIT)).map((d) => (
                    <button key={d.id ?? "-"} type="button" disabled={!canCreate} onClick={() => openBulk(d.id != null ? String(d.id) : "", d.id != null ? d.name : "")}>{d.name} <b>{d.none}</b></button>
                  ))}
                  {unplanned.length > DEPT_LIMIT && <button type="button" aria-expanded={allDepts} onClick={() => setAllDepts(!allDepts)}>{allDepts ? `แสดงเฉพาะ ${DEPT_LIMIT} แผนกแรก` : `อีก ${unplanned.length - DEPT_LIMIT} แผนก`}</button>}
                </div>
              </div>
            )}
          </div>
        </section>

        {findings.length > 0 && (
          <section className="nxpm-sec" aria-label="สิ่งที่การตรวจพบ">
            <div className="nxpm-sech">
              <h2>สิ่งที่การตรวจพบ<b>{closedBase.filter((t) => t.failed).length}</b></h2>
              <p>เครื่องที่ตรวจไม่ผ่าน รวมตามข้อตรวจ · กดเพื่อดูเครื่องในตารางด้านล่าง{monthNote}</p>
            </div>
            <div className="nxpm-panel nx-still">
              {findings.map((f) => (
                <button key={f.label} type="button" className="nxpm-find" onClick={() => { setRes("fail"); setPageNo(1); document.getElementById("nxpm-closed")?.scrollIntoView({ block: "start" }); }}>
                  <b>{f.label}</b>
                  <span className="bar"><i style={vars({ "--p": (f.count / maxFinding) * 100 })} />{f.count} เครื่อง</span>
                  <span>{[f.withTicket ? `เปิดใบซ่อมแล้ว ${f.withTicket}` : "", f.count - f.withTicket ? `ยังไม่เปิดใบซ่อม ${f.count - f.withTicket}` : ""].filter(Boolean).join(" · ")}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {closed.length > 0 && (
          <section className="nxpm-sec nxrp-list-anchor" id="nxpm-closed" aria-label="ตรวจแล้ว">
            <div className="nxpm-sech">
              <h2>ตรวจแล้ว<b>{closedBase.length}</b></h2>
              <p>ผลรวมมาจากรายข้อ · งานที่ปิดแล้วย้อนหลัง 18 เดือน{monthNote}</p>
            </div>
            <div className="nxpm-panel nx-still">
              <div className="nxpm-sums" role="group" aria-label="กรองตามผล" style={{ borderTop: 0 }}>
                {([["", "ทั้งหมด"], ["pass", "ผ่าน"], ["fail", "ไม่ผ่าน"], ["noticket", "ไม่ผ่าน ยังไม่เปิดใบซ่อม"]] as [ResKey, string][]).map(([k, label]) => (
                  <button key={k || "all"} type="button" aria-pressed={res === k} onClick={() => pickRes(k)}><em>{label}</em><b>{closedBase.filter((t) => resMatch(t, k)).length}</b></button>
                ))}
              </div>
              {pageRows.length > 0 ? (
                <table className="nxpm-tbl">
                  <thead><tr><th className="w-d">ตรวจเมื่อ</th><th>เครื่อง / สถานที่</th><th className="w-no">เลขที่</th><th className="w-res">ผลรวม</th><th className="w-fu">ติดตาม</th><th className="w-by">ผู้รับผิดชอบ</th><th className="w-pr"><span className="nx-sr">พิมพ์</span></th></tr></thead>
                  <tbody>
                    {pageRows.map((t) => (
                      <tr key={t.id} onClick={() => router.push(taskHref(t.pmNo))}>
                        <td><span className="k">ตรวจเมื่อ</span>{shortDate(t.doneKey ?? t.dueKey)}</td>
                        <td className="full"><Link href={taskHref(t.pmNo)} className="nxpm-lnk" onClick={(e) => e.stopPropagation()}>{t.deviceName}</Link><small>{t.place}</small></td>
                        <td><span className="k">เลขที่</span><span className="nxpm-mono" translate="no" style={{ textDecoration: "none" }}>{t.pmNo}</span><small translate="no">{t.batchNo ? `รอบ ${t.batchNo}` : "PM เดี่ยว"}</small></td>
                        <td>
                          <span className="k">ผลรวม</span>
                          <span className="nxrp-pill" style={vars({ "--c": t.failed ? TONE.crit : TONE.ok })}>{t.failed ? (t.failLabels.length ? `ไม่ผ่าน ${t.failLabels.length} ข้อ` : "ไม่ผ่าน ตรวจไม่ครบ") : "ผ่าน"}</span>
                          {t.failed && t.failLabels.length > 0 && <small>{t.failLabels.join(" · ")}</small>}
                        </td>
                        <td>
                          <span className="k">ติดตาม</span>
                          {!t.failed ? <span style={{ color: "var(--nx-muted)" }}>ไม่ต้องตามต่อ</span>
                            : t.ticketNo ? <><Link href={`/repairs/${t.ticketNo}`} className="nxpm-mono" translate="no" onClick={(e) => e.stopPropagation()}>{t.ticketNo}</Link><small>เปิดใบซ่อมแล้ว</small></>
                            : <span style={{ color: "var(--nx-warn)" }}>ยังไม่เปิดใบซ่อม</span>}
                        </td>
                        <td><span className="k">ผู้รับผิดชอบ</span>{t.assignedToName ?? "ยังไม่ระบุ"}</td>
                        <td>
                          <Link href={`/pm/task/${encodeURIComponent(t.pmNo)}/print`} className="nxpm-ic" aria-label={`พิมพ์ใบบันทึกผล ${t.pmNo}`} title="พิมพ์ใบบันทึกผล" onClick={(e) => e.stopPropagation()}><Printer aria-hidden="true" /></Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="nxpm-none">ไม่พบงานในตัวกรองนี้</p>}
              <div className="nxpm-pager">
                <p>แสดง <b>{closedList.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(closedList.length, page * pageSize)}</b> จาก <b>{closedList.length}</b> งาน</p>
                <div>
                  <Select className="nxpm-sel" value={pageSize} aria-label="จำนวนรายการต่อหน้า" onChange={(e) => { setPageSize(Number(e.target.value)); setPageNo(1); }}>
                    {[10, 25, 50].map((n) => <option key={n} value={n}>{n} ต่อหน้า</option>)}
                  </Select>
                  <button type="button" className="nxr-btn" disabled={page <= 1} onClick={() => setPageNo(page - 1)}><ChevronLeft aria-hidden="true" />ก่อนหน้า</button>
                  <span className="pg">หน้า {page} จาก {pages}</span>
                  <button type="button" className="nxr-btn" disabled={page >= pages} onClick={() => setPageNo(page + 1)}>ถัดไป<ChevronRight aria-hidden="true" /></button>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      <AddPmModal open={addOpen} onOpenChange={setAddOpen} employees={employees} pmCategories={pmCategories} templates={templates} />
      <BulkPmModal key={bulk?.seq ?? 0} open={bulk != null} onOpenChange={(o) => { if (!o) setBulk(null); }} initialDepartmentId={bulk?.deptId ?? ""} initialSearch={bulk?.search ?? ""}
        employees={employees} assetOptions={assetOptions} departments={departments} pmCategories={pmCategories} templates={templates} />
      {confirmDialog}
    </div>
  );
}
