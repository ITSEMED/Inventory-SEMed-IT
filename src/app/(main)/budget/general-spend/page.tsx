export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { todayISOInThailand } from "@/lib/utils";
import { monthIndexForYear } from "@/lib/budget/dashboard-view.pure";
import { expenseToRow, prItemToRow } from "@/lib/budget/general-spend.pure";
import { reqSummary } from "@/lib/budget/purchase-req.pure";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { NxGeneralSpend, type GeneralSpendData } from "@/components/budget/nx-general-spend";
import { nxFontVars } from "@/styles/nx-fonts";

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** ใช้จ่ายทั่วไปรายเดือน — ธีม nx แบบ B (docs/mockups/budget-general-spend-nx-minimal-b.src.html · ADR 0027) */
export default async function GeneralSpendPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  // ?y= ที่ไม่ใช่ปีจริง (1e12, 2569.5) เคยทำ Date/Prisma โยน 500 — นอกช่วง ±20 ปีให้กลับปีปัจจุบัน
  const nowYear = currentBudgetYearBE();
  const yNum = Number(y);
  const year = Number.isInteger(yNum) && Math.abs(yNum - nowYear) <= 20 ? yNum : nowYear;
  const ce = year - 543;

  const [expenses, items, reqs] = await Promise.all([
    prisma.expense.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      include: { category: { select: { nameTh: true } }, vendor: { select: { name: true } }, project: { select: { name: true } } },
      orderBy: [{ date: "asc" }, { id: "asc" }],
    }),
    // เข้าเดือนตามวันที่ได้ของ ไม่ใช่วันที่ส่งใบ — ใบที่ส่งปลายปีแล้วของมาปีถัดไปจึงนับในปีที่ได้ของ
    prisma.purchaseRequisitionItem.findMany({
      where: { receivedQty: { gt: 0 }, receivedDate: { gte: new Date(Date.UTC(ce, 0, 1)), lt: new Date(Date.UTC(ce + 1, 0, 1)) }, requisition: { deletedAt: null } },
      include: { requisition: { select: { prNo: true, category: { select: { nameTh: true } } } } },
      orderBy: [{ receivedDate: "asc" }, { id: "asc" }],
    }),
    prisma.purchaseRequisition.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      select: { items: { select: { quantity: true, receivedQty: true, rejectedQty: true } } },
    }),
  ]);

  const data: GeneralSpendData = {
    year,
    nowMonth: monthIndexForYear(year, todayISOInThailand()),
    openReqs: reqs.filter((r) => reqSummary(r.items.map((i) => ({ ...i, unitPrice: null }))).isOpen).length,
    rows: [
      ...expenses.map((e) => expenseToRow({
        id: e.id, date: isoDate(e.date), docNo: e.docNo, title: e.title, vendorName: e.vendorName ?? e.vendor?.name ?? null,
        category: e.category.nameTh, status: e.status, project: e.project?.name ?? null,
        baseAmount: e.baseAmount, vatAmount: e.vatAmount, whtAmount: e.whtAmount,
      })),
      ...items.map((i) => prItemToRow({
        id: i.id, receivedDate: isoDate(i.receivedDate!), itemName: i.itemName, unit: i.unit, prNo: i.requisition.prNo, poNo: i.poNo,
        category: i.requisition.category.nameTh, quantity: i.quantity, receivedQty: i.receivedQty, rejectedQty: i.rejectedQty,
        unitPrice: i.unitPrice == null ? null : Number(i.unitPrice),
      })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
  };

  return (
    <PageShell title="ใช้จ่ายทั่วไปรายเดือน" subtitle={`งบประมาณ IT · ปีงบ ${year} · ใบเบิกจ่าย + ของที่ได้จากใบ PR`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <NxGeneralSpend key={year} data={data} />
      </div>
    </PageShell>
  );
}
