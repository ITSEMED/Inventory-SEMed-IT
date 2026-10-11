"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, GanttChartSquare, TrendingUp, AlertTriangle, Wallet, PlayCircle, CheckCircle2, CircleDashed } from "lucide-react";
import { Card } from "@/components/ui/card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import { upsertBudgetProject, deleteBudgetProject } from "@/lib/actions/budget";
import { beToCe } from "@/lib/utils/project-weeks";
import { projectProgress, portfolioProgress, varianceLabel } from "@/lib/budget-project-progress";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import type { BudgetProjectStatus, BudgetDocStatus } from "@prisma/client";

const MONTHS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
const STATUS: Record<BudgetProjectStatus, { label: string; bar: string; barSoft: string; badge: string }> = {
  done: { label: "เสร็จแล้ว", bar: "hsl(var(--primary))", barSoft: "hsl(var(--primary) / 0.2)", badge: "border-primary/25 bg-primary/10 text-primary" },
  in_progress: { label: "กำลังทำ", bar: "hsl(var(--primary))", barSoft: "hsl(var(--primary) / 0.2)", badge: "border-primary/25 bg-primary/10 text-primary" },
  pending: { label: "รอเริ่ม", bar: "hsl(var(--muted-foreground))", barSoft: "hsl(var(--muted-foreground) / 0.2)", badge: "border-border bg-muted text-muted-foreground" },
  delayed: { label: "ล่าช้า", bar: "hsl(var(--warm))", barSoft: "hsl(var(--warm) / 0.2)", badge: "border-warm/25 bg-warm/10 text-warm" },
};
/** ป้าย "อนุมัติ" — แยกจาก STATUS (ความคืบหน้างาน) เพราะเป็นคนละสถานะ: ฉบับร่าง/ตรวจสอบ/อนุมัติแล้ว
    ต้นแบบ Obeya โชว์คอลัมน์นี้แยกในตารางรายการ ของเดิมมีแค่ในหน้ารายละเอียดโครงการเท่านั้น */
const DOC_STATUS: Record<BudgetDocStatus, { label: string; badge: string }> = {
  draft: { label: "ฉบับร่าง", badge: "border-border bg-muted text-muted-foreground" },
  submitted: { label: "รอตรวจสอบ", badge: "border-violet/25 bg-violet/10 text-violet" },
  reviewing: { label: "กำลังตรวจสอบ", badge: "border-violet/25 bg-violet/10 text-violet" },
  approved: { label: "อนุมัติแล้ว", badge: "border-primary/25 bg-primary/10 text-primary" },
};
/** รหัสโครงการที่โชว์ให้ผู้ใช้ — คำนวณสด ไม่ใช่ฟิลด์ในฐานข้อมูล (ไม่มีคอลัมน์รหัสจริงใน schema) */
const projectCode = (year: number, id: number) => `PRJ-${year}-${String(id).padStart(2, "0")}`;

export type Dept = { id: number; name: string };
type RowActivity = { id: number; name: string; startDate: string; targetDate: string; actualSlots: number[] };
export type Row = { id: number; name: string; team: string | null; picEmail: string | null; departmentId: number | null; departmentName: string | null; budget: number; startDate: string; endDate: string; progress: number; status: BudgetProjectStatus; docStatus: BudgetDocStatus; note: string | null; activities: RowActivity[] };

// การ์ดสถิติใช้ <StatTile> กลางจาก components/ui — เดิมไฟล์นี้ประกาศเวอร์ชันของตัวเองซ้อนไว้
// ทั้งที่ stat-tile.tsx เขียนกำกับไว้ชัดว่าห้ามสร้างตารางสี/การ์ดคู่ขนานที่อื่น
const accents = STAT_TILE_ACCENTS;

const monthIdx = (iso: string) => Math.max(0, Math.min(11, new Date(iso).getMonth()));

export function ProjectsClient({ year, departments, rows: initial, nowMs, initialFilter = "all" }: {
  year: number; departments: Dept[]; rows: Row[]; nowMs: number;
  /** ตัวกรองสถานะตั้งต้นจากลิงก์ (?status=) — ช่องจำนวนโครงการบนแดชบอร์ดงบส่งมา */
  initialFilter?: "all" | BudgetProjectStatus;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initial);
  useEffect(() => setRows(initial), [initial]); // sync หลัง router.refresh
  const [filter, setFilter] = useState<"all" | BudgetProjectStatus>(initialFilter);
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<Row | null>(null);
  const [pending, setPending] = useState(false);

  const yearCe = beToCe(year);
  const now = useMemo(() => new Date(nowMs), [nowMs]);

  // %Result/%Plan จริงต่อโครงการ — โครงการที่ยังไม่มีกิจกรรมจะตกไปใช้ progress ที่กรอกมือให้เอง
  const progressById = useMemo(() => new Map(rows.map((r) => [r.id, projectProgress({
    startDate: r.startDate, endDate: r.endDate, manualProgress: r.progress,
    activities: r.activities, yearCe, now,
  })])), [rows, yearCe, now]);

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
  const shown = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  function doDelete(r: Row) {
    setConfirmDel(null); setPending(true);
    deleteBudgetProject(r.id).then((res) => { setPending(false); if (res.ok) { setRows((p) => p.filter((x) => x.id !== r.id)); toast.success("ลบแล้ว"); } else toast.error(res.error ?? "ลบไม่สำเร็จ"); });
  }

  return (
    <div className="space-y-4">
      {/* การ์ดสถิติชุดเดียวกับต้นแบบ — แยกสถานะให้ครบ และ %Result ต้องมีแผนกำกับเสมอ */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatTile label="โครงการทั้งหมด" value={String(stats.total)} sub={`ปีงบ ${year}`} icon={GanttChartSquare} accent={accents.primary} />
        <StatTile label="กำลังดำเนินการ" value={String(stats.inProgress)} sub="On-going" icon={PlayCircle} accent={accents.sky} />
        <StatTile label="เสร็จสิ้น" value={String(stats.done)} sub="Complete 100%" icon={CheckCircle2} accent={accents.emerald} />
        <StatTile label="ล่าช้ากว่าแผน" value={String(stats.delayed)} sub={stats.delayed > 0 ? "ต้องมี Countermeasure" : "ไม่มีรายการ"} icon={AlertTriangle} accent={stats.delayed > 0 ? accents.amber : accents.emerald} />
        <StatTile label="รอเริ่ม / Pending" value={String(stats.pending)} sub="ยังไม่ kick-off" icon={CircleDashed} accent={accents.violet} />
        <StatTile
          label="% Result เฉลี่ย (Actual)"
          value={`${stats.portfolio.avgResultPct}%`}
          sub={`แผน ${stats.portfolio.avgPlanPct}% · ${varianceLabel(stats.portfolio.tone, stats.portfolio.variancePct)}`}
          icon={TrendingUp}
          accent={stats.portfolio.tone === "behind" ? accents.amber : accents.emerald}
        />
      </div>
      <p className="text-2xs text-muted-foreground">งบรวมทุกโครงการปีนี้ {formatCurrency(stats.budget)}</p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setFilter("all")} className={cn("rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", filter === "all" ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>ทั้งหมด</button>
          {(Object.keys(STATUS) as BudgetProjectStatus[]).map((s) => (
            <button key={s} type="button" onClick={() => setFilter(s)} className={cn("rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", filter === s ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>{STATUS[s].label}</button>
          ))}
        </div>
        <Button size="sm" onClick={() => setEdit("new")}><Plus className="h-4 w-4" /> เพิ่มโครงการ</Button>
      </div>

      <Card className="overflow-x-auto p-0">
        <div className="min-w-[900px]">
          {/* month header */}
          <div className="flex border-b border-border text-2xs text-muted-foreground">
            <div className="w-[280px] shrink-0 px-4 py-2 font-medium">โครงการ</div>
            <div className="grid flex-1 grid-cols-12">{MONTHS.map((m) => <div key={m} className="border-l border-border/40 px-1 py-2 text-center">{m}</div>)}</div>
          </div>
          {shown.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-muted-foreground">ยังไม่มีโครงการ</p>
          ) : shown.map((r) => {
            const s = monthIdx(r.startDate), e = monthIdx(r.endDate);
            const start = Math.min(s, e), span = Math.abs(e - s) + 1;
            const meta = STATUS[r.status];
            const docMeta = DOC_STATUS[r.docStatus];
            const prog = progressById.get(r.id)!;
            return (
              <div
                key={r.id}
                role="link"
                tabIndex={0}
                onClick={(e) => {
                  // อย่าให้คลิกปุ่ม/ลิงก์ในแถว (แก้ไข/ลบ/ชื่อโครงการ) โดนกลืนไปเป็นคลิกทั้งแถวซ้ำ — ตาม
                  // แพตเทิร์นเดียวกับ DataTable.onRowClick (ดู data-table.tsx)
                  if ((e.target as HTMLElement).closest("button,a")) return;
                  router.push(`/budget/projects/${r.id}`);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  if ((e.target as HTMLElement).closest("button,a")) return;
                  router.push(`/budget/projects/${r.id}`);
                }}
                className="flex cursor-pointer items-center border-b border-border/40 last:border-0 transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset"
              >
                <div className="flex w-[280px] shrink-0 items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    {/* ตัด /70 ออก — วัดจริงแล้ว text-muted-foreground/70 บนพื้นการ์ดโหมดสว่างได้แค่
                        3.20:1 ตกเกณฑ์ WCAG AA (4.5:1) ของตัวหนังสือขนาดเล็ก ส่วน title บอกด้วยว่า
                        เลขนี้คือ id จริงในระบบ ไม่ใช่ลำดับที่ N ของปีงบ (กันสับสนว่าทำไมเลขไม่เรียง 01,02,03
                        ต่อเนื่องในปีเดียวกัน) (audit เชิง a11y/UX 2569-08-22) */}
                    <p className="truncate text-2xs text-muted-foreground" title="รหัสอ้างอิงจาก ID จริงในระบบ ไม่ใช่ลำดับที่สร้างในปีงบนี้">
                      {projectCode(year, r.id)}
                    </p>
                    <Link href={`/budget/projects/${r.id}`} className="block truncate text-xs font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                      {r.name}
                    </Link>
                    <p className="truncate text-2xs text-muted-foreground">
                      {[r.team || r.departmentName, formatCurrency(r.budget)].filter(Boolean).join(" · ")} ·{" "}
                      <span className={cn("rounded px-1 py-px", meta.badge)}>{meta.label}</span> ·{" "}
                      <span className={cn("rounded px-1 py-px", docMeta.badge)}>{docMeta.label}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button type="button" aria-label={`แก้ ${r.name}`} title="แก้ไข" onClick={() => setEdit(r)} className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={`ลบ ${r.name}`} title="ลบ" onClick={() => setConfirmDel(r)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                <div className="relative grid flex-1 grid-cols-12 py-3">
                  {MONTHS.map((_, i) => <div key={i} className="h-6 border-l border-border/30" />)}
                  {/* แถบใช้ %Result จริง (คำนวณจากกิจกรรม) ไม่ใช่ progress ที่กรอกมือ — และมี "แผน X%" กำกับเสมอ
                      ตามหลักของทั้งโมดูลว่าไม่มีตัวเลขความคืบหน้าไหนลอยอยู่โดยไม่มีแผนให้เทียบ */}
                  <div
                    className="absolute top-1/2 flex h-5 -translate-y-1/2 items-center overflow-hidden rounded-full"
                    style={{ left: `${(start / 12) * 100}%`, width: `${(span / 12) * 100}%`, background: meta.barSoft }}
                    title={`ทำจริง ${prog.resultPct}% · แผน ${prog.planPct}% — ${varianceLabel(prog.tone, prog.variancePct)}`}
                  >
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, prog.resultPct)}%`, background: meta.bar }} />
                    <span className="absolute right-1.5 text-2xs font-semibold text-foreground/80">{prog.resultPct}%</span>
                  </div>
                </div>
                <div className="w-[92px] shrink-0 pr-3 text-right">
                  <p className="text-2xs text-muted-foreground">แผน {prog.planPct}%</p>
                  <p className={cn("text-2xs", prog.tone === "behind" ? "text-warm" : "text-muted-foreground")}>
                    {varianceLabel(prog.tone, prog.variancePct)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {edit && <ProjectDialog year={year} departments={departments} row={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className="max-w-sm">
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
      <DialogContent className="max-w-lg">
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
