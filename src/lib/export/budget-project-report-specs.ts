import type { ReportSpec } from "./report-document";
import type { PreparedBy } from "./report-specs";
import { ORG } from "./pdf-theme";
import { formatCurrency, formatDate } from "@/lib/utils";
import { beToCe, currentSlot, SLOTS_PER_YEAR } from "@/lib/utils/project-weeks";
import { activityProgress, projectProgress, portfolioProgress, projectTimelineRuns, varianceLabel, type ActivityInput, type ProgressTone } from "@/lib/budget-project-progress";
import type { BudgetProjectStatus, BudgetDocStatus, BudgetProjectIssueStatus } from "@prisma/client";

/**
 * PDF report builders สำหรับโมดูลโครงการงบประมาณ — pure, ตาม pattern เดียวกับ report-specs.ts
 * (buildLifecycleSpec/buildMttrSpec ฯลฯ) เพื่อให้ทั้งระบบมี "จุดเดียวที่แปลงข้อมูลเป็น ReportSpec"
 *
 * ⚠️ ตัวเลข %Result/%Plan/%Delay คำนวณซ้ำที่นี่ด้วย projectProgress()/activityProgress() ตัวเดียวกับ
 * ที่หน้าเว็บใช้ (ProjectBoard, ProjectsGanttClient) แทนที่จะรับตัวเลขสำเร็จรูปมาจากผู้เรียก — กันไม่ให้
 * PDF กับหน้าเว็บคำนวณคนละสูตรแล้วตัวเลขไม่ตรงกันในอนาคตถ้าใครแก้สูตรแค่จุดเดียว
 */

const STATUS_LABEL: Record<BudgetProjectStatus, string> = {
  pending: "รอเริ่ม", in_progress: "กำลังทำ", done: "เสร็จแล้ว", delayed: "ล่าช้า",
};
const ISSUE_STATUS_LABEL: Record<BudgetProjectIssueStatus, string> = {
  ongoing: "กำลังแก้", closed: "ปิดแล้ว", delayed: "ค้าง/ล่าช้า",
};
const DOC_STATUS_LABEL: Record<BudgetDocStatus, string> = {
  draft: "ร่าง", submitted: "จัดทำ", reviewing: "ตรวจสอบ", approved: "อนุมัติ",
};

function toneOfProgress(t: ProgressTone): "ok" | "warn" | "critical" | undefined {
  if (t === "behind") return "warn";
  if (t === "ahead" || t === "on-track") return "ok";
  return undefined; // not-started/no-plan — ไม่ใช่เรื่องดีหรือแย่ ไม่ต้องย้อมสี
}

// ────────────────────────────────────────────────────────────────────────────
// รายงานสรุปโครงการเดี่ยว — จากหน้า /budget/projects/[id]
// ────────────────────────────────────────────────────────────────────────────

export type BudgetProjectSpecActivity = {
  id: number; name: string; detail: string | null; picEmail: string | null;
  startDate: string; targetDate: string; actualSlots: number[];
};
export type BudgetProjectSpecIssue = {
  problem: string; countermeasure: string | null; status: BudgetProjectIssueStatus;
  startDate: string | null; targetDate: string | null; responsibleEmail: string | null;
};

export type BudgetProjectSpecInput = {
  id: number;
  name: string; team: string | null; picEmail: string | null; departmentName: string | null;
  fiscalYearBE: number; startDate: string; endDate: string; manualProgress: number;
  status: BudgetProjectStatus; docStatus: BudgetDocStatus;
  activities: BudgetProjectSpecActivity[];
  issues: BudgetProjectSpecIssue[];
  spend: { budget: number; committed: number; paid: number };
  /** สรุปปิดโครงการ + บทเรียนที่ได้ (PDCA) — กรอกครบทั้ง 3 ช่องบังคับก่อนอนุมัติเมื่อ status=done
   *  (ดู setProjectDocStatus) null เมื่อยังไม่ได้ปิดโครงการ (wayfinder ticket #17 — เดิมกรอกในเว็บ
   *  อย่างเดียว ไม่เคยขึ้นกระดาษเลย) */
  closure: { summary: string; issues: string; nextStep: string; closedByEmail: string | null; closedAt: string | null } | null;
  now: Date;
  generatedAt?: string;
  preparedBy?: PreparedBy;
};

export function buildBudgetProjectSpec(input: BudgetProjectSpecInput): ReportSpec {
  const yearCe = beToCe(input.fiscalYearBE);
  const activityInputs: ActivityInput[] = input.activities.map((a) => ({
    id: a.id, name: a.name, startDate: a.startDate, targetDate: a.targetDate, actualSlots: a.actualSlots,
  }));
  const progress = projectProgress({
    startDate: input.startDate, endDate: input.endDate, manualProgress: input.manualProgress,
    activities: activityInputs, yearCe, now: input.now,
  });
  const rows = input.activities.map((a, i) => {
    const ap = activityProgress(activityInputs[i], yearCe, input.now);
    const meta = input.activities.find((x) => x.id === ap.id);
    return { ap, meta: meta! };
  });

  const remaining = input.spend.budget - input.spend.committed - input.spend.paid;
  const spentPct = input.spend.budget > 0 ? Math.round(((input.spend.committed + input.spend.paid) / input.spend.budget) * 100) : 0;

  const callouts: ReportSpec["callouts"] = [];
  if (progress.needsReviewCount > 0) {
    callouts.push({ tone: "warn", text: `มี ${progress.needsReviewCount} จาก ${progress.activitiesTotal} กิจกรรมที่ต้องตรวจสอบ — ยังไม่บันทึกผลจริงหลังเลยกำหนด หรือมีผลจริงอยู่นอกช่วงที่วางแผนไว้` });
  }
  if (progress.tone === "behind" && input.issues.length === 0) {
    callouts.push({ tone: "warn", text: "โครงการนี้ต่ำกว่าแผน แต่ยังไม่มีการบันทึกปัญหาและมาตรการแก้ (Problem & Countermeasure)" });
  }
  if (input.spend.budget > 0 && spentPct > progress.resultPct + 10) {
    callouts.push({ tone: "warn", text: `ใช้งบไปแล้ว ${spentPct}% ขณะที่ความคืบหน้าอยู่ที่ ${progress.resultPct}% — ใช้งบเร็วกว่างานที่ทำได้จริง ควรตรวจสอบ` });
  }

  return {
    title: `รายงานสรุปโครงการ — ${input.name}`,
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: `budget-project-${input.id}`,
    preparedBy: input.preparedBy,
    filterSummary: [
      `ปีงบ ${input.fiscalYearBE}`,
      input.team || input.departmentName,
      input.picEmail ? `P.I.C: ${input.picEmail}` : null,
      `เอกสาร: ${DOC_STATUS_LABEL[input.docStatus]}`,
    ].filter(Boolean).join(" · "),
    logo: true,
    kpis: [
      { label: "% Result — Actual", value: `${progress.resultPct}%`, delta: varianceLabel(progress.tone, progress.variancePct), tone: toneOfProgress(progress.tone) },
      { label: "% Plan — ณ วันที่ออกรายงาน", value: `${progress.planPct}%`, delta: `ผ่านมาแล้ว ${progress.plannedElapsedCount}/${progress.plannedCount} สัปดาห์` },
      { label: "% Delay", value: `${progress.delayPct}%`, tone: progress.delayPct > 0 ? "warn" : "ok" },
      { label: "งบตั้งไว้", value: formatCurrency(input.spend.budget) },
      { label: "ใช้จริง (จอง+จ่าย)", value: formatCurrency(input.spend.committed + input.spend.paid), delta: `${spentPct}% ของงบ`, tone: remaining < 0 ? "critical" : undefined },
      { label: "กิจกรรมเสร็จตามแผน", value: `${progress.activitiesDone}/${progress.activitiesTotal}` },
    ],
    callouts,
    charts: progress.usesManual ? [] : [
      { type: "ranked", heading: "% Result ต่อกิจกรรม", items: rows.map((r) => ({ name: r.ap.name, count: r.ap.resultPct })), topN: 12 },
      { type: "donut", heading: "งบประมาณ", items: [
        { name: "จองงบ (PO)", count: Math.max(0, input.spend.committed) },
        { name: "จ่ายจริง (Invoice)", count: Math.max(0, input.spend.paid) },
        { name: "คงเหลือ", count: Math.max(0, remaining) },
      ] },
    ],
    tables: [
      {
        heading: "กิจกรรม",
        columns: ["กิจกรรม", "P.I.C", "ช่วงเวลา", "แผน (สัปดาห์)", "ผลจริง", "%Result", "%Plan", "สถานะ"],
        colFlex: [2.6, 1.4, 1.8, 0.9, 0.9, 0.8, 0.8, 1.1],
        rows: rows.map(({ ap, meta }) => [
          ap.name, meta.picEmail || "-",
          `${formatDate(meta.startDate)} – ${formatDate(meta.targetDate)}`,
          String(ap.plannedCount), String(ap.actualCount),
          `${ap.resultPct}%`, `${ap.planPct}%`,
          ap.needsReview ? "ต้องตรวจสอบ" : ap.complete ? "เสร็จตามแผน" : ap.actualCount > 0 ? "กำลังทำ" : "ยังไม่เริ่ม",
        ]),
      },
      ...(input.issues.length > 0 ? [{
        heading: "ปัญหา & มาตรการแก้ (Problem & Countermeasure)",
        columns: ["ปัญหา", "มาตรการแก้", "สถานะ", "เริ่ม", "เป้าหมาย", "ผู้รับผิดชอบ"],
        colFlex: [2.6, 2.6, 1, 1, 1, 1.4],
        rows: input.issues.map((i) => [
          i.problem, i.countermeasure || "-", ISSUE_STATUS_LABEL[i.status],
          i.startDate ? formatDate(i.startDate) : "-", i.targetDate ? formatDate(i.targetDate) : "-",
          i.responsibleEmail || "-",
        ]),
      }] : []),
      // PDCA (wayfinder ticket #17) — ตารางเดียวใช้แทน freeform text section ที่ ReportSpec ไม่รองรับ
      ...(input.closure ? [{
        heading: `สรุปปิดโครงการ + บทเรียนที่ได้ (PDCA)${input.closure.closedAt ? ` — ปิดเมื่อ ${formatDate(input.closure.closedAt)}` : ""}`,
        columns: ["หัวข้อ", "รายละเอียด"],
        colFlex: [1, 4],
        rows: [
          ["สรุปผล", input.closure.summary],
          ["ปัญหาอุปสรรค", input.closure.issues],
          ["ข้อเสนอแนะ", input.closure.nextStep],
          ...(input.closure.closedByEmail ? [["ปิดโดย", input.closure.closedByEmail]] : []),
        ],
      }] : []),
    ],
    appendix: true,
    appendixOrientation: "landscape",
  };
}

// ────────────────────────────────────────────────────────────────────────────
// รายชื่อโครงการแบบย่อ — จากหน้า /budget/projects
// ────────────────────────────────────────────────────────────────────────────

export type BudgetProjectListRow = {
  id: number; name: string; team: string | null; departmentName: string | null; picEmail: string | null;
  budget: number; startDate: string; endDate: string; manualProgress: number; status: BudgetProjectStatus;
  activities: { id: number; name: string; startDate: string; targetDate: string; actualSlots: number[] }[];
};

export function buildBudgetProjectListSpec(input: {
  fiscalYearBE: number; rows: BudgetProjectListRow[]; now: Date;
  generatedAt?: string; preparedBy?: PreparedBy;
}): ReportSpec {
  const yearCe = beToCe(input.fiscalYearBE);
  const computed = input.rows.map((r) => ({
    r, progress: projectProgress({
      startDate: r.startDate, endDate: r.endDate, manualProgress: r.manualProgress,
      activities: r.activities, yearCe, now: input.now,
    }),
  }));
  const portfolio = portfolioProgress(computed.map((c) => c.progress));

  const statusCounts = new Map<BudgetProjectStatus, number>();
  for (const r of input.rows) statusCounts.set(r.status, (statusCounts.get(r.status) ?? 0) + 1);

  return {
    title: "รายชื่อโครงการ IT",
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "budget-projects-list",
    preparedBy: input.preparedBy,
    filterSummary: `ปีงบ ${input.fiscalYearBE} · ${input.rows.length} โครงการ`,
    logo: true,
    kpis: [
      { label: "โครงการทั้งหมด", value: String(input.rows.length) },
      { label: "งบรวม", value: formatCurrency(input.rows.reduce((s, r) => s + r.budget, 0)) },
      // ใช้ weightedResultPct ตัวเดียวกับรายงานภาพรวมพอร์ต (buildBudgetProjectPortfolioSpec) แทน
      // avgResultPct เดิม — 2 รายงานเคยโชว์สูตร %Result คนละแบบ ตัวเลข "ความคืบหน้ารวม" ไม่ตรงกัน
      // ข้ามหน้า (wayfinder ticket #17) ถ่วงน้ำหนักตามจำนวนสัปดาห์ถูกต้องกว่าเฉลี่ยเปล่า ๆ (โครงการ
      // เล็กไม่ควรมีน้ำหนักเท่าโครงการใหญ่)
      { label: "% Result ถ่วงน้ำหนัก", value: `${portfolio.weightedResultPct}%`, delta: varianceLabel(portfolio.tone, portfolio.variancePct), tone: toneOfProgress(portfolio.tone) },
      { label: "ล่าช้า", value: String(statusCounts.get("delayed") ?? 0), tone: (statusCounts.get("delayed") ?? 0) > 0 ? "warn" : "ok" },
    ],
    charts: [
      { type: "donut", heading: "สถานะโครงการ", items: (Object.keys(STATUS_LABEL) as BudgetProjectStatus[])
        .map((s) => ({ name: STATUS_LABEL[s], count: statusCounts.get(s) ?? 0 })) },
    ],
    table: {
      heading: "โครงการ",
      columns: ["โครงการ", "P.I.C / ทีม", "งบ", "ช่วงเวลา", "%Result", "%Plan", "สถานะ"],
      colFlex: [2.6, 1.8, 1.3, 1.8, 0.9, 0.9, 1.1],
      rows: computed.map(({ r, progress }) => [
        r.name, r.team || r.picEmail || r.departmentName || "-",
        formatCurrency(r.budget),
        `${formatDate(r.startDate)} – ${formatDate(r.endDate)}`,
        `${progress.resultPct}%`, `${progress.planPct}%`,
        STATUS_LABEL[r.status],
      ]),
    },
    appendix: true,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// รายงานภาพรวมพอร์ตทั้งปี — จากหน้า /budget/projects/gantt
// ────────────────────────────────────────────────────────────────────────────

export type BudgetPortfolioProject = {
  id: number; name: string; team: string | null; picEmail: string | null;
  status: BudgetProjectStatus; budget: number; startDate: string; endDate: string;
  manualProgress: number; issueCount: number;
  activities: { id: number; name: string; startDate: string; targetDate: string; actualSlots: number[] }[];
  /** จองแล้ว(ยังไม่จ่าย)/จ่ายจริง ของโครงการนี้ — คำนวณผ่าน src/lib/budget-expense-totals.ts ที่ผู้เรียก
   *  (wayfinder ticket #17 — เดิมพอร์ตไม่มีตัวเลขจ่ายจริงเลย มีแค่งบตามแผน) */
  spend: { committed: number; paid: number };
};

export function buildBudgetProjectPortfolioSpec(input: {
  fiscalYearBE: number; projects: BudgetPortfolioProject[]; now: Date;
  generatedAt?: string; preparedBy?: PreparedBy;
}): ReportSpec {
  const yearCe = beToCe(input.fiscalYearBE);
  const computed = input.projects.map((p) => ({
    p, progress: projectProgress({
      startDate: p.startDate, endDate: p.endDate, manualProgress: p.manualProgress,
      activities: p.activities, yearCe, now: input.now,
    }),
  }));
  const portfolio = portfolioProgress(computed.map((c) => c.progress));
  const activityCount = input.projects.reduce((s, p) => s + p.activities.length, 0);
  const issueCount = input.projects.reduce((s, p) => s + p.issueCount, 0);
  // แท่งไทม์ไลน์รายสัปดาห์ต่อโครงการ — projectTimelineRuns() ตัวเดียวกับที่ ProjectsGanttClient ใช้
  // วาดบนจอ (wayfinder ticket #43: reuse ของเดิม ไม่คำนวณ plan/actual runs ซ้ำที่นี่) ไม่ cap จำนวน
  // แถวตามที่ยืนยันไว้ — โครงการเยอะแค่ไหนก็ขึ้นครบ react-pdf จะแบ่งหน้าให้เองตามปกติ
  const nowSlot = currentSlot(input.now, yearCe);
  const timelineRows = computed.map(({ p, progress }) => {
    const { planRuns, actualRuns } = projectTimelineRuns({ startDate: p.startDate, endDate: p.endDate, progress, yearCe });
    return { name: p.name, planRuns, actualRuns, resultPct: progress.resultPct, planPct: progress.planPct };
  });

  const statusCounts = new Map<BudgetProjectStatus, number>();
  for (const p of input.projects) statusCounts.set(p.status, (statusCounts.get(p.status) ?? 0) + 1);

  const behindProjects = computed.filter((c) => c.progress.tone === "behind");
  const totalBudget = input.projects.reduce((s, p) => s + p.budget, 0);
  const totalCommitted = input.projects.reduce((s, p) => s + p.spend.committed, 0);
  const totalPaid = input.projects.reduce((s, p) => s + p.spend.paid, 0);
  const totalObligated = totalCommitted + totalPaid;

  return {
    title: "รายงานภาพรวมโครงการ IT ทั้งปี",
    org: ORG,
    generatedAt: input.generatedAt,
    docSlug: "budget-projects-portfolio",
    preparedBy: input.preparedBy,
    filterSummary: `ปีงบ ${input.fiscalYearBE} · ${input.projects.length} โครงการ · ${activityCount} กิจกรรม`,
    logo: true,
    kpis: [
      { label: "โครงการทั้งหมด", value: String(input.projects.length), delta: `${activityCount} กิจกรรม` },
      { label: "% Result ถ่วงน้ำหนัก", value: `${portfolio.weightedResultPct}%`, delta: `ทำจริง ${portfolio.totalActual}/${portfolio.totalPlanned} สัปดาห์` },
      { label: "% Plan ณ วันนี้", value: `${portfolio.weightedPlanPct}%`, delta: varianceLabel(portfolio.tone, portfolio.variancePct), tone: toneOfProgress(portfolio.tone) },
      { label: "ต้องตรวจสอบ", value: String(portfolio.needsReviewCount), tone: portfolio.needsReviewCount > 0 ? "warn" : "ok" },
      { label: "งบรวม", value: formatCurrency(totalBudget) },
      // จองแล้ว(ยังไม่จ่าย) ตามนิยาม encumbrance accounting (ticket #14) ไม่รวม paid — รวมสองยอด
      // เข้าด้วยกัน (totalObligated) ถึงจะเทียบกับ totalBudget ได้ถูกต้อง
      { label: "ใช้จริง (จอง+จ่าย)", value: formatCurrency(totalObligated), delta: totalBudget > 0 ? `${Math.round((totalObligated / totalBudget) * 100)}% ของงบรวม` : undefined, tone: totalObligated > totalBudget ? "critical" : undefined },
      { label: "ปัญหาค้าง", value: String(issueCount), tone: issueCount > 0 ? "warn" : "ok" },
    ],
    callouts: behindProjects.length > 0 ? [
      { tone: "warn", text: `มี ${behindProjects.length} โครงการต่ำกว่าแผน: ${behindProjects.slice(0, 5).map((c) => c.p.name).join(", ")}${behindProjects.length > 5 ? " ฯลฯ" : ""}` },
    ] : [],
    charts: [
      { type: "ranked", heading: "% Result ต่อโครงการ", items: computed.map((c) => ({ name: c.p.name, count: c.progress.resultPct })), topN: 15 },
      { type: "donut", heading: "สถานะโครงการ", items: (Object.keys(STATUS_LABEL) as BudgetProjectStatus[])
        .map((s) => ({ name: STATUS_LABEL[s], count: statusCounts.get(s) ?? 0 })) },
      { type: "timeline", heading: "ไทม์ไลน์โครงการ (รายสัปดาห์)", slotsPerYear: SLOTS_PER_YEAR, nowSlot, rows: timelineRows },
    ],
    table: {
      heading: "โครงการทั้งหมด",
      columns: ["โครงการ", "P.I.C / ทีม", "งบ", "ใช้จริง (จอง+จ่าย)", "ช่วงเวลา", "%Result", "%Plan", "สถานะ", "ปัญหาค้าง"],
      colFlex: [2.2, 1.4, 1.1, 1.2, 1.6, 0.8, 0.8, 1, 0.8],
      rows: computed.map(({ p, progress }) => [
        p.name, p.team || p.picEmail || "-",
        formatCurrency(p.budget),
        formatCurrency(p.spend.committed + p.spend.paid),
        `${formatDate(p.startDate)} – ${formatDate(p.endDate)}`,
        `${progress.resultPct}%`, `${progress.planPct}%`,
        STATUS_LABEL[p.status],
        p.issueCount > 0 ? String(p.issueCount) : "-",
      ]),
    },
    appendix: true,
    appendixOrientation: "landscape",
  };
}
