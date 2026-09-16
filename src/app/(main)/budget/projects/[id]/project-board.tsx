"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, TrendingUp, Target, AlertTriangle, ListChecks, Wallet, Check, Undo2, Lock, FilePenLine, Pencil } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { BackLink } from "@/components/ui/back-link";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { ProjectWeekGrid, type GridActivity } from "@/components/budget/project-week-grid";
import { ProjectIssuesCard, type IssueRow } from "@/components/budget/project-issues-card";
import { projectProgress, varianceLabel, monthlyTrend } from "@/lib/budget-project-progress";
import { ProjectTrendLine } from "@/components/budget/budget-charts-lazy";
import { buildProjectDocSteps, isProjectLocked, canMarkActual as canMarkActualRule } from "@/lib/budget-project-flow";
import { upsertProjectActivity, deleteProjectActivity, setProjectDocStatus, requestProjectChange, closeProject } from "@/lib/actions/budget-projects";
import { ProjectDialog, type Dept } from "../projects-client";
import { ProjectAttachmentsPanel, type ProjectAttachmentItem } from "@/components/budget/project-attachments-panel";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import type { BudgetDocStatus, BudgetProjectStatus, ProjectChangeRequestStatus } from "@prisma/client";

type ProjectRow = {
  id: number; name: string; team: string | null; picEmail: string | null; departmentId: number | null; departmentName: string | null;
  budget: number; startDate: string; endDate: string; progress: number; status: BudgetProjectStatus;
  docStatus: BudgetDocStatus; fiscalYearBE: number;
  preparedByEmail: string | null; preparedAt: string | null;
  reviewedByEmail: string | null; reviewedAt: string | null;
  approvedByEmail: string | null; approvedAt: string | null;
  note: string | null;
  closureSummary: string | null; closureIssues: string | null; closureNextStep: string | null;
  closedByEmail: string | null; closedAt: string | null;
};

type ChangeRow = { id: number; reason: string; status: ProjectChangeRequestStatus; requestedByEmail: string; requestedAt: string; decisionNote: string | null };

const accents = STAT_TILE_ACCENTS;

export function ProjectBoard({
  project, activities, issues, changeRequests, attachments, spend, yearCe, nowMs, canWrite, canApprove, operatorEmail, departments,
}: {
  project: ProjectRow;
  activities: GridActivity[];
  issues: IssueRow[];
  changeRequests: ChangeRow[];
  attachments: ProjectAttachmentItem[];
  spend: { budget: number; committed: number; paid: number };
  yearCe: number;
  nowMs: number;
  canWrite: boolean;
  canApprove: boolean;
  operatorEmail: string | null;
  departments: Dept[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<GridActivity | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<GridActivity | null>(null);
  const [changeOpen, setChangeOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(false);
  const [closureOpen, setClosureOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const locked = isProjectLocked(project.docStatus);
  const canEditPlan = locked ? canApprove : canWrite;

  const progress = useMemo(() => projectProgress({
    startDate: project.startDate,
    endDate: project.endDate,
    manualProgress: project.progress,
    activities: activities.map((a) => ({ id: a.id, name: a.name, startDate: a.startDate, targetDate: a.targetDate, actualSlots: a.actualSlots, dependsOnActivityId: a.dependsOnActivityId })),
    yearCe,
    now: new Date(nowMs),
  }), [project, activities, yearCe, nowMs]);

  // สิทธิ์กรอก Actual ตัดสินด้วยกติกาเดียวกับฝั่งเซิร์ฟเวอร์ (pure + มีเทสต์) — ที่นี่ใช้แค่ซ่อน/โชว์ปุ่ม
  // ส่วนการบังคับจริงอยู่ที่ toggleActivityWeek เสมอ ห้ามพึ่ง client อย่างเดียว
  //
  // ต้องคิดเป็น "รายกิจกรรม" ไม่ใช่ค่าเดียวทั้งตาราง — เดิมใช้ .some() ทำให้คนที่เป็น P.I.C ของกิจกรรม
  // เดียว เห็นช่องของ "ทุก" กิจกรรมกดได้ พอกดจริงเซิร์ฟเวอร์ปฏิเสธ ได้ toast แดงกับช่องที่กะพริบแล้วเด้งกลับ
  const canMarkByActivity = useMemo(() => Object.fromEntries(activities.map((a) => [
    a.id,
    canMarkActualRule({
      docStatus: project.docStatus, operatorEmail,
      activityPicEmail: a.picEmail, projectPicEmail: project.picEmail,
      hasWriteCap: canWrite, hasApproveCap: canApprove,
    }),
  ])), [activities, project.docStatus, project.picEmail, operatorEmail, canWrite, canApprove]);

  const trend = useMemo(
    () => monthlyTrend(activities.map((a) => ({ id: a.id, name: a.name, startDate: a.startDate, targetDate: a.targetDate, actualSlots: a.actualSlots })), yearCe),
    [activities, yearCe],
  );

  const remaining = spend.budget - spend.committed - spend.paid;
  const pendingChange = changeRequests.find((c) => c.status === "pending") ?? null;

  function setStatus(next: BudgetDocStatus) {
    startTransition(async () => {
      const res = await setProjectDocStatus(project.id, next);
      if (res.ok) { toast.success("อัปเดตสถานะแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "ไม่สำเร็จ");
    });
  }

  function doDelete(a: GridActivity) {
    setConfirmDel(null);
    startTransition(async () => {
      const res = await deleteProjectActivity(a.id);
      if (res.ok) { toast.success("ลบกิจกรรมแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-4">
      <BackLink href="/budget/projects" label="กลับไปรายการโครงการ" className="w-fit" />

      {/* แถบหัว: ตัวตนโครงการ + สถานะเอกสาร + ปุ่มอนุมัติ */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-1">
            <h2 className="truncate font-manrope text-lg font-bold text-foreground">{project.name}</h2>
            <p className="text-xs text-muted-foreground">
              {[project.team || project.departmentName, project.picEmail && `P.I.C: ${project.picEmail}`, `${activities.length} กิจกรรม`]
                .filter(Boolean).join(" · ")}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatDate(project.startDate)} – {formatDate(project.endDate)} · งบ {formatCurrency(spend.budget)}
            </p>
            {project.note && <p className="text-xs text-muted-foreground">หมายเหตุ: {project.note}</p>}
          </div>
          <div className="flex shrink-0 items-start gap-2">
            {canEditPlan && (
              <Button size="sm" variant="outline" onClick={() => setEditingProject(true)} disabled={pending}>
                <Pencil className="h-3.5 w-3.5" aria-hidden /> แก้ไขโครงการ
              </Button>
            )}
            <DocStatusStepper docStatus={project.docStatus} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
          <SignSlot role="ผู้จัดทำ (Prepared)" email={project.preparedByEmail} at={project.preparedAt} />
          <SignSlot role="ผู้ตรวจสอบ/อนุมัติ (Reviewed)" email={project.reviewedByEmail ?? project.approvedByEmail} at={project.reviewedAt ?? project.approvedAt} />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {locked ? (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <Lock className="h-3.5 w-3.5" aria-hidden /> อนุมัติแล้ว — แผนถูกล็อก
              </span>
              {pendingChange ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-warm/30 bg-warm/10 px-2.5 py-1 text-xs text-warm">
                  <FilePenLine className="h-3.5 w-3.5" aria-hidden /> มีคำขอแก้ไขรอพิจารณา
                </span>
              ) : canWrite && (
                <Button size="sm" variant="outline" onClick={() => setChangeOpen(true)} disabled={pending}>
                  <FilePenLine className="h-3.5 w-3.5" aria-hidden /> ขอแก้ไขโครงการ
                </Button>
              )}
              {canApprove && (
                <Button size="sm" variant="ghost" onClick={() => setStatus("reviewing")} disabled={pending}>
                  <Undo2 className="h-3.5 w-3.5" aria-hidden /> ปลดล็อกกลับไปตรวจสอบ
                </Button>
              )}
            </>
          ) : (
            <>
              {canWrite && project.docStatus === "draft" && (
                <Button size="sm" variant="outline" onClick={() => setStatus("submitted")} disabled={pending}>ส่งจัดทำ</Button>
              )}
              {canWrite && project.docStatus === "submitted" && (
                <Button size="sm" variant="outline" onClick={() => setStatus("reviewing")} disabled={pending}>ส่งตรวจสอบ</Button>
              )}
              {canApprove && project.docStatus !== "draft" && (
                <Button size="sm" variant="primary" onClick={() => setStatus("approved")} disabled={pending}>
                  <Check className="h-3.5 w-3.5" aria-hidden /> อนุมัติ
                </Button>
              )}
              {canWrite && project.docStatus !== "draft" && (
                <Button size="sm" variant="ghost" onClick={() => setStatus("draft")} disabled={pending}>
                  <Undo2 className="h-3.5 w-3.5" aria-hidden /> ตีกลับเป็นร่าง
                </Button>
              )}
            </>
          )}
        </div>

        {pendingChange && (
          <div className="rounded-lg border border-warm/30 bg-warm/[0.06] px-3 py-2 text-xs">
            <p className="font-medium text-warm">คำขอแก้ไขที่รอพิจารณา</p>
            <p className="mt-0.5 text-muted-foreground">{pendingChange.reason}</p>
            <p className="mt-0.5 text-2xs text-muted-foreground">โดย {pendingChange.requestedByEmail} · {formatDate(pendingChange.requestedAt)}</p>
          </div>
        )}
      </Card>

      {/* KPI — ทุกตัวมีสูตรและตัวเลขดิบกำกับ ให้ผู้ใช้เถียงตัวเลขได้ */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="% Result — Actual"
          value={`${progress.resultPct}%`}
          sub={progress.usesManual
            ? `กรอกมือ (ยังไม่มีกิจกรรมย่อย) · ${varianceLabel(progress.tone, progress.variancePct)}`
            : `ทำจริง ${progress.actualCount} ÷ แผน ${progress.plannedCount} สัปดาห์`}
          icon={TrendingUp}
          accent={accents.primary}
        />
        <StatTile
          label="% Plan — ณ วันนี้"
          value={`${progress.planPct}%`}
          sub={`ผ่านมาแล้ว ${progress.plannedElapsedCount} ÷ แผน ${progress.plannedCount} สัปดาห์`}
          icon={Target}
          accent={accents.violet}
        />
        <StatTile
          label="% Delay"
          value={`${progress.delayPct}%`}
          sub={progress.delayPct > 0 ? `ตามหลังแผน ${progress.missedCount} สัปดาห์` : "ไม่ตามหลังแผน"}
          icon={AlertTriangle}
          accent={progress.delayPct > 0 ? accents.amber : accents.emerald}
        />
        <StatTile
          label="กิจกรรมเสร็จ"
          value={`${progress.activitiesDone}/${progress.activitiesTotal}`}
          sub={progress.needsReviewCount > 0 ? `ต้องตรวจสอบ ${progress.needsReviewCount} กิจกรรม` : "ระบายครบตามแผนแล้ว"}
          icon={ListChecks}
          accent={progress.needsReviewCount > 0 ? accents.amber : accents.emerald}
        />
      </div>

      {/* งบ vs ใช้จริง — แกนที่ต้นแบบไม่มี */}
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <Wallet className="h-4 w-4 text-muted-foreground" aria-hidden />
          <h3 className="text-sm font-semibold text-foreground">งบประมาณเทียบการใช้จริง</h3>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Money label="งบตั้งไว้" value={spend.budget} />
          <Money label="จองงบแล้ว (PO)" value={spend.committed} />
          <Money label="จ่ายจริง (Invoice)" value={spend.paid} />
          <Money label="คงเหลือ" value={remaining} tone={remaining < 0 ? "over" : undefined} />
        </div>
        <p className="mt-3 text-2xs text-muted-foreground">
          ใช้งบไปแล้ว {pctOf(spend.committed + spend.paid, spend.budget)}% ขณะที่ความคืบหน้าอยู่ที่ {progress.resultPct}%
          {spend.budget > 0 && pctOf(spend.committed + spend.paid, spend.budget) > progress.resultPct + 10 &&
            " — ใช้งบเร็วกว่างานที่ทำได้ ควรตรวจสอบ"}
        </p>
      </Card>

      {/* ตารางรายสัปดาห์ */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Activities Monitoring — รายสัปดาห์ (W1–W4 × 12 เดือน)
          </h3>
          {canEditPlan && (
            <Button size="sm" onClick={() => setEditing("new")} disabled={pending}>
              <Plus className="h-4 w-4" aria-hidden /> เพิ่มกิจกรรม
            </Button>
          )}
        </div>
        <ProjectWeekGrid
          activities={activities}
          yearCe={yearCe}
          nowMs={nowMs}
          canEdit={canEditPlan}
          canMarkByActivity={canMarkByActivity}
          onEdit={(a) => setEditing(a)}
          onDelete={(a) => setConfirmDel(a)}
          onChanged={() => router.refresh()}
        />
      </Card>

      {/* Trend รายเดือน — มีเฉพาะโครงการที่มีกิจกรรมจริง เพราะโครงการที่ยังใช้ progress กรอกมือ
          ไม่มีข้อมูลรายสัปดาห์ให้สะสมเป็นเส้นได้ */}
      {!progress.usesManual && progress.plannedCount > 0 && (
        <Card className="space-y-3 p-4">
          <h3 className="text-sm font-semibold text-foreground">Trend % Result รายเดือน</h3>
          <ProjectTrendLine data={trend} />
          <p className="text-2xs text-muted-foreground">
            สะสมถึงสิ้นเดือนนั้น ๆ · ทั้งสองเส้นหารด้วยสัปดาห์ตามแผนทั้งหมด ({progress.plannedCount} สัปดาห์) จึงเทียบกันได้ตรง ๆ
          </p>
        </Card>
      )}

      <ProjectAttachmentsPanel projectId={project.id} attachments={attachments} canWrite={canWrite} />

      <ProjectIssuesCard projectId={project.id} issues={issues} canWrite={canWrite} isDelayed={progress.tone === "behind"} />

      {/* ปิดโครงการ + บทเรียนที่ได้ — โผล่เฉพาะ status=done (โครงการที่ทำเสร็จแล้วจริง) บังคับกรอก
          ครบ 3 ช่องเฉพาะตอนจะย้าย docStatus → approved (ดู setProjectDocStatus) ไม่บังคับตอนอื่น */}
      {project.status === "done" && (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">ปิดโครงการ + บทเรียนที่ได้</h3>
            {canWrite && (
              <Button size="sm" variant="outline" onClick={() => setClosureOpen(true)} disabled={pending}>
                {project.closedAt ? "แก้ไขสรุปปิดโครงการ" : "บันทึกสรุปปิดโครงการ"}
              </Button>
            )}
          </div>
          {project.closedAt ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <ClosureField label="สรุปผล" value={project.closureSummary} />
              <ClosureField label="ปัญหา/อุปสรรค" value={project.closureIssues} />
              <ClosureField label="ข้อเสนอแนะครั้งต่อไป" value={project.closureNextStep} />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              ยังไม่ได้บันทึกสรุปปิดโครงการ — ต้องกรอกให้ครบก่อนกดอนุมัติเอกสาร (KPI Y1 นับเฉพาะโครงการที่เสร็จแล้ว + เอกสารอนุมัติแล้ว)
            </p>
          )}
          {project.closedAt && (
            <p className="text-2xs text-muted-foreground">บันทึกโดย {project.closedByEmail ?? "—"} · {formatDate(project.closedAt)}</p>
          )}
        </Card>
      )}

      {editing && (
        <ActivityDialog
          projectId={project.id}
          activity={editing === "new" ? null : editing}
          siblings={activities}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>ลบกิจกรรม</DialogTitle>
            <DialogDescription>ลบ “{confirmDel?.name}”? ผลจริงรายสัปดาห์ของกิจกรรมนี้จะถูกลบไปด้วย</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending} onClick={() => confirmDel && doDelete(confirmDel)}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* mount เฉพาะตอนเปิด — เดิม mount ค้างไว้ตลอด ทำให้ข้อความที่พิมพ์ค้างแล้วกดยกเลิก ยังอยู่ตอนเปิดใหม่ */}
      {changeOpen && (
        <ChangeRequestDialog projectId={project.id} onClose={() => setChangeOpen(false)} onSaved={() => { setChangeOpen(false); router.refresh(); }} />
      )}

      {editingProject && (
        <ProjectDialog
          year={project.fiscalYearBE}
          departments={departments}
          row={{
            id: project.id, name: project.name, team: project.team, picEmail: project.picEmail,
            departmentId: project.departmentId, departmentName: project.departmentName,
            budget: project.budget, startDate: project.startDate, endDate: project.endDate,
            progress: project.progress, status: project.status, docStatus: project.docStatus,
            note: project.note, activities: [],
          }}
          onClose={() => setEditingProject(false)}
          onSaved={() => { setEditingProject(false); router.refresh(); }}
        />
      )}

      {closureOpen && (
        <ClosureDialog
          projectId={project.id}
          initial={{ summary: project.closureSummary, issues: project.closureIssues, nextStep: project.closureNextStep }}
          onClose={() => setClosureOpen(false)}
          onSaved={() => { setClosureOpen(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

function DocStatusStepper({ docStatus }: { docStatus: BudgetDocStatus }) {
  const steps = buildProjectDocSteps(docStatus);
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="สถานะเอกสาร">
      {steps.map((s) => (
        <li key={s.key}>
          <span
            aria-current={s.state === "active" ? "step" : undefined}
            className={cn(
              "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs",
              s.state === "active" ? "border-primary/40 bg-primary/10 font-semibold text-primary"
                : s.state === "done" ? "border-primary/20 bg-primary/[0.06] text-primary"
                : "border-border text-muted-foreground",
            )}
          >
            {s.state === "done" && <Check className="h-3 w-3" aria-hidden />}
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function SignSlot({ role, email, at }: { role: string; email: string | null; at: string | null }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2">
      <SignAvatar email={email} />
      <div className="min-w-0">
        <p className="text-2xs text-muted-foreground">{role}</p>
        <p className="truncate text-xs font-medium text-foreground">{email || "—"}</p>
        <p className="text-2xs text-muted-foreground">{at ? formatDate(at) : "ยังไม่ได้ดำเนินการ"}</p>
      </div>
    </div>
  );
}

/** วงกลมอักษรย่อแทนรูปโปรไฟล์ — ยังไม่มีระบบอัปโหลดรูป ใช้ 2 ตัวอักษรแรกของอีเมลแทน (ตามต้นแบบ Obeya) */
function SignAvatar({ email }: { email: string | null }) {
  const initials = email ? email.split("@")[0].slice(0, 2).toUpperCase() : "–";
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-2xs font-bold",
        email ? "bg-primary/15 text-primary" : "border border-dashed border-border text-muted-foreground",
      )}
    >
      {initials}
    </span>
  );
}

function Money({ label, value, tone }: { label: string; value: number; tone?: "over" }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <p className="text-2xs text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 font-manrope text-sm font-bold tabular-nums", tone === "over" ? "text-destructive" : "text-foreground")}>
        {formatCurrency(value)}
      </p>
    </div>
  );
}

function pctOf(n: number, d: number): number {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

function ActivityDialog({ projectId, activity, siblings, onClose, onSaved }: {
  projectId: number; activity: GridActivity | null; siblings: GridActivity[]; onClose: () => void; onSaved: () => void;
}) {
  const [name, setName] = useState(activity?.name ?? "");
  const [detail, setDetail] = useState(activity?.detail ?? "");
  const [picEmail, setPicEmail] = useState(activity?.picEmail ?? "");
  const [startDate, setStartDate] = useState(activity?.startDate.slice(0, 10) ?? "");
  const [targetDate, setTargetDate] = useState(activity?.targetDate.slice(0, 10) ?? "");
  const [isMilestone, setIsMilestone] = useState(activity?.isMilestone ?? false);
  const [dependsOnActivityId, setDependsOnActivityId] = useState(String(activity?.dependsOnActivityId ?? ""));
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  const isDirty =
    name !== (activity?.name ?? "") ||
    detail !== (activity?.detail ?? "") ||
    picEmail !== (activity?.picEmail ?? "") ||
    startDate !== (activity?.startDate.slice(0, 10) ?? "") ||
    targetDate !== (activity?.targetDate.slice(0, 10) ?? "") ||
    isMilestone !== (activity?.isMilestone ?? false) ||
    dependsOnActivityId !== String(activity?.dependsOnActivityId ?? "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  // เลือก "กิจกรรมที่ต้องทำก่อน" ได้จากกิจกรรมอื่นในโครงการเดียวกันเท่านั้น (ห้ามพึ่งพาตัวเอง)
  const depOptions = siblings.filter((s) => s.id !== activity?.id);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "กรุณาระบุชื่อกิจกรรม";
    if (!startDate) next.startDate = "กรุณาระบุวันเริ่ม";
    if (!targetDate) next.targetDate = "กรุณาระบุวันเป้าหมาย";
    return next;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    setSaving(true);
    const res = await upsertProjectActivity({
      id: activity?.id, projectId, name: name.trim(), detail: detail.trim() || null,
      picEmail: picEmail.trim() || null, startDate, targetDate,
      isMilestone, dependsOnActivityId: dependsOnActivityId ? Number(dependsOnActivityId) : null,
    });
    setSaving(false);
    if (res.ok) { toast.success(activity ? "บันทึกแล้ว" : "เพิ่มกิจกรรมแล้ว"); onSaved(); }
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => guardClose(v, (o) => !o && onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{activity ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}</DialogTitle>
          <DialogDescription>แถบ Plan ในตารางจะคำนวณจากวันเริ่ม/วันเป้าหมายที่กรอกที่นี่</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <Field label="ชื่อกิจกรรม" required error={errors.name} id="f-name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ติดตั้งและทดสอบระบบ" />
          </Field>
          <Field label="รายละเอียด" hint="ไม่บังคับ"><Textarea value={detail} onChange={(e) => setDetail(e.target.value)} rows={2} /></Field>
          <Field label="P.I.C (อีเมลผู้รับผิดชอบ)" hint="ไม่บังคับ — ผู้ที่ระบุจะกรอกผลจริงของกิจกรรมนี้ได้เอง">
            <Input type="email" value={picEmail} onChange={(e) => setPicEmail(e.target.value)} spellCheck={false} placeholder="name@semed.co.th" />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="วันเริ่ม" required error={errors.startDate} id="f-startDate"><DatePicker value={startDate} onChange={setStartDate} /></Field>
            <Field label="วันเป้าหมาย" required error={errors.targetDate} id="f-targetDate"><DatePicker value={targetDate} onChange={setTargetDate} /></Field>
          </div>
          <Field label="กิจกรรมที่ต้องทำก่อน (ไม่บังคับ)" hint="เตือนอย่างเดียวถ้าเริ่มก่อนกิจกรรมนี้เสร็จ — ไม่ขยับวันให้อัตโนมัติ">
            <Select value={dependsOnActivityId} onChange={(e) => setDependsOnActivityId(e.target.value)}>
              <option value="">— ไม่มี —</option>
              {depOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-xs text-foreground">
            <input type="checkbox" checked={isMilestone} onChange={(e) => setIsMilestone(e.target.checked)} className="h-4 w-4 rounded border-border" />
            เป็น Milestone (หมุดสำคัญบนตาราง/Gantt รวม)
          </label>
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

function ChangeRequestDialog({ projectId, onClose, onSaved }: {
  projectId: number; onClose: () => void; onSaved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const isDirty = reason !== "";
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) { setError("กรุณาระบุเหตุผล"); return; }
    setError(undefined);
    setSaving(true);
    const res = await requestProjectChange(projectId, reason.trim());
    setSaving(false);
    if (res.ok) { toast.success("ส่งคำขอแก้ไขแล้ว"); setReason(""); onSaved(); }
    else toast.error(res.error ?? "ส่งคำขอไม่สำเร็จ");
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => guardClose(v, (o) => !o && onClose())}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>ขอแก้ไขโครงการ</DialogTitle>
          <DialogDescription>โครงการนี้อนุมัติแล้ว การแก้ไขต้องผ่านการอนุมัติอีกครั้ง</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <Field label="เหตุผลที่ต้องแก้ไข" required error={error} id="f-reason">
          <Textarea value={reason} onChange={(e) => { setReason(e.target.value); if (error) setError(undefined); }} rows={3} placeholder="เช่น ผู้ขายเลื่อนส่งมอบ ต้องขยายกำหนดการ 3 สัปดาห์" />
        </Field>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, (o) => !o && onClose())} disabled={saving}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={saving}>ส่งคำขอ</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

function ClosureField({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <p className="text-2xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-xs text-foreground">{value || "—"}</p>
    </div>
  );
}

function ClosureDialog({ projectId, initial, onClose, onSaved }: {
  projectId: number;
  initial: { summary: string | null; issues: string | null; nextStep: string | null };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [summary, setSummary] = useState(initial.summary ?? "");
  const [issues, setIssues] = useState(initial.issues ?? "");
  const [nextStep, setNextStep] = useState(initial.nextStep ?? "");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const isDirty = summary !== (initial.summary ?? "") || issues !== (initial.issues ?? "") || nextStep !== (initial.nextStep ?? "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!summary.trim()) next.summary = "กรุณาสรุปผลโครงการ";
    if (!issues.trim()) next.issues = "กรุณาระบุปัญหา/อุปสรรคที่พบ";
    if (!nextStep.trim()) next.nextStep = "กรุณาระบุข้อเสนอแนะสำหรับครั้งต่อไป";
    return next;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    setSaving(true);
    const res = await closeProject(projectId, { summary: summary.trim(), issues: issues.trim(), nextStep: nextStep.trim() });
    setSaving(false);
    if (res.ok) { toast.success("บันทึกสรุปปิดโครงการแล้ว"); onSaved(); } else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => guardClose(v, (o) => !o && onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>สรุปปิดโครงการ + บทเรียนที่ได้</DialogTitle>
          <DialogDescription>ต้องกรอกครบทั้ง 3 ช่องก่อนกดอนุมัติเอกสารของโครงการที่เสร็จแล้ว (นับ KPI Y1)</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <Field label="สรุปผลโครงการ" required error={errors.summary} id="f-summary"><Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} placeholder="สิ่งที่ทำได้ตามเป้าหมาย" /></Field>
          <Field label="ปัญหา/อุปสรรคที่พบ" required error={errors.issues} id="f-issues"><Textarea value={issues} onChange={(e) => setIssues(e.target.value)} rows={2} /></Field>
          <Field label="ข้อเสนอแนะสำหรับครั้งต่อไป" required error={errors.nextStep} id="f-nextStep"><Textarea value={nextStep} onChange={(e) => setNextStep(e.target.value)} rows={2} /></Field>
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
