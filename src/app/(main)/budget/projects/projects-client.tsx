"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, GanttChartSquare, TrendingUp, AlertTriangle, Wallet } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import { upsertBudgetProject, deleteBudgetProject } from "@/lib/actions/budget";
import type { BudgetProjectStatus } from "@prisma/client";

const MONTHS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
const STATUS: Record<BudgetProjectStatus, { label: string; bar: string; barSoft: string; badge: string }> = {
  done: { label: "เสร็จแล้ว", bar: "hsl(var(--primary))", barSoft: "hsl(var(--primary) / 0.2)", badge: "border-primary/25 bg-primary/10 text-primary" },
  in_progress: { label: "กำลังทำ", bar: "hsl(var(--primary))", barSoft: "hsl(var(--primary) / 0.2)", badge: "border-primary/25 bg-primary/10 text-primary" },
  pending: { label: "รอเริ่ม", bar: "hsl(var(--muted-foreground))", barSoft: "hsl(var(--muted-foreground) / 0.2)", badge: "border-border bg-muted text-muted-foreground" },
  delayed: { label: "ล่าช้า", bar: "hsl(var(--warm))", barSoft: "hsl(var(--warm) / 0.2)", badge: "border-warm/25 bg-warm/10 text-warm" },
};

type Dept = { id: number; name: string };
type Row = { id: number; name: string; team: string | null; departmentId: number | null; departmentName: string | null; budget: number; startDate: string; endDate: string; progress: number; status: BudgetProjectStatus; note: string | null };

function StatTile({ label, value, icon: Icon, tone }: { label: string; value: string; icon: typeof Wallet; tone: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-manrope text-2xl font-semibold tabular-nums text-foreground">{value}</p></div>
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${tone}`}><Icon className="h-4.5 w-4.5" /></span>
      </div>
    </Card>
  );
}

const monthIdx = (iso: string) => Math.max(0, Math.min(11, new Date(iso).getMonth()));

export function ProjectsClient({ year, departments, rows: initial }: { year: number; departments: Dept[]; rows: Row[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initial);
  useEffect(() => setRows(initial), [initial]); // sync หลัง router.refresh
  const [filter, setFilter] = useState<"all" | BudgetProjectStatus>("all");
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<Row | null>(null);
  const [pending, setPending] = useState(false);

  const stats = useMemo(() => {
    const total = rows.length; const budget = rows.reduce((s, r) => s + r.budget, 0);
    const avg = total ? Math.round(rows.reduce((s, r) => s + r.progress, 0) / total) : 0;
    const delayed = rows.filter((r) => r.status === "delayed").length;
    return { total, budget, avg, delayed };
  }, [rows]);
  const shown = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  function doDelete(r: Row) {
    setConfirmDel(null); setPending(true);
    deleteBudgetProject(r.id).then((res) => { setPending(false); if (res.ok) { setRows((p) => p.filter((x) => x.id !== r.id)); toast.success("ลบแล้ว"); } else toast.error(res.error ?? "ลบไม่สำเร็จ"); });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="โครงการทั้งหมด" value={String(stats.total)} icon={GanttChartSquare} tone="bg-primary/10 text-primary" />
        <StatTile label="งบรวมโครงการ" value={formatCurrency(stats.budget)} icon={Wallet} tone="bg-violet/10 text-violet" />
        <StatTile label="คืบหน้าเฉลี่ย" value={`${stats.avg}%`} icon={TrendingUp} tone="bg-primary/10 text-primary" />
        <StatTile label="ล่าช้า" value={String(stats.delayed)} icon={AlertTriangle} tone="bg-warm/10 text-warm" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setFilter("all")} className={cn("rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", filter === "all" ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>ทั้งหมด</button>
          {(Object.keys(STATUS) as BudgetProjectStatus[]).map((s) => (
            <button key={s} onClick={() => setFilter(s)} className={cn("rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", filter === s ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>{STATUS[s].label}</button>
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
            return (
              <div key={r.id} className="flex items-center border-b border-border/40 last:border-0 transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]">
                <div className="flex w-[280px] shrink-0 items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">{r.name}</p>
                    <p className="truncate text-2xs text-muted-foreground">{[r.team || r.departmentName, formatCurrency(r.budget)].filter(Boolean).join(" · ")} · <span className={cn("rounded px-1 py-px", meta.badge)}>{meta.label}</span></p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button type="button" aria-label={`แก้ ${r.name}`} title="แก้ไข" onClick={() => setEdit(r)} className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={`ลบ ${r.name}`} title="ลบ" onClick={() => setConfirmDel(r)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                <div className="relative grid flex-1 grid-cols-12 py-3">
                  {MONTHS.map((_, i) => <div key={i} className="h-6 border-l border-border/30" />)}
                  <div
                    className="absolute top-1/2 flex h-5 -translate-y-1/2 items-center overflow-hidden rounded-full"
                    style={{ left: `${(start / 12) * 100}%`, width: `${(span / 12) * 100}%`, background: meta.barSoft }}
                    title={`${r.progress}%`}
                  >
                    <div className="h-full rounded-full" style={{ width: `${r.progress}%`, background: meta.bar }} />
                    <span className="absolute right-1.5 text-2xs font-semibold text-foreground/80">{r.progress}%</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {edit && <ProjectDialog year={year} departments={departments} row={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-destructive"><Trash2 className="h-4 w-4" /> ลบโครงการ</DialogTitle><DialogDescription>ลบ “{confirmDel?.name}”? กู้คืนไม่ได้</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending} onClick={() => confirmDel && doDelete(confirmDel)}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProjectDialog({ year, departments, row, onClose, onSaved }: { year: number; departments: Dept[]; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name ?? "");
  const [team, setTeam] = useState(row?.team ?? "");
  const [departmentId, setDepartmentId] = useState(String(row?.departmentId ?? ""));
  const [budget, setBudget] = useState(String(row?.budget ?? ""));
  const [startDate, setStartDate] = useState(row?.startDate ? row.startDate.slice(0, 10) : "");
  const [endDate, setEndDate] = useState(row?.endDate ? row.endDate.slice(0, 10) : "");
  const [progress, setProgress] = useState(String(row?.progress ?? 0));
  const [status, setStatus] = useState<BudgetProjectStatus>(row?.status ?? "pending");
  const [note, setNote] = useState(row?.note ?? "");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!name.trim()) { toast.error("กรุณาระบุชื่อโครงการ"); return; }
    if (!startDate || !endDate) { toast.error("กรุณาระบุช่วงเวลา"); return; }
    setSaving(true);
    const res = await upsertBudgetProject({
      id: row?.id, name: name.trim(), team: team.trim() || null, departmentId: departmentId ? Number(departmentId) : null,
      budget: Number(budget.replace(/,/g, "")) || 0, startDate, endDate, progress: Number(progress) || 0, status, fiscalYearBE: year, note: note.trim() || null,
    });
    setSaving(false);
    if (res.ok) { toast.success(row ? "บันทึกแล้ว" : "เพิ่มโครงการแล้ว"); onSaved(); } else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{row ? "แก้ไขโครงการ" : "เพิ่มโครงการ"}</DialogTitle><DialogDescription>ปีงบ {year}</DialogDescription></DialogHeader>
        <div className="grid gap-3">
          <Field label="ชื่อโครงการ"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ติดตั้ง & ต่ออายุ SAP B1" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ทีม/ผู้ดูแล"><Input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="เช่น ทีม ERP" /></Field>
            <Field label="แผนก">
              <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">— ไม่ระบุ —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="วันเริ่ม"><DatePicker value={startDate} onChange={setStartDate} /></Field>
            <Field label="วันสิ้นสุด"><DatePicker value={endDate} onChange={setEndDate} /></Field>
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
          <Button variant="ghost" onClick={onClose} disabled={saving}>ยกเลิก</Button>
          <Button variant="primary" loading={saving} disabled={!name.trim()} onClick={submit}>บันทึก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
