/**
 * ตรรกะจัดหน้าของแดชบอร์ดงบประมาณ (/budget) — pure ไม่มี React/Prisma เพื่อเขียนเทสต์ได้
 *
 * ไฟล์นี้ **ไม่คำนวณยอดเงินหรือ % ความคืบหน้าเอง** — ยอดมาจาก aggregateBudgetSummary()
 * (budget-aggregate-compute.ts) และ % มาจาก projectProgress() (budget-project-progress.ts) เสมอ
 * ที่นี่มีแค่: สัดส่วนของแท่ง รายการ "ต้องดู" เดือนปัจจุบันของปีงบที่ดู และสเกลแกนกราฟ
 */

import type { ProgressTone } from "@/lib/budget-project-progress";
import type { WeekRun } from "@/lib/utils/project-weeks";

export type DashProjectStatus = "pending" | "in_progress" | "done" | "delayed";

export type DashCategory = { id: number; name: string; plan: number; committed: number; paid: number };

export type DashProject = {
  id: number;
  name: string;
  budget: number;
  /** ยอดเบิกจ่ายที่ผูกกับโครงการนี้ (จองแล้ว + จ่ายจริง) */
  spent: number;
  status: DashProjectStatus;
  resultPct: number;
  planPct: number;
  tone: ProgressTone;
  /** ข้อความเทียบแผนจาก varianceLabel() */
  label: string;
  usesManual: boolean;
  activitiesTotal: number;
  activitiesDone: number;
  openIssues: number;
  planRuns: WeekRun[];
  actualRuns: WeekRun[];
};

export type BudgetDashboardData = {
  year: number;
  /** null = ปีนี้ยังไม่มีเอกสารแผนงบ */
  planStatus: string | null;
  /** เดือนล่าสุดที่ถึงแล้วของปีงบที่ดู: 0–11 · 11 = ปีที่ผ่านไปแล้ว · -1 = ปีที่ยังไม่ถึง */
  nowMonth: number;
  /** ช่องสัปดาห์ของวันนี้ (0–47) — null เมื่อไม่ได้ดูปีปัจจุบัน */
  nowSlot: number | null;
  planByMonth: number[];
  committedByMonth: number[];
  paidByMonth: number[];
  categories: DashCategory[];
  projects: DashProject[];
  pendingChangeRequests: number;
  portfolio: { avgResultPct: number; avgPlanPct: number; variancePct: number };
};

export const sum = (a: number[]): number => a.reduce((s, v) => s + v, 0);

export const pctOf = (n: number, d: number): number => (d ? Math.round((n / d) * 100) : 0);

export function cumulative(a: number[]): number[] {
  let s = 0;
  return a.map((v) => (s += v));
}

/** เดือนล่าสุดที่ถึงแล้วของปีงบ (พ.ศ.) ที่ดู เทียบกับวันนี้ตามเวลาไทย (`yyyy-mm-dd`) */
export function monthIndexForYear(yearBE: number, todayISO: string): number {
  const [y, m] = todayISO.split("-").map(Number);
  const yearCe = yearBE - 543;
  if (yearCe < y) return 11;
  if (yearCe > y) return -1;
  return m - 1;
}

/**
 * สัดส่วนของแท่ง "ใช้ไปเทียบงบ" (ใช้ทั้งเส้นงบทั้งปีและแท่งในแถวหมวด)
 * สเกล = ค่าที่มากกว่าระหว่างงบกับยอดใช้ → ส่วนที่เกินงบเป็นท่อนสีแดงต่อท้าย ไม่ล้นราง
 */
export function usageBar(plan: number, committed: number, paid: number): { paidW: number; holdW: number; overW: number; scale: number } {
  const used = committed + paid;
  const scale = Math.max(plan, used) || 1;
  const paidIn = Math.min(paid, plan);
  const usedIn = Math.min(used, plan);
  return {
    paidW: (paidIn / scale) * 100,
    holdW: (Math.max(0, usedIn - paidIn) / scale) * 100,
    overW: (Math.max(0, used - plan) / scale) * 100,
    scale,
  };
}

export type BudgetLine = {
  plan: number; committed: number; paid: number; used: number; remaining: number; over: number;
  usedPct: number; paidPct: number; committedPct: number;
  /** งบตามแผนสะสมถึงสิ้นเดือนปัจจุบัน */
  planToDate: number;
  /** ตำแหน่งขีด "แผนถึงเดือนนี้" บนเส้น (%) — null เมื่อปีงบยังไม่ถึง */
  markPct: number | null;
  bar: ReturnType<typeof usageBar>;
  tone: "ok" | "watch" | "low";
};

export function budgetLine(d: Pick<BudgetDashboardData, "planByMonth" | "committedByMonth" | "paidByMonth" | "nowMonth">): BudgetLine {
  const plan = sum(d.planByMonth), committed = sum(d.committedByMonth), paid = sum(d.paidByMonth);
  const used = committed + paid, remaining = plan - used;
  const bar = usageBar(plan, committed, paid);
  const planToDate = sum(d.planByMonth.slice(0, d.nowMonth + 1));
  const usedPct = pctOf(used, plan);
  return {
    plan, committed, paid, used, remaining, over: Math.max(0, -remaining),
    usedPct, paidPct: pctOf(paid, plan), committedPct: pctOf(committed, plan),
    planToDate,
    markPct: d.nowMonth < 0 ? null : (planToDate / bar.scale) * 100,
    bar,
    tone: remaining < 0 ? "low" : usedPct >= 90 ? "watch" : "ok",
  };
}

export type TodoTone = "crit" | "warn" | "info";
export type TodoItem = { key: string; tone: TodoTone; tag: string; title: string; detail: string; href: string };

const DOC_LABEL: Record<string, string> = { draft: "ร่าง", submitted: "จัดทำ", reviewing: "ตรวจสอบ", approved: "อนุมัติแล้ว" };
export const docStatusLabel = (s: string | null): string => (s ? DOC_LABEL[s] ?? s : "ยังไม่มีแผน");

/**
 * เรื่องที่ต้องดู เรียงตามความเร่ง: เกินงบ → แผนยังไม่อนุมัติ → คำขอแก้ไขรอพิจารณา → โครงการช้ากว่าแผน → ปัญหายังไม่ปิด
 * `money` ส่งเข้ามาเพื่อให้รูปแบบจำนวนเงินตรงกับส่วนอื่นของหน้า (formatCurrency)
 */
export function buildTodo(d: BudgetDashboardData, money: (n: number) => string): TodoItem[] {
  const q = `?y=${d.year}`;
  const items: TodoItem[] = [];
  for (const c of d.categories) {
    const used = c.committed + c.paid;
    if (c.plan > 0 && used > c.plan) {
      items.push({
        key: `over-${c.id}`, tone: "crit", tag: "เกินงบ",
        title: `หมวด ${c.name} ใช้เกินงบ ${money(used - c.plan)}`,
        detail: `ใช้ไปแล้ว ${money(used)} / งบ ${money(c.plan)} (${pctOf(used, c.plan)}%)`,
        href: `/budget/expenses${q}`,
      });
    }
  }
  if (d.planStatus === null) {
    items.push({ key: "plan", tone: "warn", tag: "ยังไม่มีแผน", title: `ยังไม่ได้วางแผนงบปี ${d.year}`, detail: "ตัวเลขคงเหลือและ % ใช้ จะขึ้นเมื่อมีแผนงบ", href: `/budget/planning${q}` });
  } else if (d.planStatus !== "approved") {
    items.push({
      key: "plan", tone: "warn", tag: "รออนุมัติ",
      title: `แผนงบปี ${d.year} อยู่ขั้น "${docStatusLabel(d.planStatus)}"`,
      detail: `ยังไม่อนุมัติ · งบตามแผน ${money(sum(d.planByMonth))}`,
      href: `/budget/planning${q}`,
    });
  }
  if (d.pendingChangeRequests > 0) {
    items.push({
      key: "cr", tone: "warn", tag: "รอพิจารณา",
      title: `คำขอแก้ไขโครงการ ${d.pendingChangeRequests} รายการ`,
      detail: "โครงการที่อนุมัติแล้วแก้ไม่ได้จนกว่าจะพิจารณา",
      href: `/budget/projects/change-requests${q}`,
    });
  }
  for (const p of d.projects) {
    if (p.tone === "behind") {
      items.push({
        key: `behind-${p.id}`, tone: "warn",
        tag: p.status === "delayed" && p.openIssues === 0 ? "ล่าช้า ยังไม่มีมาตรการแก้" : "ช้ากว่าแผน",
        title: p.name, detail: `ผลจริง ${p.resultPct}% · แผน ${p.planPct}% · ${p.label}`,
        href: `/budget/projects/${p.id}`,
      });
    }
  }
  for (const p of d.projects) {
    if (p.openIssues > 0) {
      items.push({
        key: `issue-${p.id}`, tone: "info", tag: "ปัญหายังไม่ปิด",
        title: `${p.name} — ปัญหาที่ยังแก้อยู่ ${p.openIssues} เรื่อง`,
        detail: "เปิดดู Problem & Countermeasure ของโครงการ",
        href: `/budget/projects/${p.id}`,
      });
    }
  }
  return items;
}

/** สเกลแกน Y แบบ 4 ช่วง ที่ปลายบนเป็นเลขกลม (1 · 2 · 2.5 · 5 × 10ⁿ) */
export function niceScale(max: number): { step: number; top: number } {
  const raw = Math.max(max, 4); // ต่ำสุด 4 → ขั้นไม่ต่ำกว่า 1 บาท (ปีที่ยังไม่มีข้อมูลไม่ได้ป้ายแกนเป็นเศษ)
  const pow = Math.pow(10, Math.floor(Math.log10(raw / 4)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s * 4 >= raw) ?? 10 * pow;
  return { step, top: step * 4 };
}

/** ตัวเลขย่อบนแกนกราฟ: 1.5ล้าน · 250K */
export function shortBaht(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}ล้าน`;
  if (a >= 1000) return `${Math.round(n / 1000)}K`;
  return String(Math.round(n));
}

/**
 * โครงการที่ยังไม่มีกิจกรรม (กรอก % เอง) ไม่มีสัปดาห์ที่ติ๊กจริงให้วาด —
 * ประมาณแถบผลจริงเป็นช่วงต้นของแผนตาม % ที่กรอก (วาดเป็นลายขีด บอกว่าเป็นค่าประมาณ)
 */
export function estimatedRuns(planRuns: WeekRun[], resultPct: number): WeekRun[] {
  const total = planRuns.reduce((s, r) => s + (r.end - r.start + 1), 0);
  let left = Math.round((total * Math.max(0, Math.min(100, resultPct))) / 100);
  const out: WeekRun[] = [];
  for (const r of planRuns) {
    if (left <= 0) break;
    const len = Math.min(left, r.end - r.start + 1);
    out.push({ start: r.start, end: r.start + len - 1 });
    left -= len;
  }
  return out;
}
