export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { nxFontVars } from "@/styles/nx-fonts";
import { PlanningClient } from "./planning-client";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;

export default async function BudgetPlanningPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  const year = Number(y) || currentBudgetYearBE();

  const [categories, plan, canApprove] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.budgetPlan.findUnique({
      where: { fiscalYearBE: year },
      include: { lines: { where: { deletedAt: null }, include: { category: true }, orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }] } },
    }),
    hasCap("budget:approve"),
  ]);

  // คำขอแก้ไขที่ยังรอพิจารณา (wayfinder ticket #13 — แผนที่ล็อกแล้วต้องยื่นคำขอก่อนถึงแก้ได้)
  const pendingChangeRow = plan
    ? await prisma.budgetPlanChangeRequest.findFirst({
        where: { planId: plan.id, status: "pending" },
        select: { reason: true, requestedByEmail: true, requestedAt: true },
      })
    : null;

  const REQUESTED_FIELDS = [
    "requestedM01", "requestedM02", "requestedM03", "requestedM04", "requestedM05", "requestedM06",
    "requestedM07", "requestedM08", "requestedM09", "requestedM10", "requestedM11", "requestedM12",
  ] as const;
  const lines = (plan?.lines ?? []).map((l) => {
    // requestedM01..12 มาด้วยกันเป็นชุด (null ทั้งชุด = ยังไม่เคยผ่าน submit / ถูกเพิ่มทีหลัง submit
    // ไปแล้ว, ไม่ null ทั้งชุด = เคยผ่าน snapshot ตอน setBudgetPlanStatus) เช็คตัวแรกพอ — wayfinder #45
    const requestedTotal = l.requestedM01 !== null
      ? REQUESTED_FIELDS.reduce((s, k) => s + Number(l[k] ?? 0), 0)
      : null;
    return {
      id: l.id,
      categoryId: l.categoryId,
      name: l.name,
      capex: l.capex,
      months: Object.fromEntries(MK.map((k) => [k, Number(l[k])])) as Record<(typeof MK)[number], number>,
      requestedTotal,
    };
  });

  return (
    <PageShell title="วางแผนงบประมาณ" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
      <PlanningClient
        year={year}
        status={plan?.status ?? "draft"}
        canApprove={canApprove}
        pendingChange={pendingChangeRow ? { reason: pendingChangeRow.reason, requestedByEmail: pendingChangeRow.requestedByEmail, requestedAt: pendingChangeRow.requestedAt.toISOString() } : null}
        categories={categories.map((c) => ({ id: c.id, code: c.code, nameTh: c.nameTh, color: c.color, sortOrder: c.sortOrder }))}
        lines={lines}
      />
      </div>
    </PageShell>
  );
}
