"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, FilePenLine, Lock, Pencil, Plus, Undo2 } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import "@/components/budget/nx-budget-projects.css";
import { NxFx } from "@/components/nx/nx-fx";
import { NxBudgetPdf } from "@/components/budget/nx-budget-pdf";
import { ProjectCsvExportButton, type ProjectCsvRow } from "@/components/budget/project-csv-export-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { formatCurrency, formatDate } from "@/lib/utils";
import { MONTHS_TH, WEEKS_PER_MONTH, currentSlot } from "@/lib/utils/project-weeks";
import { ProjectWeekGrid, type GridActivity } from "@/components/budget/project-week-grid";
import { ProjectIssuesCard, type IssueRow } from "@/components/budget/project-issues-card";
import { projectProgress, varianceLabel, monthlyTrend, type ProgressTone } from "@/lib/budget-project-progress";
import { buildProjectDocSteps, isProjectLocked, canMarkActual as canMarkActualRule } from "@/lib/budget-project-flow";
import { upsertProjectActivity, deleteProjectActivity, setProjectDocStatus, requestProjectChange, closeProject } from "@/lib/actions/budget-projects";
import { ProjectDialog, type Dept } from "../projects-client";
import { ProjectAttachmentsPanel, type ProjectAttachmentItem } from "@/components/budget/project-attachments-panel";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import type { ReportSpec } from "@/lib/export/report-document";
import type { BudgetDocStatus, BudgetProjectStatus, ProjectChangeRequestStatus } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * หน้าโครงการ — ธีม nx แบบ A (docs/mockups/budget-projects-nx-minimal.html ฟังก์ชัน proj())
 * ตัวเลข %Result/%Plan/%Delay ทุกตัวมาจาก projectProgress()/monthlyTrend() (src/lib/budget-project-progress.ts) เท่านั้น
 * ไฟล์นี้วาดอย่างเดียว ห้ามคำนวณซ้ำเอง
 */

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

/** ป้ายสถานะงานของโครงการ — ข้อความเดียวกับหน้ารายการโครงการ (projects-client.tsx) */
const STATUS_META: Record<BudgetProjectStatus, { label: string; tone: string }> = {
  in_progress: { label: "กำลังทำ", tone: "" },
  done: { label: "เสร็จแล้ว", tone: "ok" },
  delayed: { label: "ล่าช้า", tone: "warn" },
  pending: { label: "รอเริ่ม", tone: "" },
};
const toneClass = (tone: ProgressTone) => (tone === "behind" ? "warn" : tone === "ahead" || tone === "on-track" ? "ok" : "");
const toneMark = (tone: ProgressTone) => (tone === "behind" ? "▼ " : tone === "ahead" ? "▲ " : "");
/** คำอธิบายบรรทัดเดียวข้างปุ่มของแต่ละขั้นเอกสาร */
const FLOW_HINT: Record<BudgetDocStatus, string> = {
  draft: "ส่งให้ผู้ตรวจสอบเห็นว่าแผนของโครงการพร้อมแล้ว",
  submitted: "ส่งต่อให้ผู้มีสิทธิ์อนุมัติตรวจสอบ",
  reviewing: "อนุมัติแล้วแผนและผลจริงจะถูกล็อก แก้ได้เฉพาะผู้มีสิทธิ์อนุมัติ",
  approved: "แผนถูกล็อกแล้ว ถ้าต้องแก้ให้ยื่นคำขอแก้ไข",
};

export function ProjectBoard({
  project, activities, issues, changeRequests, attachments, spend, yearCe, nowMs, canWrite, canApprove, operatorEmail, departments,
  pdfSpec, pdfName, csvRows,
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
  /** สเปกรายงาน PDF ของโครงการ (สร้างฝั่ง server) — ปุ่ม PDF/CSV อยู่ในแถบบนของหน้านี้ ใต้ .nasx */
  pdfSpec: ReportSpec;
  pdfName: string;
  csvRows: ProjectCsvRow[];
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
  // เดือนปัจจุบันบนแกนของปีงบนี้ (null = กำลังดูปีอื่น) — คิดจาก nowMs ของ server ไม่เรียก new Date() เปล่า ๆ
  const nowMonth = useMemo(() => {
    const slot = currentSlot(new Date(nowMs), yearCe);
    return slot === null ? null : Math.floor(slot / WEEKS_PER_MONTH);
  }, [nowMs, yearCe]);

  const used = spend.committed + spend.paid;
  const remaining = spend.budget - used;
  const usedPct = pctOf(used, spend.budget);
  const barScale = Math.max(spend.budget, used) || 1;
  const paidInBudget = Math.min(spend.paid, spend.budget);
  const pendingChange = changeRequests.find((c) => c.status === "pending") ?? null;
  const docSteps = buildProjectDocSteps(project.docStatus);
  const flowHint = project.docStatus === "reviewing" && project.status === "done" && !project.closureSummary
    ? "โครงการนี้เสร็จแล้ว ต้องบันทึกสรุปปิดโครงการให้ครบก่อนจึงอนุมัติได้"
    : FLOW_HINT[project.docStatus];
  // ปุ่มสีทึบ = ขั้นถัดไปตามธรรมชาติของผู้ใช้คนนี้ มีได้ปุ่มเดียว: "อนุมัติ" ทึบเมื่อถึงขั้นตรวจสอบ
  // หรือเมื่อผู้ใช้ไม่มีปุ่ม "ส่งตรวจสอบ" ให้กด (มีสิทธิ์อนุมัติอย่างเดียว)
  const approveSolid = project.docStatus === "reviewing" || !canWrite;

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
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          <div className="nxbg-crumb">
            <Link className="nxbg-more" href="/budget/projects"><ArrowLeft aria-hidden /> กลับไปรายการโครงการ</Link>
            <div className="nxbg-pdf">
              <ProjectCsvExportButton projectName={project.name} rows={csvRows} />
              <NxBudgetPdf spec={pdfSpec} name={pdfName} label="ดาวน์โหลด PDF" />
            </div>
          </div>

          {/* แถบหัว: ตัวตนโครงการ + ขั้นของเอกสาร + ปุ่มอนุมัติ */}
          <div className="nxpj-top">
            <section className="nx-card nxpj-id">
              <span className="nxpl-code" title="รหัสอ้างอิงจาก ID จริงในระบบ ไม่ใช่ลำดับที่สร้างในปีงบนี้">
                PRJ-{project.fiscalYearBE}-{String(project.id).padStart(2, "0")} · โครงการ · ปีงบ {project.fiscalYearBE}
              </span>
              <h2 className="nxpj-name">{project.name}</h2>
              <p>
                {[project.team || project.departmentName, project.picEmail && `P.I.C: ${project.picEmail}`, `${activities.length} กิจกรรม`]
                  .filter(Boolean).join(" · ")}
              </p>
              <p>
                {formatDate(project.startDate)} – {formatDate(project.endDate)} · งบ {formatCurrency(spend.budget)} ·{" "}
                <span className={`nxbg-tone ${STATUS_META[project.status].tone}`}>{STATUS_META[project.status].label}</span>
              </p>
              {project.note && <p className="note">หมายเหตุ: {project.note}</p>}
              {canEditPlan && (
                <button type="button" className="nxbg-btn" onClick={() => setEditingProject(true)} disabled={pending}>
                  <Pencil aria-hidden /> แก้ไขโครงการ
                </button>
              )}
            </section>

            <section className="nx-card">
              <div className="nxbg-head">
                <h2>ขั้นของเอกสารโครงการ</h2>
                {locked && <span className="nxbg-tone ok"><Lock width={14} height={14} aria-hidden /> อนุมัติแล้ว — แผนถูกล็อก</span>}
              </div>
              <ol className="nxbp-steps" aria-label="สถานะเอกสาร">
                {docSteps.map((s, i) => (
                  <li key={s.key} className={s.state === "active" ? "done cur" : s.state === "done" ? "done" : undefined}>
                    <span className="nxbp-step" aria-current={s.state === "active" ? "step" : undefined}>
                      <i>{s.state === "done" ? <Check width={14} height={14} aria-hidden /> : i + 1}</i>
                      {s.state === "done" && <span className="sr-only">ผ่านแล้ว: </span>}
                      {s.label}
                    </span>
                  </li>
                ))}
              </ol>
              <div className="nxpj-signs">
                <SignSlot role="ผู้จัดทำ (Prepared)" email={project.preparedByEmail} at={project.preparedAt} />
                <SignSlot role="ผู้ตรวจสอบ/อนุมัติ (Reviewed)" email={project.reviewedByEmail ?? project.approvedByEmail} at={project.reviewedAt ?? project.approvedAt} />
              </div>
              <div className="nxpj-acts">
                <p>{flowHint}</p>
                {locked ? (
                  <>
                    {pendingChange ? (
                      <span className="nxbg-tone warn">มีคำขอแก้ไขรอพิจารณา</span>
                    ) : canWrite && (
                      <button type="button" className="nxbg-btn" onClick={() => setChangeOpen(true)} disabled={pending}>
                        <FilePenLine aria-hidden /> ขอแก้ไขโครงการ
                      </button>
                    )}
                    {canApprove && (
                      <button type="button" className="nxbg-btn" onClick={() => setStatus("reviewing")} disabled={pending}>
                        <Undo2 aria-hidden /> ปลดล็อกกลับไปตรวจสอบ
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {canWrite && project.docStatus === "draft" && (
                      <button type="button" className="nxbg-btn solid" onClick={() => setStatus("submitted")} disabled={pending}>ส่งจัดทำ <ArrowRight aria-hidden /></button>
                    )}
                    {canWrite && project.docStatus === "submitted" && (
                      <button type="button" className="nxbg-btn solid" onClick={() => setStatus("reviewing")} disabled={pending}>ส่งตรวจสอบ <ArrowRight aria-hidden /></button>
                    )}
                    {canApprove && project.docStatus !== "draft" && (
                      <button type="button" className={`nxbg-btn${approveSolid ? " solid" : ""}`} onClick={() => setStatus("approved")} disabled={pending}>
                        <Check aria-hidden /> อนุมัติ
                      </button>
                    )}
                    {canWrite && project.docStatus !== "draft" && (
                      <button type="button" className="nxbg-btn" onClick={() => setStatus("draft")} disabled={pending}>
                        <Undo2 aria-hidden /> ตีกลับเป็นร่าง
                      </button>
                    )}
                  </>
                )}
              </div>
              {pendingChange && (
                <div className="nxbg-banner" style={{ marginTop: 14 }}>
                  <span className="nxbg-tone warn">คำขอแก้ไขที่รอพิจารณา</span>
                  <span>{pendingChange.reason}</span>
                  <small>โดย {pendingChange.requestedByEmail} · {formatDate(pendingChange.requestedAt)}</small>
                </div>
              )}
            </section>
          </div>

          {/* KPI — ทุกตัวมีสูตรและตัวเลขดิบกำกับ ให้ผู้ใช้เถียงตัวเลขได้ */}
          <div className="nxpj-kpi">
            <div className="nxbg-cell">
              <span>% Result — ผลจริง</span>
              <b>{progress.resultPct}%</b>
              <small>
                {progress.usesManual ? "กรอกมือ (ยังไม่มีกิจกรรมย่อย)" : `ทำจริง ${progress.actualCount} ÷ แผน ${progress.plannedCount} สัปดาห์`}
                {" · "}
                <span className={`nxbg-tone ${toneClass(progress.tone)}`}>{toneMark(progress.tone)}{varianceLabel(progress.tone, progress.variancePct)}</span>
              </small>
            </div>
            <div className="nxbg-cell">
              <span>% Plan — ณ วันนี้</span>
              <b>{progress.planPct}%</b>
              <small>ผ่านมาแล้ว {progress.plannedElapsedCount} ÷ แผน {progress.plannedCount} สัปดาห์</small>
            </div>
            <div className={`nxbg-cell${progress.delayPct > 0 ? "" : " z"}`}>
              <span>{progress.delayPct > 0 && <i className="s-late" />}% Delay</span>
              <b>{progress.delayPct}%</b>
              <small>{progress.delayPct > 0 ? `ตามหลังแผน ${progress.missedCount} สัปดาห์` : "ไม่ตามหลังแผน"}</small>
            </div>
            <div className="nxbg-cell">
              <span>{progress.needsReviewCount > 0 && <i className="s-late" />}กิจกรรมเสร็จ</span>
              <b>{progress.activitiesDone}/{progress.activitiesTotal}</b>
              <small>
                {progress.needsReviewCount > 0 ? `ต้องตรวจสอบ ${progress.needsReviewCount} กิจกรรม`
                  : progress.activitiesTotal > 0 ? "ไม่มีกิจกรรมที่ต้องตรวจสอบ" : "ยังไม่มีกิจกรรม"}
              </small>
            </div>
          </div>

          {/* งบ vs ใช้จริง — แกนที่ต้นแบบไม่มี */}
          <section className="nx-card">
            <div className="nxbg-head">
              <h2>งบประมาณเทียบการใช้จริง</h2>
              <Link className="nxbg-more" href={`/budget/expenses?y=${project.fiscalYearBE}`}>ไปหน้าบันทึกเบิกจ่าย <ArrowRight aria-hidden /></Link>
            </div>
            <div className="nxbg-track" style={{ marginTop: 14 }} role="img"
              aria-label={`งบ ${formatCurrency(spend.budget)} จ่ายจริง ${formatCurrency(spend.paid)} จองแล้ว ${formatCurrency(spend.committed)}`}>
              <i className="nxbg-paid" style={{ width: `${(paidInBudget / barScale) * 100}%` }} />
              <i className="nxbg-hold" style={{ width: `${(Math.max(0, Math.min(used, spend.budget) - paidInBudget) / barScale) * 100}%` }} />
              <i className="nxbg-over" style={{ width: `${(Math.max(0, used - spend.budget) / barScale) * 100}%` }} />
            </div>
            <div className="nxpj-money">
              <div><span><i className="nxbg-lg-p" />งบตั้งไว้</span><b>{formatCurrency(spend.budget)}</b></div>
              <div><span><i className="nxbg-hold" />จองงบแล้ว (PO)</span><b>{formatCurrency(spend.committed)}</b></div>
              <div><span><i className="nxbg-paid" />จ่ายจริง (Invoice)</span><b>{formatCurrency(spend.paid)}</b></div>
              <div><span>คงเหลือ</span><b className={remaining < 0 ? "neg" : undefined}>{formatCurrency(remaining)}</b></div>
            </div>
            <p className="nx-note">
              ใช้งบไปแล้ว {usedPct}% ขณะที่ความคืบหน้าอยู่ที่ {progress.resultPct}%
              {spend.budget > 0 && usedPct > progress.resultPct + 10 && (
                <> — <span className="nxbg-tone warn">ใช้งบเร็วกว่างานที่ทำได้ ควรตรวจสอบ</span></>
              )}
            </p>
          </section>

          {/* ตารางรายสัปดาห์ — การ์ดทั้งใบ (หัว + ปุ่ม) อยู่ใน ProjectWeekGrid เพราะต้องไปเต็มจอด้วยกัน */}
          <ProjectWeekGrid
            activities={activities}
            yearCe={yearCe}
            nowMs={nowMs}
            canEdit={canEditPlan}
            canMarkByActivity={canMarkByActivity}
            locked={locked}
            onEdit={(a) => setEditing(a)}
            onDelete={(a) => setConfirmDel(a)}
            onChanged={() => router.refresh()}
            headActions={canEditPlan && (
              <button type="button" className="nxbg-btn" onClick={() => setEditing("new")} disabled={pending}>
                <Plus aria-hidden /> เพิ่มกิจกรรม
              </button>
            )}
          />

          <div className="nxpj-two">
            <ProjectIssuesCard projectId={project.id} issues={issues} canWrite={canWrite} isDelayed={progress.tone === "behind"} />
            <ProjectAttachmentsPanel projectId={project.id} attachments={attachments} canWrite={canWrite} />
          </div>

          {/* Trend รายเดือน — มีเฉพาะโครงการที่มีกิจกรรมจริง เพราะโครงการที่ยังใช้ progress กรอกมือ
              ไม่มีข้อมูลรายสัปดาห์ให้สะสมเป็นเส้นได้ */}
          {!progress.usesManual && progress.plannedCount > 0 && (
            <section className="nx-card">
              <div className="nxbg-head"><h2>Trend % Result รายเดือน</h2></div>
              <TrendChart data={trend} nowMonth={nowMonth} />
              <div className="nx-lgd">
                <span><i className="nxbg-lg-plan" />แผนสะสม</span>
                <span><i className="nxbg-lg-paid" />ผลจริงสะสม</span>
              </div>
              <p className="nx-note">
                สะสมถึงสิ้นเดือนนั้น ๆ · ทั้งสองเส้นหารด้วยสัปดาห์ตามแผนทั้งหมด ({progress.plannedCount} สัปดาห์) จึงเทียบกันได้ตรง ๆ
              </p>
            </section>
          )}

          {/* ปิดโครงการ + บทเรียนที่ได้ — โผล่เฉพาะ status=done (โครงการที่ทำเสร็จแล้วจริง) บังคับกรอก
              ครบ 3 ช่องเฉพาะตอนจะย้าย docStatus → approved (ดู setProjectDocStatus) ไม่บังคับตอนอื่น */}
          {project.status === "done" && (
            <section className="nx-card">
              <div className="nxbg-head">
                <h2>ปิดโครงการ + บทเรียนที่ได้</h2>
                {canWrite && (
                  <button type="button" className={`nxbg-btn${project.closedAt ? "" : " solid"}`} onClick={() => setClosureOpen(true)} disabled={pending}>
                    {project.closedAt ? "แก้ไขสรุปปิดโครงการ" : "บันทึกสรุปปิดโครงการ"}
                  </button>
                )}
              </div>
              {project.closedAt ? (
                <>
                  <div className="nxpj-close">
                    <div><span>สรุปผล</span>{project.closureSummary || "—"}</div>
                    <div><span>ปัญหา/อุปสรรค</span>{project.closureIssues || "—"}</div>
                    <div><span>ข้อเสนอแนะครั้งต่อไป</span>{project.closureNextStep || "—"}</div>
                  </div>
                  <p className="nx-note">บันทึกโดย {project.closedByEmail ?? "—"} · {formatDate(project.closedAt)}</p>
                </>
              ) : (
                <p className="nxbg-empty">
                  ยังไม่ได้บันทึกสรุปปิดโครงการ — ต้องกรอกให้ครบก่อนกดอนุมัติเอกสาร (KPI Y1 นับเฉพาะโครงการที่เสร็จแล้ว + เอกสารอนุมัติแล้ว)
                </p>
              )}
            </section>
          )}
        </div>
      </div>

      {/* หน้าต่างทั้งหมดวาดนอก .nxbg (portal ออกนอก .nasx เอง) — รวมตัวที่เปิดจากเมนู “…” ของกิจกรรมในตาราง */}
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
        <DialogContent className={`${NX_DLG} max-w-sm`}>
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

/** ช่องเซ็นชื่อ — วงกลมอักษรย่อแทนรูปโปรไฟล์ (ยังไม่มีระบบอัปโหลดรูป ใช้ 2 ตัวอักษรแรกของอีเมล ตามต้นแบบ Obeya) */
function SignSlot({ role, email, at }: { role: string; email: string | null; at: string | null }) {
  const initials = email ? email.split("@")[0].slice(0, 2).toUpperCase() : "–";
  return (
    <div className="nxpj-sign">
      <i className={email ? undefined : "none"} aria-hidden>{initials}</i>
      <span>{role}</span>
      <b>{email || "—"}</b>
      <span>{at ? formatDate(at) : "ยังไม่ได้ดำเนินการ"}</span>
    </div>
  );
}

function pctOf(n: number, d: number): number {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

/**
 * กราฟ Trend แผนสะสมเทียบผลจริงสะสม 12 เดือน — วาด SVG เองแบบเดียวกับ MonthChart ของแดชบอร์ดงบ
 * (วัดความกว้างจริงแล้ววาด viewBox 1:1 · สีมาจากคลาสของ .nxbg-chart ไม่ใส่ var() ใน attribute)
 * เส้นแผนวิ่งจนจบปี · เส้นผลจริงวาดถึงเดือนปัจจุบัน (ปีอื่นที่ไม่ใช่ปีนี้วาดครบ 12 เดือน)
 */
function TrendChart({ data, nowMonth }: { data: { planPct: number; actualPct: number }[]; nowMonth: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const H = w < 520 ? 210 : 250, L = 52, RP = 10, T = 12, B = 30;
  const cw = Math.max(1, (w - L - RP) / 12), ph = H - T - B;
  const yTop = Math.max(100, ...data.map((d) => Math.max(d.planPct, d.actualPct)));
  const X = (i: number) => L + (i + 0.5) * cw;
  const Y = (v: number) => T + ph - (v / yTop) * ph;
  const every = cw < 24 ? 3 : cw < 38 ? 2 : 1;
  const n = nowMonth === null ? 12 : nowMonth + 1; // จำนวนเดือนที่วาดเส้นผลจริง
  const last = data[n - 1];
  const labelLeft = n > 2;
  const pts = (vals: number[]) => vals.map((v, i) => `${X(i)},${Y(v)}`).join(" ");

  return (
    <div ref={box} className="nxbg-chart" role="img" style={{ minHeight: H }}
      aria-label={`กราฟแผนสะสมเทียบผลจริงสะสมรายเดือน ${data.map((d, i) => `${MONTHS_TH[i]} แผน ${d.planPct}%${i < n ? ` ผลจริง ${d.actualPct}%` : ""}`).join(" · ")}`}>
      {w > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((k) => {
            const v = (yTop / 4) * k;
            return (
              <g key={k}>
                <line className="g" x1={L} x2={w - RP} y1={Y(v)} y2={Y(v)} />
                <text x={L - 8} y={Y(v) + 4} textAnchor="end">{Math.round(v)}%</text>
              </g>
            );
          })}
          {MONTHS_TH.map((m, i) => (i % every === 0 ? <text key={m} x={X(i)} y={H - 8} textAnchor="middle">{m}</text> : null))}
          {nowMonth !== null && <line className="now" x1={X(nowMonth)} x2={X(nowMonth)} y1={T} y2={T + ph} />}
          <polyline className="lp" points={pts(data.map((d) => d.planPct))} />
          <polyline className="la" points={pts(data.slice(0, n).map((d) => d.actualPct))} />
          <circle className="dot" cx={X(n - 1)} cy={Y(last.actualPct)} r={4.5} />
          <text className="dl" x={X(n - 1) + (labelLeft ? -10 : 10)} y={Math.max(T + 12, Y(last.actualPct) - 10)} textAnchor={labelLeft ? "end" : "start"}>
            ผลจริง {last.actualPct}%
          </text>
          <text className="dl p" x={w - RP - 2} y={Math.min(T + ph - 4, Y(data[11].planPct) + 18)} textAnchor="end">แผนสะสม</text>
          {/* แถบรับเมาส์รายเดือน — ชี้แล้วอ่านค่าของเดือนนั้นได้ (แทน tooltip ของกราฟเดิม) */}
          {data.map((d, i) => (
            <rect key={i} className="hit" x={L + i * cw} y={T} width={cw} height={ph + B}>
              <title>{`${MONTHS_TH[i]} · แผนสะสม ${d.planPct}%${i < n ? ` · ผลจริงสะสม ${d.actualPct}%` : ""}`}</title>
            </rect>
          ))}
        </svg>
      )}
    </div>
  );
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
      <DialogContent className={`${NX_DLG} max-w-lg`}>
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
      <DialogContent className={`${NX_DLG} max-w-md`}>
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
      <DialogContent className={`${NX_DLG} max-w-lg`}>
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
