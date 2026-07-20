export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { currentFiscalYearBE } from "@/lib/utils";
import { ExpensesClient } from "./expenses-client";

export default async function BudgetExpensesPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const { y } = await searchParams;
  const year = Number(y) || currentFiscalYearBE();

  const [categories, vendors, expenses] = await Promise.all([
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.vendor.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.expense.findMany({
      where: { fiscalYearBE: year },
      include: { category: { select: { nameTh: true, color: true } }, vendor: { select: { name: true } } },
      orderBy: [{ date: "desc" }, { id: "desc" }],
    }),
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
    note: e.note,
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="บันทึกการเบิกจ่าย" subtitle={`งบประมาณ IT · ปีงบ ${year} · โรงพยาบาลซีเมดลีฟวิ่งแคร์`} />
      <div className="flex-1 space-y-4 p-6">
        <BudgetSubnav year={year} />
        <ExpensesClient
          year={year}
          categories={categories.map((c) => ({ id: c.id, nameTh: c.nameTh, color: c.color }))}
          vendors={vendors}
          rows={rows}
        />
      </div>
    </div>
  );
}
