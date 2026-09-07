import "server-only";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/actions/_session";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;
const netOf = (e: { baseAmount: unknown; vatAmount: unknown; whtAmount: unknown }) =>
  Number(e.baseAmount) + Number(e.vatAmount) - Number(e.whtAmount);

export type BudgetSummary = {
  year: number;
  planStatus: string | null;
  planByMonth: number[];   // 12 — งบตามแผน
  committedByMonth: number[]; // 12 — จอง (net ทุกสถานะ) ตามเดือนเอกสาร
  paidByMonth: number[];   // 12 — จ่ายจริง (net เฉพาะ paid)
  categories: { id: number; nameTh: string; color: string; plan: number; committed: number; paid: number }[];
  totals: { plan: number; committed: number; paid: number };
};

/** สรุปแผน vs จ่ายจริง ของปีงบหนึ่ง (เดือน = ปฏิทิน ม.ค.–ธ.ค.)
 *  requireStaff() ป้องกันชั้นที่ 2 (defense-in-depth) — เผื่อมีจุดเรียกใหม่ในอนาคตที่ลืม guard
 *  ที่ระดับ page.tsx (ดู wayfinder ticket #9) */
export async function getBudgetSummary(year: number): Promise<BudgetSummary> {
  await requireStaff();
  const [cats, plan, expenses] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.budgetPlan.findUnique({ where: { fiscalYearBE: year }, include: { lines: true } }),
    prisma.expense.findMany({ where: { fiscalYearBE: year }, select: { categoryId: true, date: true, baseAmount: true, vatAmount: true, whtAmount: true, status: true } }),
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
    const n = netOf(e);
    committedByMonth[m] += n;
    const agg = perCat.get(e.categoryId) ?? { plan: 0, committed: 0, paid: 0 };
    agg.committed += n;
    if (e.status === "paid") { paidByMonth[m] += n; agg.paid += n; }
    perCat.set(e.categoryId, agg);
  }

  const categories = cats.map((c) => ({ id: c.id, nameTh: c.nameTh, color: c.color, ...(perCat.get(c.id) ?? { plan: 0, committed: 0, paid: 0 }) }));
  const totals = {
    plan: planByMonth.reduce((a, b) => a + b, 0),
    committed: committedByMonth.reduce((a, b) => a + b, 0),
    paid: paidByMonth.reduce((a, b) => a + b, 0),
  };
  return { year, planStatus: plan?.status ?? null, planByMonth, committedByMonth, paidByMonth, categories, totals };
}

/** งบรวมตามแผนย้อนหลัง N ปี (สำหรับกราฟรายปี) */
export async function getYearlyPlanTotals(year: number, back = 4): Promise<{ year: number; plan: number }[]> {
  await requireStaff();
  const years = Array.from({ length: back }, (_, i) => year - (back - 1) + i);
  const plans = await prisma.budgetPlan.findMany({ where: { fiscalYearBE: { in: years } }, include: { lines: true } });
  const byYear = new Map(plans.map((p) => [p.fiscalYearBE, p.lines.reduce((s, l) => s + MK.reduce((a, k) => a + Number(l[k]), 0), 0)]));
  return years.map((y) => ({ year: y, plan: byYear.get(y) ?? 0 }));
}
