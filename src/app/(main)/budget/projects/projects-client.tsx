"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, MoreHorizontal } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import "@/components/budget/nx-budget-projects.css";
import { NxFx } from "@/components/nx/nx-fx";
import { NxBudgetPdf } from "@/components/budget/nx-budget-pdf";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import { upsertBudgetProject, deleteBudgetProject } from "@/lib/actions/budget";
import { MONTHS_TH, SLOTS_PER_YEAR, beToCe, currentSlot, type WeekRun } from "@/lib/utils/project-weeks";
import { projectProgress, portfolioProgress, projectTimelineRuns, varianceLabel, type ProgressTone } from "@/lib/budget-project-progress";
import { estimatedRuns } from "@/lib/budget/dashboard-view.pure";
import type { ReportSpec } from "@/lib/export/report-document";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import type { BudgetProjectStatus, BudgetDocStatus } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * รายการโครงการ — ธีม nx แบบ A (docs/mockups/budget-projects-nx-minimal.src.html ฟังก์ชัน list())
 * ตัวเลข %Result/%Plan และแถบแผน/ผลจริงมาจาก src/lib/budget-project-progress.ts ที่เดียว ห้ามคำนวณซ้ำเองที่นี่
 */

/** ป้ายความคืบหน้างาน + สีจุดในช่องสรุป (sw) + โทนของป้ายในแถว (tone) */
const STATUS: Record<BudgetProjectStatus, { label: string; sw: string; tone: string }> = {
  in_progress: { label: "กำลังทำ", sw: "s-run", tone: "" },
  done: { label: "เสร็จแล้ว", sw: "s-done", tone: "ok" },
  delayed: { label: "ล่าช้า", sw: "s-late", tone: "warn" },
  pending: { label: "รอเริ่ม", sw: "s-wait", tone: "" },
};
/** ป้าย "อนุมัติ" — แยกจาก STATUS (ความคืบหน้างาน) เพราะเป็นคนละสถานะ: ฉบับร่าง/ตรวจสอบ/อนุมัติแล้ว */
const DOC_STATUS: Record<BudgetDocStatus, string> = {
  draft: "ฉบับร่าง",
  submitted: "รอตรวจสอบ",
  reviewing: "กำลังตรวจสอบ",
  approved: "อนุมัติแล้ว",
};
/** รหัสโครงการที่โชว์ให้ผู้ใช้ — คำนวณสด ไม่ใช่ฟิลด์ในฐานข้อมูล (ไม่มีคอลัมน์รหัสจริงใน schema) */
const projectCode = (year: number, id: number) => `PRJ-${year}-${String(id).padStart(2, "0")}`;

const toneClass = (tone: ProgressTone) => (tone === "behind" ? "warn" : tone === "ahead" || tone === "on-track" ? "ok" : "");
const toneMark = (tone: ProgressTone) => (tone === "behind" ? "▼ " : tone === "ahead" ? "▲ " : "");

export type Dept = { id: number; name: string };
type RowActivity = { id: number; name: string; startDate: string; targetDate: string; actualSlots: number[] };
export type Row = { id: number; name: string; team: string | null; picEmail: string | null; departmentId: number | null; departmentName: string | null; budget: number; startDate: string; endDate: string; progress: number; status: BudgetProjectStatus; docStatus: BudgetDocStatus; note: string | null; activities: RowActivity[] };

type Filter = "all" | BudgetProjectStatus;

function Runs({ runs, est }: { runs: WeekRun[]; est?: boolean }) {
  return (
    <>
      {runs.map((r) => (
        <i key={r.start} className={est ? "est" : undefined} style={{ left: `${(r.start / SLOTS_PER_YEAR) * 100}%`, width: `${((r.end - r.start + 1) / SLOTS_PER_YEAR) * 100}%` }} />
      ))}
    </>
  );
}

export function ProjectsClient({ year, departments, rows: initial, nowMs, initialFilter = "all", pdfSpec }: {
  year: number; departments: Dept[]; rows: Row[]; nowMs: number;
  /** ตัวกรองสถานะตั้งต้นจากลิงก์ (?status=) — ช่องจำนวนโครงการบนแดชบอร์ดงบส่งมา */
  initialFilter?: Filter;
  /** รายงาน "รายชื่อโครงการ" ที่ server ประกอบไว้แล้ว — ปุ่ม PDF อยู่ในแถบเครื่องมือของหน้านี้ */
  pdfSpec: ReportSpec;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initial);
  useEffect(() => setRows(initial), [initial]); // sync หลัง router.refresh
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<Row | null>(null);
  const [pending, setPending] = useState(false);

  const yearCe = beToCe(year);
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const nowSlot = useMemo(() => currentSlot(now, yearCe), [now, yearCe]);
  const nowMonth = nowSlot == null ? -1 : Math.floor(nowSlot / 4);

  // %Result/%Plan จริงต่อโครงการ — โครงการที่ยังไม่มีกิจกรรมจะตกไปใช้ progress ที่กรอกมือให้เอง
  const progressById = useMemo(() => new Map(rows.map((r) => [r.id, projectProgress({
    startDate: r.startDate, endDate: r.endDate, manualProgress: r.progress,
    activities: r.activities, yearCe, now,
  })])), [rows, yearCe, now]);

  // ตัวเลขช่องสรุปนับจากทุกโครงการของปีงบเสมอ ไม่ขึ้นกับตัวกรอง/คำค้น
  const stats = useMemo(() => {
    const portfolio = portfolioProgress([...progressById.values()]);
    return {
      total: rows.length,
      budget: rows.reduce((s, r) => s + r.budget, 0),
      inProgress: rows.filter((r) => r.status === "in_progress").length,
      done: rows.filter((r) => r.status === "done").length,
      delayed: rows.filter((r) => r.status === "delayed").length,
      pending: rows.filter((r) => r.status === "pending").length,
      portfolio,
    };
  }, [rows, progressById]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) =>
      (filter === "all" || r.status === filter) &&
      (!q || `${r.name} ${r.team ?? ""} ${r.departmentName ?? ""}`.toLowerCase().includes(q)));
  }, [rows, filter, query]);

  function doDelete(r: Row) {
    setConfirmDel(null); setPending(true);
    deleteBudgetProject(r.id).then((res) => { setPending(false); if (res.ok) { setRows((p) => p.filter((x) => x.id !== r.id)); toast.success("ลบแล้ว"); } else toast.error(res.error ?? "ลบไม่สำเร็จ"); });
  }

  /** คลิก/Enter ที่แถวนับเฉพาะที่เกิดในแถวจริง — รายการของเมนู "…" ถูกวาดนอกแถว (portal) แต่ event ของ React
      ยังไหลขึ้นมาถึงแถว ถ้าไม่กันไว้กด "ลบโครงการ" แล้วจะเปิดหน้าโครงการตามไปด้วย */
  function fromRowItself(e: { target: EventTarget; currentTarget: HTMLElement }) {
    const el = e.target as HTMLElement;
    return e.currentTarget.contains(el) && !el.closest("button,a");
  }

  const cell = (key: Filter, label: string, count: number, sw: string | null, sub: string) => (
    <button type="button" className={`nxbg-cell${count ? "" : " z"}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
      <span>{sw && <i className={sw} />}{label}</span>
      <b>{count}</b>
      <small>{sub}</small>
    </button>
  );

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          {/* ช่องสรุปชุดเดียวกับต้นแบบ — 5 ช่องแรกกดกรองตามสถานะ ช่องเฉลี่ยเป็นตัวเลขอย่างเดียว และ %Result ต้องมีแผนกำกับเสมอ */}
          <div className="nxpl-strip">
            {cell("all", "โครงการทั้งหมด", stats.total, null, `ปีงบ ${year} · งบรวม ${formatCurrency(stats.budget)}`)}
            {cell("in_progress", "กำลังทำ", stats.inProgress, STATUS.in_progress.sw, "On-going")}
            {cell("done", "เสร็จแล้ว", stats.done, STATUS.done.sw, "Complete 100%")}
            {cell("delayed", "ล่าช้ากว่าแผน", stats.delayed, STATUS.delayed.sw, stats.delayed > 0 ? "ต้องมี Countermeasure" : "ไม่มีรายการ")}
            {cell("pending", "รอเริ่ม", stats.pending, STATUS.pending.sw, "ยังไม่ kick-off")}
            <div className="nxbg-cell">
              <span>ผลจริงเฉลี่ย (% Result)</span>
              <b>{stats.portfolio.avgResultPct}%</b>
              <small>
                แผน {stats.portfolio.avgPlanPct}% ·{" "}
                <span className={`nxbg-tone ${toneClass(stats.portfolio.tone)}`}>{toneMark(stats.portfolio.tone)}{varianceLabel(stats.portfolio.tone, stats.portfolio.variancePct)}</span>
              </small>
            </div>
          </div>

          <div className="nxbg-tools">
            <div className="nxbe-find">
              <input className="nxbg-in" type="search" placeholder="ค้นหาชื่อโครงการ ทีม หรือแผนก" aria-label="ค้นหาโครงการ" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <NxBudgetPdf spec={pdfSpec} name={`budget-projects-list-${year}`} label="รายชื่อโครงการ (PDF)" />
            <button type="button" className="nxbg-btn solid" onClick={() => setEdit("new")}><Plus aria-hidden /> เพิ่มโครงการ</button>
          </div>

          <section className="nx-card nxpl-list nx-still">
            <div className="nxbg-ax" aria-hidden="true">
              <span>โครงการ</span>
              <span className="nxbg-mo">{MONTHS_TH.map((m, i) => <span key={m} className={i === nowMonth ? "cur" : undefined}>{m}</span>)}</span>
              <span style={{ textAlign: "right" }}>ผลจริงเทียบแผน</span>
              <span />
            </div>
            {shown.length === 0 ? (
              <p className="nxbg-empty">{rows.length ? "ไม่มีโครงการที่ตรงกับตัวกรอง" : "ยังไม่มีโครงการ — กด “เพิ่มโครงการ”"}</p>
            ) : shown.map((r) => {
              const meta = STATUS[r.status];
              const prog = progressById.get(r.id)!;
              // แถบแผน/ผลจริงรวมจากกิจกรรม (สูตรเดียวกับ Gantt รวมและ PDF) — โครงการที่ยังไม่มีกิจกรรมใช้ช่วงของตัวโครงการ
              // เป็นแผน และวาดผลจริงเป็นแถบลายตาม % ที่กรอกมือ (ประมาณ ไม่ใช่สัปดาห์ที่ติ๊กจริง)
              const timeline = projectTimelineRuns({ startDate: r.startDate, endDate: r.endDate, progress: prog, yearCe });
              const label = varianceLabel(prog.tone, prog.variancePct);
              const lead = [r.team || r.departmentName, formatCurrency(r.budget)].filter(Boolean).join(" · ");
              return (
                <div
                  key={r.id}
                  className="nxpl-row"
                  role="link"
                  tabIndex={0}
                  aria-label={`เปิดโครงการ ${r.name}`}
                  onClick={(e) => {
                    // อย่าให้คลิกปุ่ม/ลิงก์ในแถว (เมนู "…") โดนกลืนไปเป็นคลิกทั้งแถวซ้ำ — ตาม
                    // แพตเทิร์นเดียวกับ DataTable.onRowClick (ดู data-table.tsx)
                    if (!fromRowItself(e)) return;
                    router.push(`/budget/projects/${r.id}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    if (!fromRowItself(e)) return;
                    router.push(`/budget/projects/${r.id}`);
                  }}
                >
                  <span className="nxpl-nm">
                    {/* title บอกว่าเลขนี้คือ id จริงในระบบ ไม่ใช่ลำดับที่ N ของปีงบ (กันสับสนว่าทำไมเลขไม่เรียง
                        01,02,03 ต่อเนื่องในปีเดียวกัน) (audit เชิง a11y/UX 2569-08-22) */}
                    <span className="nxpl-code" title="รหัสอ้างอิงจาก ID จริงในระบบ ไม่ใช่ลำดับที่สร้างในปีงบนี้">{projectCode(year, r.id)}</span>
                    <b><Link href={`/budget/projects/${r.id}`}>{r.name}</Link></b>
                    <small>
                      <span>{lead}</span>
                      <span className={`nxbg-tone ${meta.tone}`}>{meta.label}</span>
                      <span>เอกสาร: {DOC_STATUS[r.docStatus]}</span>
                    </small>
                  </span>
                  <span className="nxbg-gw">
                    <span className="nxbg-gt" role="img" aria-label={`ผลจริง ${prog.resultPct}% แผน ${prog.planPct}%`} title={`ทำจริง ${prog.resultPct}% · แผน ${prog.planPct}% — ${label}`}>
                      <span className="nxbg-gr p"><Runs runs={timeline.planRuns} /></span>
                      <span className="nxbg-gr a">
                        {prog.usesManual ? <Runs runs={estimatedRuns(timeline.planRuns, prog.resultPct)} est /> : <Runs runs={timeline.actualRuns} />}
                      </span>
                      {nowSlot != null && <i className="nxbg-td" style={{ left: `${((nowSlot + 0.5) / SLOTS_PER_YEAR) * 100}%` }} aria-hidden="true" />}
                    </span>
                    <span className="nxbg-qx" aria-hidden="true"><span>ม.ค.</span><span>เม.ย.</span><span>ก.ค.</span><span>ต.ค.</span></span>
                  </span>
                  {/* %Result จริง (คำนวณจากกิจกรรม) มี "แผน X%" กำกับเสมอ — ตามหลักของทั้งโมดูลว่าไม่มีตัวเลข
                      ความคืบหน้าไหนลอยอยู่โดยไม่มีแผนให้เทียบ */}
                  <span className="nxbg-pv">
                    <b>{prog.resultPct}%</b>
                    <small>แผน {prog.planPct}%</small>
                    <span className={`nxbg-tone ${toneClass(prog.tone)}`}>{toneMark(prog.tone)}{label}</span>
                  </span>
                  {/* หน้าต่างที่เปิดจากเมนูนี้ (แก้ไข/ลบ) วาดอยู่ท้ายคอมโพเนนต์ นอกเมนู — วางใต้ DropdownMenuContent แล้วเปิดไม่ขึ้น */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="nxbg-ib" aria-label={`การกระทำของ ${r.name}`}><MoreHorizontal aria-hidden /></button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEdit(r)}><Pencil className="h-4 w-4" aria-hidden /> แก้ไขโครงการ</DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive" onSelect={() => setConfirmDel(r)}><Trash2 className="h-4 w-4" aria-hidden /> ลบโครงการ</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            })}
            <div className="nx-lgd">
              <span><i className="nxbg-lg-p" />ช่วงที่วางแผน</span>
              <span><i className="nxbg-lg-a" />สัปดาห์ที่ทำจริง</span>
              {nowSlot != null && <span><i className="nxbg-lg-t" />วันนี้</span>}
            </div>
          </section>
          <p className="nx-note">กดที่แถวเพื่อเปิดโครงการ · ตัวเลขด้านบนนับจากทุกโครงการของปีงบ ไม่ขึ้นกับตัวกรอง</p>
        </div>
      </div>

      {edit && <ProjectDialog year={year} departments={departments} row={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className={`${NX_DLG} max-w-sm`}>
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-destructive"><Trash2 className="h-4 w-4" /> ลบโครงการ</DialogTitle><DialogDescription>“{confirmDel?.name}” จะถูกย้ายไปถังขยะ (กู้คืนได้จาก /settings/trash) — โครงการที่อนุมัติแล้วลบไม่ได้ ต้องตีกลับเป็นร่างก่อน</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending} onClick={() => confirmDel && doDelete(confirmDel)}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ProjectDialog({ year, departments, row, onClose, onSaved }: { year: number; departments: Dept[]; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name ?? "");
  const [team, setTeam] = useState(row?.team ?? "");
  const [picEmail, setPicEmail] = useState(row?.picEmail ?? "");
  const [departmentId, setDepartmentId] = useState(String(row?.departmentId ?? ""));
  const [budget, setBudget] = useState(String(row?.budget ?? ""));
  const [startDate, setStartDate] = useState(row?.startDate ? row.startDate.slice(0, 10) : "");
  const [endDate, setEndDate] = useState(row?.endDate ? row.endDate.slice(0, 10) : "");
  const [progress, setProgress] = useState(String(row?.progress ?? 0));
  const [status, setStatus] = useState<BudgetProjectStatus>(row?.status ?? "pending");
  const [note, setNote] = useState(row?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const isDirty =
    name !== (row?.name ?? "") ||
    team !== (row?.team ?? "") ||
    picEmail !== (row?.picEmail ?? "") ||
    departmentId !== String(row?.departmentId ?? "") ||
    budget !== String(row?.budget ?? "") ||
    startDate !== (row?.startDate ? row.startDate.slice(0, 10) : "") ||
    endDate !== (row?.endDate ? row.endDate.slice(0, 10) : "") ||
    progress !== String(row?.progress ?? 0) ||
    status !== (row?.status ?? "pending") ||
    note !== (row?.note ?? "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "กรุณาระบุชื่อโครงการ";
    if (!startDate) next.startDate = "กรุณาระบุวันเริ่ม";
    if (!endDate) next.endDate = "กรุณาระบุวันสิ้นสุด";
    return next;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    setSaving(true);
    const res = await upsertBudgetProject({
      id: row?.id, name: name.trim(), team: team.trim() || null, picEmail: picEmail.trim() || null, departmentId: departmentId ? Number(departmentId) : null,
      budget: Number(budget.replace(/,/g, "")) || 0, startDate, endDate, progress: Number(progress) || 0, status, fiscalYearBE: year, note: note.trim() || null,
    });
    setSaving(false);
    if (res.ok) { toast.success(row ? "บันทึกแล้ว" : "เพิ่มโครงการแล้ว"); onSaved(); } else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => guardClose(v, (o) => !o && onClose())}>
      <DialogContent className={`${NX_DLG} max-w-lg`}>
        <DialogHeader><DialogTitle>{row ? "แก้ไขโครงการ" : "เพิ่มโครงการ"}</DialogTitle><DialogDescription>ปีงบ {year}</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <Field label="ชื่อโครงการ" required error={errors.name} id="f-name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ติดตั้ง & ต่ออายุ SAP B1" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ทีม/ผู้ดูแล"><Input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="เช่น ทีม ERP" /></Field>
            <Field label="แผนก">
              <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">— ไม่ระบุ —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
          </div>
          {/* ผู้รับผิดชอบหลัก (อีเมล) — ใช้จับคู่รายงานแยกรายคน/KPI Y1 (โครงการพัฒนาสำเร็จ) แยกจาก
              "ทีม/ผู้ดูแล" ด้านบนซึ่งเป็นข้อความอิสระไม่ผูกกับทะเบียนพนักงาน */}
          <Field label="ผู้รับผิดชอบหลัก (อีเมล — ไม่บังคับ)">
            <Input type="email" value={picEmail} onChange={(e) => setPicEmail(e.target.value)} placeholder="เช่น porameth.panruengrit@semed.co.th" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="วันเริ่ม" required error={errors.startDate} id="f-startDate"><DatePicker value={startDate} onChange={setStartDate} /></Field>
            <Field label="วันสิ้นสุด" required error={errors.endDate} id="f-endDate"><DatePicker value={endDate} onChange={setEndDate} /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="งบ (บาท)"><Input inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} /></Field>
            <Field label="คืบหน้า %"><Input inputMode="numeric" value={progress} onChange={(e) => setProgress(e.target.value)} /></Field>
            <Field label="สถานะ">
              <Select value={status} onChange={(e) => setStatus(e.target.value as BudgetProjectStatus)}>
                <option value="pending">รอเริ่ม</option><option value="in_progress">กำลังทำ</option><option value="done">เสร็จแล้ว</option><option value="delayed">ล่าช้า</option>
              </Select>
            </Field>
          </div>
          <Field label="หมายเหตุ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={1} /></Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, (o) => !o && onClose())} disabled={saving}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={saving}>บันทึก</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
