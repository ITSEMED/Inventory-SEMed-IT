import "server-only";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { aggregateBudgetSummary, sumPlanTotal, type BudgetSummary } from "@/lib/budget-aggregate-compute";

export type { BudgetSummary };

/** สรุปแผน vs จ่ายจริง ของปีงบหนึ่ง (เดือน = ปฏิทิน ม.ค.–ธ.ค.) — ดึงข้อมูลแล้วส่งต่อให้
 *  aggregateBudgetSummary() (pure, มีเทสต์คุมที่ budget-aggregate-compute.test.ts) คำนวณจริง
 *  requireCap("budget:view") ป้องกันชั้นที่ 2 (defense-in-depth) — เผื่อมีจุดเรียกใหม่ในอนาคตที่ลืม guard
 *  ที่ระดับ page.tsx (ดู wayfinder ticket #9) */
export async function getBudgetSummary(year: number): Promise<BudgetSummary> {
  await requireCap("budget:view");
  const [cats, plan, expenses] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.budgetPlan.findUnique({ where: { fiscalYearBE: year }, include: { lines: { where: { deletedAt: null } } } }),
    prisma.expense.findMany({ where: { fiscalYearBE: year, deletedAt: null }, select: { categoryId: true, date: true, baseAmount: true, vatAmount: true, whtAmount: true, status: true } }),
  ]);
  return aggregateBudgetSummary({ year, planStatus: plan?.status ?? null, categories: cats, planLines: plan?.lines ?? [], expenses });
}

/** งบรวมตามแผนย้อนหลัง N ปี (สำหรับกราฟรายปี) */
export async function getYearlyPlanTotals(year: number, back = 4): Promise<{ year: number; plan: number }[]> {
  await requireCap("budget:view");
  const years = Array.from({ length: back }, (_, i) => year - (back - 1) + i);
  const plans = await prisma.budgetPlan.findMany({ where: { fiscalYearBE: { in: years } }, include: { lines: { where: { deletedAt: null } } } });
  const byYear = new Map(plans.map((p) => [p.fiscalYearBE, sumPlanTotal(p.lines)]));
  return years.map((y) => ({ year: y, plan: byYear.get(y) ?? 0 }));
}
