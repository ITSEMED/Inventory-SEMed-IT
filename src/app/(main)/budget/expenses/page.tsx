export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { nxFontVars } from "@/styles/nx-fonts";
import { ExpensesClient } from "./expenses-client";

const EXPENSE_STATUSES = ["committed", "paid"] as const;

export default async function BudgetExpensesPage({ searchParams }: { searchParams: Promise<{ y?: string; status?: string }> }) {
  await requireCap("budget:view");
  const { y, status } = await searchParams;
  // ช่อง "จ่ายจริง"/"จองแล้ว" บนแดชบอร์ดงบ (/budget) ลิงก์มาพร้อม ?status= — ค่าที่ไม่รู้จักตกเป็น "ทุกใบ"
  const initialStatus = EXPENSE_STATUSES.find((s) => s === status) ?? "all";
  const year = Number(y) || currentBudgetYearBE();

  const [categories, vendors, expenses, projects] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.vendor.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.expense.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      include: { category: { select: { nameTh: true, color: true } }, vendor: { select: { name: true } }, project: { select: { name: true } } },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    }),
    prisma.budgetProject.findMany({ where: { fiscalYearBE: year, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const rows = expenses.map((e) => ({
    id: e.id,
    docNo: e.docNo,
    docType: e.docType,
    date: e.date.toISOString(),
    title: e.title,
    vendorId: e.vendorId,
    vendorName: e.vendorName ?? e.vendor?.name ?? null,
    categoryId: e.categoryId,
    categoryName: e.category.nameTh,
    categoryColor: e.category.color,
    baseAmount: Number(e.baseAmount),
    vatAmount: Number(e.vatAmount),
    whtAmount: Number(e.whtAmount),
    paymentChannel: e.paymentChannel,
    status: e.status,
    projectId: e.projectId,
    projectName: e.project?.name ?? null,
    note: e.note,
  }));

  return (
    <PageShell title="บันทึกการเบิกจ่าย" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
      <ExpensesClient
        key={initialStatus}
        initialStatus={initialStatus}
        year={year}
        categories={categories.map((c) => ({ id: c.id, nameTh: c.nameTh, color: c.color }))}
        vendors={vendors}
        projects={projects}
        rows={rows}
      />
      </div>
    </PageShell>
  );
}
