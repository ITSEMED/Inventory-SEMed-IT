import "server-only";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/actions/_session";
import { expenseNet, isCommittedExpense, isPaidExpense, totalObligated } from "@/lib/budget-expense-totals";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;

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

/** สรุปแผน vs จ่ายจริง ของปีงบหนึ่ง (เดือน = ปฏิทิน ม.ค.–ธ.ค.)
 *  requireStaff() ป้องกันชั้นที่ 2 (defense-in-depth) — เผื่อมีจุดเรียกใหม่ในอนาคตที่ลืม guard
 *  ที่ระดับ page.tsx (ดู wayfinder ticket #9) */
export async function getBudgetSummary(year: number): Promise<BudgetSummary> {
  await requireStaff();
  const [cats, plan, expenses] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.budgetPlan.findUnique({ where: { fiscalYearBE: year }, include: { lines: { where: { deletedAt: null } } } }),
    prisma.expense.findMany({ where: { fiscalYearBE: year, deletedAt: null }, select: { categoryId: true, date: true, baseAmount: true, vatAmount: true, whtAmount: true, status: true } }),
  ]);

  const planByMonth = new Array(12).fill(0);
  const committedByMonth = new Array(12).fill(0);
  const paidByMonth = new Array(12).fill(0);
  const perCat = new Map<number, { plan: number; committed: number; paid: number }>();
  for (const c of cats) perCat.set(c.id, { plan: 0, committed: 0, paid: 0 });

  for (const l of plan?.lines ?? []) {
    const agg = perCat.get(l.categoryId) ?? { plan: 0, committed: 0, paid: 0 };
    MK.forEach((k, i) => { const v = Number(l[k]); planByMonth[i] += v; agg.plan += v; });
    perCat.set(l.categoryId, agg);
  }
  for (const e of expenses) {
    const m = new Date(e.date).getMonth(); // 0..11 (ปฏิทิน)
    const n = expenseNet(e);
    const agg = perCat.get(e.categoryId) ?? { plan: 0, committed: 0, paid: 0 };
    if (isCommittedExpense(e)) { committedByMonth[m] += n; agg.committed += n; }
    if (isPaidExpense(e)) { paidByMonth[m] += n; agg.paid += n; }
    perCat.set(e.categoryId, agg);
  }

  const categories = cats.map((c) => {
    const agg = perCat.get(c.id) ?? { plan: 0, committed: 0, paid: 0 };
    return { id: c.id, nameTh: c.nameTh, color: c.color, ...agg, obligated: totalObligated(agg) };
  });
  const totals = {
    plan: planByMonth.reduce((a, b) => a + b, 0),
    committed: committedByMonth.reduce((a, b) => a + b, 0),
    paid: paidByMonth.reduce((a, b) => a + b, 0),
  };
  return { year, planStatus: plan?.status ?? null, planByMonth, committedByMonth, paidByMonth, categories, totals: { ...totals, obligated: totalObligated(totals) } };
}

/** งบรวมตามแผนย้อนหลัง N ปี (สำหรับกราฟรายปี) */
export async function getYearlyPlanTotals(year: number, back = 4): Promise<{ year: number; plan: number }[]> {
  await requireStaff();
  const years = Array.from({ length: back }, (_, i) => year - (back - 1) + i);
  const plans = await prisma.budgetPlan.findMany({ where: { fiscalYearBE: { in: years } }, include: { lines: { where: { deletedAt: null } } } });
  const byYear = new Map(plans.map((p) => [p.fiscalYearBE, p.lines.reduce((s, l) => s + MK.reduce((a, k) => a + Number(l[k]), 0), 0)]));
  return years.map((y) => ({ year: y, plan: byYear.get(y) ?? 0 }));
}
