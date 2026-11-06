export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { todayISOInThailand } from "@/lib/utils";
import { PageShell } from "@/components/layout/page-shell";
import { BudgetSubnav } from "@/components/budget/budget-subnav";
import { NxPurchaseReqs, type ReqRow } from "@/components/budget/nx-purchase-reqs";
import { nxFontVars } from "@/styles/nx-fonts";

/** ทะเบียน PR ถึงฝ่ายจัดซื้อ — ธีม nx แบบ A (docs/mockups/budget-purchase-req-nx-minimal.src.html · ADR 0027) */
export default async function PurchaseReqsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  await requireCap("budget:view");
  const { y } = await searchParams;
  // ?y= ที่ไม่ใช่ปีจริง (1e12, 2569.5) เคยทำ Date/Prisma โยน 500 — นอกช่วง ±20 ปีให้กลับปีปัจจุบัน
  const nowYear = currentBudgetYearBE();
  const yNum = Number(y);
  const year = Number.isInteger(yNum) && Math.abs(yNum - nowYear) <= 20 ? yNum : nowYear;

  const [canCreate, canUpdate, canDelete, categories, reqs] = await Promise.all([
    hasCap("budget:create"),
    hasCap("budget:update"),
    hasCap("budget:delete"),
    prisma.budgetCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, nameTh: true } }),
    prisma.purchaseRequisition.findMany({
      where: { fiscalYearBE: year, deletedAt: null },
      include: { category: { select: { nameTh: true } }, items: { orderBy: { lineNo: "asc" } } },
      orderBy: [{ requestDate: "desc" }, { id: "desc" }],
    }),
  ]);

  const rows: ReqRow[] = reqs.map((r) => ({
    id: r.id, prNo: r.prNo, requestDate: r.requestDate.toISOString(), kind: r.kind === "service" ? "service" : "goods",
    categoryId: r.categoryId, categoryName: r.category.nameTh, note: r.note,
    lines: r.items.map((i) => ({
      id: i.id, lineNo: i.lineNo, itemName: i.itemName, quantity: i.quantity, unit: i.unit, receivedQty: i.receivedQty, rejectedQty: i.rejectedQty,
      unitPrice: i.unitPrice == null ? null : Number(i.unitPrice), receivedDate: i.receivedDate?.toISOString() ?? null, poNo: i.poNo, rejectReason: i.rejectReason,
    })),
  }));

  return (
    <PageShell title="ทะเบียน PR ถึงฝ่ายจัดซื้อ" subtitle={`ใบเสนอซื้อ FM-PC-01 · ปีงบ ${year} · ลงเองว่าสั่งอะไรไป ได้อะไรมาแล้วบ้าง`}>
      <BudgetSubnav year={year} />
      <div className={nxFontVars}>
        <NxPurchaseReqs key={year} year={year} rows={rows} categories={categories} todayISO={todayISOInThailand()} canCreate={canCreate} canUpdate={canUpdate} canDelete={canDelete} />
      </div>
    </PageShell>
  );
}
