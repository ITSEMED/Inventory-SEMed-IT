import { expenseNet, isCommittedExpense, isPaidExpense, totalObligated, type ExpenseAmountLike, type ExpenseStatusLike } from "@/lib/budget-expense-totals";

/**
 * ตรรกะสรุปแผน vs จ่ายจริง — pure ไม่มี Prisma/IO (แยกจาก budget-aggregate.ts ที่มี
 * `import "server-only"` เพื่อให้เทสต์ node:test ธรรมดา import ตรง ๆ ได้โดยไม่ throw — มิเรอร์
 * แพทเทิร์นเดียวกับ kpi/compute.ts (pure) คู่กับ kpi/load.ts (fetch) — wayfinder ticket #18)
 */

export const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;
export type MonthKey = (typeof MK)[number];

export type BudgetSummary = {
  year: number;
  planStatus: string | null;
  planByMonth: number[];   // 12 — งบตามแผน
  committedByMonth: number[]; // 12 — จองแล้ว เฉพาะยังไม่จ่าย (ดู isCommittedExpense) ตามเดือนเอกสาร
  paidByMonth: number[];   // 12 — จ่ายจริง (net เฉพาะ paid)
  // obligated = committed + paid เสมอ (ยอดใช้จ่ายรวมทั้งหมด) — ใช้เทียบเพดานงบ/คำนวณคงเหลือ/% ใช้
  // ห้ามใช้ committed เดี่ยว ๆ สำหรับกรณีนี้อีกตั้งแต่ ticket #14 (ดู budget-expense-totals.ts)
  categories: { id: number; nameTh: string; color: string; plan: number; committed: number; paid: number; obligated: number }[];
  totals: { plan: number; committed: number; paid: number; obligated: number };
};

export type BudgetCategoryLike = { id: number; nameTh: string; color: string };
export type BudgetLineLike = Record<MonthKey, unknown> & { categoryId: number };
export type ExpenseRow = ExpenseAmountLike & ExpenseStatusLike & { categoryId: number; date: Date | string };

/** เดือนปฏิทิน 0..11 จากวันที่ของ expense — รับทั้ง Date (จาก Prisma) และสตริง (จาก fixture เทสต์) */
function monthIndexOf(date: Date | string): number {
  return new Date(date).getMonth();
}

export function aggregateBudgetSummary(input: {
  year: number;
  planStatus: string | null;
  categories: BudgetCategoryLike[];
  planLines: BudgetLineLike[];
  expenses: ExpenseRow[];
}): BudgetSummary {
  const planByMonth = new Array(12).fill(0);
  const committedByMonth = new Array(12).fill(0);
  const paidByMonth = new Array(12).fill(0);
  const perCat = new Map<number, { plan: number; committed: number; paid: number }>();
  for (const c of input.categories) perCat.set(c.id, { plan: 0, committed: 0, paid: 0 });

  for (const l of input.planLines) {
    const agg = perCat.get(l.categoryId) ?? { plan: 0, committed: 0, paid: 0 };
    MK.forEach((k, i) => { const v = Number(l[k]); planByMonth[i] += v; agg.plan += v; });
    perCat.set(l.categoryId, agg);
  }
  for (const e of input.expenses) {
    const m = monthIndexOf(e.date);
    const n = expenseNet(e);
    const agg = perCat.get(e.categoryId) ?? { plan: 0, committed: 0, paid: 0 };
    if (isCommittedExpense(e)) { committedByMonth[m] += n; agg.committed += n; }
    if (isPaidExpense(e)) { paidByMonth[m] += n; agg.paid += n; }
    perCat.set(e.categoryId, agg);
  }

  const categories = input.categories.map((c) => {
    const agg = perCat.get(c.id) ?? { plan: 0, committed: 0, paid: 0 };
    return { id: c.id, nameTh: c.nameTh, color: c.color, ...agg, obligated: totalObligated(agg) };
  });
  const totals = {
    plan: planByMonth.reduce((a, b) => a + b, 0),
    committed: committedByMonth.reduce((a, b) => a + b, 0),
    paid: paidByMonth.reduce((a, b) => a + b, 0),
  };
  return {
    year: input.year, planStatus: input.planStatus, planByMonth, committedByMonth, paidByMonth,
    categories, totals: { ...totals, obligated: totalObligated(totals) },
  };
}

/** งบรวมตามแผนของปีหนึ่ง (สำหรับ getYearlyPlanTotals) */
export function sumPlanTotal(lines: BudgetLineLike[]): number {
  return lines.reduce((s, l) => s + MK.reduce((a, k) => a + Number(l[k]), 0), 0);
}
